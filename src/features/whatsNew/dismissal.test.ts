import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { dismiss, isDismissed } from './dismissal';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

test('nothing is dismissed at first', () => {
  expect(isDismissed('a')).toBe(false);
});

test('dismissing one announcement leaves the next one showing', () => {
  dismiss('a');
  expect(isDismissed('a')).toBe(true);
  expect(isDismissed('b')).toBe(false);
});

test('blocked storage: never dismissed, and dismissing does not throw', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('blocked');
  });
  expect(() => dismiss('a')).not.toThrow();
  expect(isDismissed('a')).toBe(false);
});
