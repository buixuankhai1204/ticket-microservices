import { describe, expect, it } from 'vitest';
import { allowedActions, canCancel } from './actions';

describe('allowedActions', () => {
  it.each([
    ['draft', ['publish'], false],
    ['on_sale', ['pause'], true],
    ['paused', ['resume'], true],
    ['cancelled', [], false],
  ] as const)(
    'offers %s events %j (cancel: %s) until they end, then nothing',
    (status, actions, cancellable) => {
      expect(allowedActions(status, false)).toEqual(actions);
      expect(canCancel(status, false)).toBe(cancellable);
      expect(allowedActions(status, true)).toEqual([]);
      expect(canCancel(status, true)).toBe(false);
    },
  );
});
