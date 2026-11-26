import { parseKafkaBrokers } from './kafka.config';

describe('parseKafkaBrokers', () => {
  describe('negative cases', () => {
    it('returns an empty list for an empty string', () => {
      expect(parseKafkaBrokers('')).toEqual([]);
    });

    it('returns an empty list for whitespace only', () => {
      expect(parseKafkaBrokers('  , , ')).toEqual([]);
    });
  });

  describe('positive cases', () => {
    it('parses a single host:port', () => {
      expect(parseKafkaBrokers('localhost:9092')).toEqual(['localhost:9092']);
    });

    it('parses a comma-separated list and trims entries', () => {
      expect(parseKafkaBrokers(' broker-a:9092 ,broker-b:9093 ')).toEqual(['broker-a:9092', 'broker-b:9093']);
    });
  });
});
