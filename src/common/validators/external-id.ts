/** Opaque external ids: length 1..128, no ASCII controls, no `/`. Specs 02 and 03. */
// eslint-disable-next-line no-control-regex -- intentional control-character check
export const EXTERNAL_ID_PATTERN = /^[^\u0000-\u001F\u007F/]+$/;

export const EXTERNAL_ID_MAX_LENGTH = 128;
export const EXTERNAL_ID_MIN_LENGTH = 1;

export function isExternalId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= EXTERNAL_ID_MIN_LENGTH &&
    value.length <= EXTERNAL_ID_MAX_LENGTH &&
    EXTERNAL_ID_PATTERN.test(value)
  );
}
