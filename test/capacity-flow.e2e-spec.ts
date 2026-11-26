import type { Consumer, Producer } from 'kafkajs';

import { JwtService } from '@nestjs/jwt';
import { Kafka } from 'kafkajs';
import request from 'supertest';

import { Prisma } from '../database-manager/generated/client';
import { PrismaService } from '../src/modules/prisma/prisma.service';
import { app, server } from './setup/bootstrap.app';
import { type DataBody, type ErrorBody, type MeItem } from './utils/response.types';

const LOGIN_URL = '/api/v1/auth/login';
const ME_URL = '/api/v1/me';
const APPLICATIONS_URL = '/api/v1/applications';
const FIXTURE_ID = 'local-fixture';
const USER1_EMAIL = 'user1@example.com';
const AVAILABILITY_URL = `/api/v1/programs/${FIXTURE_ID}/availability`;
const SUBMIT_URL = `/api/v1/programs/${FIXTURE_ID}/reservations`;
const INVOICE_AMOUNT_MINOR = 10_000_000;
const LIMIT_MINOR = 1_000_000_000;
const POLL_GAP_MS = 250;
const POLL_TIMEOUT_MS = 15_000;
const LETTERS_TOPIC = 'capacity.letters';
const INBOUND_TOPIC = 'treasury.inbound';
const CONSUMER_GROUP = 'capacity-flow-e2e';

type AmountBody = { currency: string; minor: number };

type ApplicationsListBody = DataBody<{
  items: {
    amount: AmountBody;
    applicationId: string;
    invoiceId: string;
    programId: string;
    reservationId: null | string;
    status: string;
  }[];
}>;

type AuthErrorBody = ErrorBody & {
  details: unknown;
  message: string;
};

type AvailabilityBody = DataBody<AvailabilityData>;

type AvailabilityData = {
  available: AmountBody;
  currency: string;
  limit: AmountBody;
  programId: string;
  reserved: AmountBody;
};

type ConsumedLetter = {
  key: string;
  value: LetterPayload;
};

type LetterPayload = {
  applicationId?: string;
  causeId: string;
  id: string;
  invoiceAmount: AmountBody;
  invoiceId: string;
  kind: string;
  occurredAt: string;
  programCurrencyAmount?: unknown;
  programId: string;
  publishedAt?: unknown;
  rate?: unknown;
  releaseId?: string;
  reservationId?: string;
  userId: string;
};

type OutboxRow = {
  causeId: string;
  id: string;
  invoiceAmountMinor: bigint;
  invoiceCurrency: string;
  kind: string;
  programId: string;
  publishedAt: Date | null;
  userId: string;
};

type SubmitApplicationBody = DataBody<{
  amount: AmountBody;
  applicationId: string;
  invoiceId: string;
  programId: string;
  status: string;
}>;

type SubmitReleaseBody = DataBody<{
  amount: AmountBody;
  intent: string;
  invoiceId: string;
  programId: string;
  releaseId: string;
  repaymentId: string;
  reservationId: string;
  status: string;
}>;

type TokenBody = DataBody<{ accessToken: string; expiresIn: number }>;

const fixtureAtRest: AvailabilityData = {
  available: { currency: 'USD', minor: LIMIT_MINOR },
  currency: 'USD',
  limit: { currency: 'USD', minor: LIMIT_MINOR },
  programId: FIXTURE_ID,
  reserved: { currency: 'USD', minor: 0 },
};

const releaseUrl = (reservationId: string): string => `/api/v1/reservations/${reservationId}/releases`;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const toJsonSafe = (value: unknown): string =>
  JSON.stringify(value, (_key, entry: unknown) => (typeof entry === 'bigint' ? entry.toString() : entry));

async function pollUntil<T>(
  read: () => Promise<T>,
  condition: (value: T) => boolean,
  describeLast: (value: T) => string,
): Promise<T> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  let last: T | undefined;

  while (Date.now() < deadline) {
    last = await read();
    if (condition(last)) {
      return last;
    }
    await sleep(POLL_GAP_MS);
  }

  throw new Error(`Timed out after ${POLL_TIMEOUT_MS}ms. Last: ${last === undefined ? 'none' : describeLast(last)}`);
}

const minorEquals = (value: bigint | number, expected: number): boolean => Number(value) === expected;

const currencyEquals = (value: string, expected: string): boolean => value.trim() === expected;

const signToken = (options: { exp: number; sub: string }): string =>
  new JwtService({ secret: process.env.JWT_SECRET }).sign(
    { exp: options.exp },
    { algorithm: 'HS256', subject: options.sub },
  );

const alterSignature = (token: string): string => {
  const parts = token.split('.');
  const signature = parts[2] ?? '';
  const flipped = signature.endsWith('A') ? `${signature.slice(0, -1)}B` : `${signature.slice(0, -1)}A`;

  return `${parts[0]}.${parts[1]}.${flipped}`;
};

describe('Capacity flow (e2e)', () => {
  let prisma: PrismaService;
  let producer: Producer;
  let consumer: Consumer;
  const consumedLetters: ConsumedLetter[] = [];

  const login = async (): Promise<{ accessToken: string; userId: string }> => {
    const loginRes = await request(server).post(LOGIN_URL).send({ email: USER1_EMAIL });
    expect(loginRes.status).toBe(200);
    const { accessToken } = (loginRes.body as TokenBody).data;

    const meRes = await request(server).get(ME_URL).set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    const { userId } = (meRes.body as DataBody<MeItem>).data;

    return { accessToken, userId };
  };

  const getAvailability = async (accessToken: string): Promise<request.Response> =>
    request(server).get(AVAILABILITY_URL).set('Authorization', `Bearer ${accessToken}`);

  const readOutboxRows = async (): Promise<OutboxRow[]> => {
    return prisma.$queryRaw<OutboxRow[]>(Prisma.sql`
      SELECT
        "id",
        "kind",
        "programId",
        "causeId",
        "userId",
        "invoiceAmountMinor",
        "invoiceCurrency",
        "publishedAt"
      FROM "OutboxLetter"
      WHERE "programId" = ${FIXTURE_ID}
      ORDER BY "occurredAt" ASC, "id" ASC
    `);
  };

  const expectUnauthorizedAvailability = async (
    accessToken: string,
    unauthorized: (req: request.Test) => request.Test,
  ): Promise<void> => {
    const before = await getAvailability(accessToken);
    expect(before.status).toBe(200);
    const beforeData = (before.body as AvailabilityBody).data;
    const snapshot = {
      available: beforeData.available.minor,
      limit: beforeData.limit.minor,
      reserved: beforeData.reserved.minor,
    };

    const res = await unauthorized(request(server).get(AVAILABILITY_URL));

    expect(res.status).toBe(401);
    const body = res.body as AuthErrorBody;
    expect(body.code).toBe('USER_IS_NOT_AUTHORIZED');
    expect(body.status).toBe(401);
    expect(typeof body.message).toBe('string');
    expect(body.details).toBeDefined();
    expect(typeof res.headers['x-trace-id']).toBe('string');
    expect(res.headers['x-trace-id'].length).toBeGreaterThan(0);

    const after = await getAvailability(accessToken);
    expect(after.status).toBe(200);
    const afterData = (after.body as AvailabilityBody).data;
    expect(afterData.limit.minor).toBe(snapshot.limit);
    expect(afterData.reserved.minor).toBe(snapshot.reserved);
    expect(afterData.available.minor).toBe(snapshot.available);
  };

  beforeAll(async () => {
    prisma = app.get(PrismaService);

    const brokers = (process.env.KAFKA_BROKERS ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    expect(brokers.length).toBeGreaterThan(0);

    const kafka = new Kafka({
      brokers,
      clientId: 'capacity-flow-e2e',
    });

    producer = kafka.producer({ allowAutoTopicCreation: false });
    consumer = kafka.consumer({
      allowAutoTopicCreation: false,
      groupId: CONSUMER_GROUP,
    });

    await producer.connect();
    await consumer.connect();
    await consumer.subscribe({ fromBeginning: true, topic: LETTERS_TOPIC });
    await consumer.run({
      eachMessage: ({ message }) => {
        if (message.value !== null) {
          consumedLetters.push({
            key: message.key?.toString('utf8') ?? '',
            value: JSON.parse(message.value.toString('utf8')) as LetterPayload,
          });
        }

        return Promise.resolve();
      },
    });
  });

  afterAll(async () => {
    await consumer.stop();
    await consumer.disconnect();
    await producer.disconnect();
  });

  describe('negative cases', () => {
    it('returns 401 USER_IS_NOT_AUTHORIZED when the Bearer token is missing', async () => {
      const { accessToken } = await login();

      await expectUnauthorizedAvailability(accessToken, (req) => req);
    });

    it('returns 401 USER_IS_NOT_AUTHORIZED when the Bearer token is expired', async () => {
      const { accessToken } = await login();
      const expired = signToken({
        exp: Math.floor(Date.now() / 1000) - 60,
        sub: 'capacity-flow-expired',
      });

      await expectUnauthorizedAvailability(accessToken, (req) => req.set('Authorization', `Bearer ${expired}`));
    });

    it('returns 401 USER_IS_NOT_AUTHORIZED when the Bearer signature is bad', async () => {
      const { accessToken } = await login();
      const future = signToken({
        exp: Math.floor(Date.now() / 1000) + 3600,
        sub: 'capacity-flow-bad-sig',
      });
      const badSignature = alterSignature(future);

      await expectUnauthorizedAvailability(accessToken, (req) => req.set('Authorization', `Bearer ${badSignature}`));
    });
  });

  describe('positive cases', () => {
    it('walks the local pending-approval sequence through release and published letters', async () => {
      const { accessToken, userId: expectedUserId } = await login();
      const auth = { Authorization: `Bearer ${accessToken}` };

      const atRest = await request(server).get(AVAILABILITY_URL).set(auth);
      expect(atRest.status).toBe(200);
      expect((atRest.body as AvailabilityBody).data).toEqual(fixtureAtRest);
      expect((atRest.body as AvailabilityBody).data).not.toHaveProperty('appliedRevision');

      const submit = await request(server)
        .post(SUBMIT_URL)
        .set(auth)
        .set('Idempotency-Key', 'local-reserve-1')
        .send({
          amount: { currency: 'USD', minor: INVOICE_AMOUNT_MINOR },
          invoiceId: 'local-invoice',
        });

      expect(submit.status).toBe(201);
      const submitData = (submit.body as SubmitApplicationBody).data;
      expect(submitData.status).toBe('pending_for_approval');
      expect(submitData.applicationId).toEqual(expect.any(String));
      expect(submitData.amount.minor).toBe(INVOICE_AMOUNT_MINOR);
      expect(submitData).not.toHaveProperty('available');
      expect(submitData).not.toHaveProperty('programAmount');
      expect(submitData).not.toHaveProperty('rate');
      const { applicationId } = submitData;

      const listPending = await request(server).get(APPLICATIONS_URL).set(auth);
      expect(listPending.status).toBe(200);
      const pendingItem = (listPending.body as ApplicationsListBody).data.items.find(
        (item) => item.invoiceId === 'local-invoice',
      );
      expect(pendingItem).toEqual(
        expect.objectContaining({
          applicationId,
          reservationId: null,
          status: 'pending_for_approval',
        }),
      );

      const stillUnchanged = await request(server).get(AVAILABILITY_URL).set(auth);
      expect(stillUnchanged.status).toBe(200);
      expect((stillUnchanged.body as AvailabilityBody).data.reserved.minor).toBe(0);
      expect((stillUnchanged.body as AvailabilityBody).data.available.minor).toBe(LIMIT_MINOR);

      const applicationLetter = await pollUntil(
        readOutboxRows,
        (rows) => rows.some((row) => row.kind === 'application'),
        (rows) => toJsonSafe(rows),
      );
      const applicationRow = applicationLetter.find((row) => row.kind === 'application');
      if (!applicationRow) {
        throw new Error('Expected an application outbox row');
      }
      expect(applicationRow.causeId).toBe('local-reserve-1');
      expect(applicationRow.userId).toBe(expectedUserId);
      expect(minorEquals(applicationRow.invoiceAmountMinor, INVOICE_AMOUNT_MINOR)).toBe(true);
      expect(currencyEquals(applicationRow.invoiceCurrency, 'USD')).toBe(true);

      await producer.send({
        messages: [
          {
            key: FIXTURE_ID,
            value: JSON.stringify({
              decision: 'approved',
              invoiceId: 'local-invoice',
              messageId: 'local-decision-1',
              programId: FIXTURE_ID,
              subject: 'application',
              type: 'invoice_decision',
            }),
          },
        ],
        topic: INBOUND_TOPIC,
      });

      const afterApproval = await pollUntil(
        async () => {
          const res = await request(server).get(AVAILABILITY_URL).set(auth);

          return res.body as AvailabilityBody;
        },
        (body) =>
          body.data.reserved.minor === INVOICE_AMOUNT_MINOR &&
          body.data.available.minor === LIMIT_MINOR - INVOICE_AMOUNT_MINOR,
        (body) => toJsonSafe(body),
      );
      expect(afterApproval.data.reserved.minor).toBe(INVOICE_AMOUNT_MINOR);
      expect(afterApproval.data.available.minor).toBe(LIMIT_MINOR - INVOICE_AMOUNT_MINOR);

      const listApproved = await request(server).get(APPLICATIONS_URL).set(auth);
      expect(listApproved.status).toBe(200);
      const approvedItem = (listApproved.body as ApplicationsListBody).data.items.find(
        (item) => item.invoiceId === 'local-invoice',
      );
      const reservationId = approvedItem?.reservationId;
      expect(reservationId).toEqual(expect.any(String));
      if (typeof reservationId !== 'string') {
        throw new TypeError('Expected reservationId on the approved application');
      }

      const pendingRelease = await request(server)
        .post(releaseUrl(reservationId))
        .set(auth)
        .send({
          amount: { currency: 'USD', minor: INVOICE_AMOUNT_MINOR },
          intent: 'repayment',
          repaymentId: 'local-repay-1',
        });

      expect(pendingRelease.status).toBe(200);
      const releaseData = (pendingRelease.body as SubmitReleaseBody).data;
      expect(releaseData.status).toBe('pending_for_approval');
      expect(releaseData.repaymentId).toBe('local-repay-1');

      const duringPendingRelease = await request(server).get(AVAILABILITY_URL).set(auth);
      expect(duringPendingRelease.status).toBe(200);
      expect((duringPendingRelease.body as AvailabilityBody).data.reserved.minor).toBe(INVOICE_AMOUNT_MINOR);
      expect((duringPendingRelease.body as AvailabilityBody).data.available.minor).toBe(
        LIMIT_MINOR - INVOICE_AMOUNT_MINOR,
      );

      const blocked = await request(server)
        .post(releaseUrl(reservationId))
        .set(auth)
        .send({
          amount: { currency: 'USD', minor: INVOICE_AMOUNT_MINOR },
          intent: 'repayment',
          repaymentId: 'local-repay-2',
        });

      expect(blocked.status).toBe(409);
      expect((blocked.body as ErrorBody).code).toBe('RELEASE_PENDING');

      const stillBlocked = await request(server).get(AVAILABILITY_URL).set(auth);
      expect(stillBlocked.status).toBe(200);
      expect((stillBlocked.body as AvailabilityBody).data.reserved.minor).toBe(INVOICE_AMOUNT_MINOR);
      expect((stillBlocked.body as AvailabilityBody).data.available.minor).toBe(LIMIT_MINOR - INVOICE_AMOUNT_MINOR);

      await producer.send({
        messages: [
          {
            key: FIXTURE_ID,
            value: JSON.stringify({
              decision: 'approved',
              invoiceId: 'local-invoice',
              messageId: 'local-decision-2',
              programId: FIXTURE_ID,
              repaymentId: 'local-repay-1',
              subject: 'release',
              type: 'invoice_decision',
            }),
          },
        ],
        topic: INBOUND_TOPIC,
      });

      const afterRelease = await pollUntil(
        async () => {
          const res = await request(server).get(AVAILABILITY_URL).set(auth);

          return res.body as AvailabilityBody;
        },
        (body) => body.data.reserved.minor === 0 && body.data.available.minor === LIMIT_MINOR,
        (body) => toJsonSafe(body),
      );
      expect(afterRelease.data.reserved.minor).toBe(0);
      expect(afterRelease.data.available.minor).toBe(LIMIT_MINOR);

      const outboxRows = await pollUntil(
        readOutboxRows,
        (rows) =>
          rows.length === 2 &&
          rows.every((row) => row.publishedAt !== null) &&
          rows.every((row) => consumedLetters.some((letter) => letter.value.id === row.id)),
        (rows) => toJsonSafe({ consumed: consumedLetters, rows }),
      );

      expect(outboxRows).toHaveLength(2);

      const byKind = Object.fromEntries(outboxRows.map((row) => [row.kind, row])) as Record<string, OutboxRow>;
      expect(byKind.application).toBeDefined();
      expect(byKind.release).toBeDefined();

      expect(byKind.application.causeId).toBe('local-reserve-1');
      expect(byKind.application.userId).toBe(expectedUserId);
      expect(minorEquals(byKind.application.invoiceAmountMinor, INVOICE_AMOUNT_MINOR)).toBe(true);
      expect(currencyEquals(byKind.application.invoiceCurrency, 'USD')).toBe(true);

      expect(byKind.release.causeId).toBe('local-repay-1');
      expect(byKind.release.userId).toBe(expectedUserId);
      expect(minorEquals(byKind.release.invoiceAmountMinor, INVOICE_AMOUNT_MINOR)).toBe(true);
      expect(currencyEquals(byKind.release.invoiceCurrency, 'USD')).toBe(true);

      for (const row of outboxRows) {
        const letter = consumedLetters.find((entry) => entry.value.id === row.id);
        if (!letter) {
          throw new Error(`Expected consumed letter ${row.id}`);
        }
        expect(letter.key).toBe(FIXTURE_ID);
        expect(letter.value.kind).toBe(row.kind);
        expect(letter.value.programId).toBe(FIXTURE_ID);
        expect(letter.value.userId).toBe(expectedUserId);
        expect(letter.value.invoiceAmount.minor).toBe(INVOICE_AMOUNT_MINOR);
        expect(letter.value).not.toHaveProperty('programCurrencyAmount');
        expect(letter.value).not.toHaveProperty('rate');
        expect(letter.value).not.toHaveProperty('publishedAt');

        if (row.kind === 'application') {
          expect(letter.value.applicationId).toBe(applicationId);
          expect(letter.value).not.toHaveProperty('releaseId');
          expect(letter.value).not.toHaveProperty('reservationId');
        } else {
          expect(letter.value.releaseId).toEqual(expect.any(String));
          expect(letter.value.reservationId).toBe(reservationId);
          expect(letter.value).not.toHaveProperty('applicationId');
        }
      }
    }, 120_000);
  });
});
