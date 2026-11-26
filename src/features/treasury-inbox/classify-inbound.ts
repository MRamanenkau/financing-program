import { EXTERNAL_ID_MAX_LENGTH, isExternalId } from '../../common/validators/external-id';
import { INVOICE_DECISION_TYPE, readInvoiceDecision } from '../invoice-decisions/invoice-decision';

export { INVOICE_DECISION_TYPE } from '../invoice-decisions/invoice-decision';

export const POISON_RAW_MAX_BYTES = 8192;
export const UNKNOWN_ID = 'unknown';

export type ApplicableInbound = {
  readonly kind: 'applicable';
  readonly messageId: string;
  readonly payload: Record<string, unknown>;
  readonly poison: false;
  readonly programId: string;
  readonly type: typeof INVOICE_DECISION_TYPE;
};

export type ClassifiedInbound = ApplicableInbound | PoisonInbound;

export type ClassifyInboundInput = {
  readonly key: null | string;
  readonly offset: string;
  readonly partition: number;
  readonly topic: string;
  readonly value: null | string;
};

export type PoisonInbound = {
  readonly kind: 'poison';
  readonly messageId: string;
  readonly payload: unknown;
  readonly poison: true;
  readonly programId: string;
  readonly type: string;
};

export function classifyInbound(input: ClassifyInboundInput): ClassifiedInbound {
  const parsed = tryParseJson(input.value);

  if (!parsed.ok) {
    return toPoison({
      body: undefined,
      input,
      payload: { raw: truncateUtf8(input.value ?? '', POISON_RAW_MAX_BYTES) },
    });
  }

  const body = parsed.value;

  if (isPlainObject(body)) {
    if (isKeyMismatch(input.key, body.programId)) {
      return toPoison({ body, input, payload: body });
    }

    const decision = readInvoiceDecision(body);

    if (decision !== undefined) {
      return {
        kind: 'applicable',
        messageId: decision.messageId,
        payload: body,
        poison: false,
        programId: decision.programId,
        type: INVOICE_DECISION_TYPE,
      };
    }

    return toPoison({ body, input, payload: body });
  }

  return toPoison({ body: undefined, input, payload: body });
}

export function truncateUtf8(text: string, maxBytes: number): string {
  const buf = Buffer.from(text, 'utf8');

  if (buf.length <= maxBytes) {
    return text;
  }

  return buf.subarray(0, maxBytes).toString('utf8');
}

function isKeyMismatch(key: null | string, bodyProgramId: unknown): boolean {
  return isExternalId(key) && isExternalId(bodyProgramId) && key !== bodyProgramId;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function resolvePoisonMessageId(bodyMessageId: unknown, input: ClassifyInboundInput): string {
  if (isExternalId(bodyMessageId)) {
    return bodyMessageId;
  }

  const synthetic = `poison:${input.topic}:${String(input.partition)}:${input.offset}`;

  if (synthetic.length <= EXTERNAL_ID_MAX_LENGTH) {
    return synthetic;
  }

  return synthetic.slice(-EXTERNAL_ID_MAX_LENGTH);
}

function resolvePoisonProgramId(bodyProgramId: unknown, key: null | string): string {
  if (isExternalId(bodyProgramId)) {
    return bodyProgramId;
  }

  if (isExternalId(key)) {
    return key;
  }

  return UNKNOWN_ID;
}

function toPoison(args: {
  readonly body: Record<string, unknown> | undefined;
  readonly input: ClassifyInboundInput;
  readonly payload: unknown;
}): PoisonInbound {
  const { body, input, payload } = args;

  return {
    kind: 'poison',
    messageId: resolvePoisonMessageId(body?.messageId, input),
    payload,
    poison: true,
    programId: resolvePoisonProgramId(body?.programId, input.key),
    type: isExternalId(body?.type) ? body.type : UNKNOWN_ID,
  };
}

function tryParseJson(value: null | string): { ok: false } | { ok: true; value: unknown } {
  if (value === null) {
    return { ok: false };
  }

  try {
    return { ok: true, value: JSON.parse(value) as unknown };
  } catch {
    return { ok: false };
  }
}
