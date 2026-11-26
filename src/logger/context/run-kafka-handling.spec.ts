import { trace } from '@opentelemetry/api';

import { RequestContext } from './request-context';
import { resolveKafkaHandlingTraceId, runKafkaHandling } from './run-kafka-handling';

describe('runKafkaHandling', () => {
  describe('negative cases', () => {
    it('uses a new id when no span is active', () => {
      jest.spyOn(trace, 'getActiveSpan').mockReturnValue(undefined);

      const first = resolveKafkaHandlingTraceId();
      const second = resolveKafkaHandlingTraceId();

      expect(first).toMatch(/^[0-9a-f-]{36}$/i);
      expect(second).not.toBe(first);
    });
  });

  describe('positive cases', () => {
    it('uses the active span id when a span is present', () => {
      jest.spyOn(trace, 'getActiveSpan').mockReturnValue({
        spanContext: () => ({ spanId: '00f067aa0ba902b7', traceFlags: 1, traceId: '4bf92f3577b34da6a3ce929d0e0e4736' }),
      } as unknown as ReturnType<typeof trace.getActiveSpan>);

      expect(resolveKafkaHandlingTraceId()).toBe('00f067aa0ba902b7');
    });

    it('sets RequestContext for the async callback', async () => {
      jest.spyOn(trace, 'getActiveSpan').mockReturnValue({
        spanContext: () => ({ spanId: 'aabbccddeeff0011', traceFlags: 1, traceId: '4bf92f3577b34da6a3ce929d0e0e4736' }),
      } as unknown as ReturnType<typeof trace.getActiveSpan>);

      let seen = '';
      await runKafkaHandling(() => {
        seen = RequestContext.getTraceId();

        return Promise.resolve();
      });

      expect(seen).toBe('aabbccddeeff0011');
      expect(RequestContext.getTraceId()).toBe('');
    });
  });
});
