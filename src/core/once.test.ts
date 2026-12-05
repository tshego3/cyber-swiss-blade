import { describe, expect, it, vi } from 'vitest';
import { onceAsync } from './once';

describe('onceAsync', () => {
  it('runs the load once and shares the result', async () => {
    const load = vi.fn(() => Promise.resolve(42));
    const get = onceAsync(load);
    expect(await Promise.all([get(), get()])).toEqual([42, 42]);
    expect(await get()).toBe(42);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failed load', async () => {
    const load = vi.fn<() => Promise<number>>().mockRejectedValueOnce({ type: 'network', message: 'offline' }).mockResolvedValueOnce(7);
    const get = onceAsync(load);
    await expect(get()).rejects.toEqual({ type: 'network', message: 'offline' });
    expect(await get()).toBe(7);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
