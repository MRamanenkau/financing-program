import { Injectable, PipeTransform } from '@nestjs/common';

import { DtoValidationErrors } from '../../error-handler/errors/dto-validation.errors';
import { EXTERNAL_ID_MAX_LENGTH, EXTERNAL_ID_MIN_LENGTH, EXTERNAL_ID_PATTERN } from '../validators/external-id';

@Injectable()
export class IdempotencyKeyPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    return requireIdempotencyKey(value);
  }
}

export function requireIdempotencyKey(value: unknown): string {
  if (
    typeof value !== 'string' ||
    value.length < EXTERNAL_ID_MIN_LENGTH ||
    value.length > EXTERNAL_ID_MAX_LENGTH ||
    !EXTERNAL_ID_PATTERN.test(value)
  ) {
    throw new DtoValidationErrors({
      'idempotency-key': ['Idempotency-Key must be 1..128 characters without ASCII control characters or /'],
    });
  }

  return value;
}
