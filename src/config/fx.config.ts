import type { ConfigFactory } from '@nestjs/config';

import { registerAs } from '@nestjs/config';
import { IsString } from 'class-validator';

import { validateConfig } from '../common/utils/validate-config.util';
import { FxConfigInterface } from './interfaces/fx-config.interface';

class FxConfig {
  @IsString()
  FX_RATES = '';
}

export const fxConfig = registerAs<FxConfig, ConfigFactory<FxConfigInterface>>('fxConfig', (): FxConfigInterface => {
  const config = validateConfig(FxConfig);

  return {
    fxRates: config.FX_RATES,
  };
});
