import { describe, expect, it } from 'vitest';
import { countWithinBudget } from './sync';

describe('countWithinBudget', () => {
  it('takes changes in order until the next one would pass the budget', () => {
    expect(countWithinBudget([300, 300, 300], 700, true)).toBe(2);
    expect(countWithinBudget([300, 300], 1000, false)).toBe(2);
  });

  it('always sends the first change of a request, even when it is larger than the budget', () => {
    expect(countWithinBudget([900_000, 10], 700_000, true)).toBe(1);
  });

  it('leaves a large change for the next request when the request already carries others', () => {
    expect(countWithinBudget([900_000], 50_000, false)).toBe(0);
  });
});
