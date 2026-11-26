import { Module } from '@nestjs/common';

import { KafkaConsumerService } from './kafka-consumer.service';
import { KafkaProducerService } from './kafka-producer.service';

@Module({
  exports: [KafkaProducerService, KafkaConsumerService],
  providers: [KafkaProducerService, KafkaConsumerService],
})
export class KafkaModule {}
