import { expect, test } from 'vitest';
import { buildRoomPath } from './roomPath';

test('web rooms carry only the privacy hint', () => {
  expect(buildRoomPath('abc', 'web', false)).toBe('/code/abc?private=0');
});

test('other room types add their type before the privacy hint', () => {
  expect(buildRoomPath('abc', 'python', true)).toBe('/code/abc?type=python&private=1');
});
