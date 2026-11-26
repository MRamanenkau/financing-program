import type { StartedKafkaContainer } from '@testcontainers/kafka';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedRedisContainer } from '@testcontainers/redis';

// eslint-disable-next-line @import-lite/no-default-export
export default async function (): Promise<void> {
  const kafkaContainer = (global as unknown as { __KAFKA_CONTAINER__?: StartedKafkaContainer }).__KAFKA_CONTAINER__;
  const dbContainer = (global as unknown as { __POSTGRES_CONTAINER__?: StartedPostgreSqlContainer })
    .__POSTGRES_CONTAINER__;
  const redisContainer = (global as unknown as { __REDIS_CONTAINER__?: StartedRedisContainer }).__REDIS_CONTAINER__;

  if (kafkaContainer) {
    await kafkaContainer.stop();
  }
  if (dbContainer) {
    await dbContainer.stop();
  }
  if (redisContainer) {
    await redisContainer.stop();
  }
}
