import { trace } from '@opentelemetry/api';
import { randomUUID } from 'node:crypto';

import { RequestContext } from './request-context';

export function resolveKafkaHandlingTraceId(): string {
  return trace.getActiveSpan()?.spanContext().spanId || randomUUID();
}

export function runKafkaHandling<T>(callback: () => Promise<T>): Promise<T> {
  return RequestContext.runAsync(resolveKafkaHandlingTraceId(), callback);
}
