import type { ConfigFactory } from '@nestjs/config';

import { registerAs } from '@nestjs/config';
import { IsString } from 'class-validator';

import { validateConfig } from '../common/utils/validate-config.util';
import { KafkaConfigInterface } from './interfaces/kafka-config.interface';

class KafkaConfig {
  @IsString()
  KAFKA_BROKERS = '';
}

export function parseKafkaBrokers(raw: string): readonly string[] {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export const kafkaConfig = registerAs<KafkaConfig, ConfigFactory<KafkaConfigInterface>>(
  'kafkaConfig',
  (): KafkaConfigInterface => {
    const config = validateConfig(KafkaConfig);

    return {
      brokers: parseKafkaBrokers(config.KAFKA_BROKERS),
    };
  },
);
