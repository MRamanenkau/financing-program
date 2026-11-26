import { Injectable } from '@nestjs/common';

import type { Amount } from '../money/amount';

import { ProgramNotFoundError } from '../../error-handler/errors/program.errors';
import { deriveAvailable, type ProgramPosition, toProgramPosition } from './program-position';
import { ProgramsRepository } from './programs.repository';

@Injectable()
export class ProgramsService {
  constructor(private readonly programsRepository: ProgramsRepository) {}

  deriveAvailable(limit: Amount, reserved: Amount): Amount {
    return deriveAvailable(limit, reserved);
  }

  async getAvailability(programId: string): Promise<ProgramPosition> {
    const row = await this.programsRepository.findById(programId);
    if (!row) throw new ProgramNotFoundError(programId);

    return toProgramPosition(row);
  }
}
