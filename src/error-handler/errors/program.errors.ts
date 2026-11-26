import { HttpStatus } from '@nestjs/common';

import { ErrorCategory } from '../constants/error-category';
import { ErrorCodes } from '../constants/error.codes';
import { BaseError } from './_base.error';

export class ProgramNotFoundError extends BaseError<{ programId: string }> {
  static code = ErrorCodes.PROGRAM_NOT_FOUND;
  static domain = ErrorCategory.DOMAIN;
  static message = 'Program not found';
  static status = HttpStatus.NOT_FOUND;

  constructor(programId: string) {
    super(
      ProgramNotFoundError.message,
      ProgramNotFoundError.code,
      ProgramNotFoundError.domain,
      ProgramNotFoundError.status,
      { programId },
    );
  }
}
