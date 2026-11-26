import { Module } from '@nestjs/common';

import { MoneyService } from './money.service';

@Module({
  exports: [MoneyService],
  providers: [MoneyService],
})
export class MoneyModule {}
