import { describe, expect, it } from 'vitest';
import { allowedActions } from './actions';

describe('allowedActions', () => {
  it.each([
    ['draft', ['publish']],
    ['on_sale', ['pause']],
    ['paused', ['resume']],
    ['cancelled', []],
  ] as const)(
    'offers %s events %j until they end, then nothing',
    (status, actions) => {
      expect(allowedActions(status, false)).toEqual(actions);
      expect(allowedActions(status, true)).toEqual([]);
    },
  );
});
