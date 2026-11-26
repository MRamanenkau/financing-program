import type { StartedKafkaContainer } from '@testcontainers/kafka';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedRedisContainer } from '@testcontainers/redis';

import { KafkaContainer } from '@testcontainers/kafka';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';
import { config } from 'dotenv';
import { Kafka } from 'kafkajs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';

process.env.SHUTDOWN_DRAIN_MS ??= '0';
process.env.SHUTDOWN_INFLIGHT_TIMEOUT_MS ??= '1000';

config({
  override: false,
  path: [join(process.cwd(), '.env.test'), join(process.cwd(), '.env.local')],
});

process.env.JWT_SECRET ??= 'e2e-test-jwt-secret-0123456789ab';

// eslint-disable-next-line @import-lite/no-default-export
export default async function (): Promise<void> {
  const dbContainer = await new PostgreSqlContainer('postgres:latest')
    .withDatabase('test')
    .withUsername('test')
    .withPassword('test')
    .start();
  const redisContainer = await new RedisContainer('redis:latest').start();

  process.env.DATABASE_NAME = dbContainer.getName().slice(1);
  process.env.DATABASE_PORT = dbContainer.getPort().toString();
  process.env.DATABASE_USER = dbContainer.getUsername();
  process.env.DATABASE_PASSWORD = dbContainer.getPassword();
  process.env.DATABASE_HOST = dbContainer.getHost();

  process.env.REDIS_HOST = redisContainer.getHost();
  process.env.REDIS_PORT = redisContainer.getPort().toString();

  (global as never as { __POSTGRES_CONTAINER__: StartedPostgreSqlContainer }).__POSTGRES_CONTAINER__ = dbContainer;
  (global as never as { __REDIS_CONTAINER__: StartedRedisContainer }).__REDIS_CONTAINER__ = redisContainer;

  execSync(`npx prisma migrate reset --force`, {
    stdio: 'inherit',
  });
  execSync(`prisma db seed`, {
    stdio: 'inherit',
  });

  const kafkaContainer = await new KafkaContainer('confluentinc/cp-kafka:7.6.1').start();
  (global as never as { __KAFKA_CONTAINER__: StartedKafkaContainer }).__KAFKA_CONTAINER__ = kafkaContainer;

  // KAFKA_BROKERS: host:port with no PLAINTEXT:// prefix (mapped client listener 9093).
  process.env.KAFKA_BROKERS = `${kafkaContainer.getHost()}:${kafkaContainer.getMappedPort(9093)}`;

  await createFlowTopics(process.env.KAFKA_BROKERS);
  // The Nest inbound consumer uses retries: 0. Join a throwaway group first, then leave it.
  await waitForInboundConsumerGroup(process.env.KAFKA_BROKERS);
}

async function createFlowTopics(brokers: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  let lastError: unknown;

  while (Date.now() < deadline) {
    const kafka = new Kafka({
      brokers: [brokers],
      clientId: 'capacity-flow-e2e-setup',
      retry: { retries: 0 },
    });
    const admin = kafka.admin();

    try {
      await admin.connect();
      await admin.createTopics({
        topics: [
          { numPartitions: 1, topic: 'treasury.inbound' },
          { numPartitions: 1, topic: 'capacity.letters' },
        ],
        waitForLeaders: true,
      });
      await admin.disconnect();

      return;
    } catch (err) {
      lastError = err;
      try {
        await admin.disconnect();
      } catch {
        // Ignore disconnect failures while the broker is still coming up.
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function waitForInboundConsumerGroup(brokers: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  let lastError: unknown;

  while (Date.now() < deadline) {
    const kafka = new Kafka({
      brokers: [brokers],
      clientId: 'capacity-flow-e2e-ready',
      connectionTimeout: 5_000,
      requestTimeout: 10_000,
      retry: { retries: 5 },
    });
    const consumer = kafka.consumer({
      allowAutoTopicCreation: false,
      groupId: 'capacity-flow-e2e-ready',
      retry: { restartOnFailure: () => Promise.resolve(false), retries: 5 },
    });

    try {
      await consumer.connect();
      await consumer.subscribe({ fromBeginning: true, topic: 'treasury.inbound' });

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('Timed out waiting for the group coordinator'));
        }, 15_000);

        consumer.on(consumer.events.GROUP_JOIN, () => {
          clearTimeout(timer);
          resolve();
        });

        void consumer.run({ eachMessage: () => Promise.resolve() }).catch((err: unknown) => {
          clearTimeout(timer);
          reject(err instanceof Error ? err : new Error(String(err)));
        });
      });

      await consumer.stop();
      await consumer.disconnect();

      return;
    } catch (err) {
      lastError = err;
      try {
        await consumer.stop();
        await consumer.disconnect();
      } catch {
        // Ignore teardown failures while the coordinator is still coming up.
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
