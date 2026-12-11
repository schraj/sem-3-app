import { afterEach, describe, expect, it, vi } from 'vitest';
import { withinDeadline } from '../../src/deadline.ts';

// DR-07's overall deadlines (the relay check, the health check, sending), written once.
afterEach(() => { vi.useRealTimers(); });

describe('[DR-07] an overall deadline', () => {
  it('gives the outcome of work that settles in time, and leaves no timer behind', async () => {
    vi.useFakeTimers();
    expect(await withinDeadline(Promise.resolve('sent'), 3000, 'late')).toBe('sent');
    expect(vi.getTimerCount()).toBe(0);
  });
  it('gives the late value when the work has not settled by the deadline, and no sooner', async () => {
    vi.useFakeTimers();
    let settled: unknown;
    void withinDeadline(new Promise(() => {}), 3000, 'late').then((v) => { settled = v; });
    await vi.advanceTimersByTimeAsync(2999);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe('late');
  });
  it('passes on a failure within the deadline', async () => {
    await expect(withinDeadline(Promise.reject(new Error('refused')), 3000, 'late')).rejects.toThrow('refused');
  });
});
