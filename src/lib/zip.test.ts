/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { unzip } from './bpu-dqe.test';
import { buildZip } from './zip';

const file = (path: string) => ({ path, bytes: Buffer.from(path) });

test('the same files give the same archive, readable entry by entry', () => {
  const files = [file('a.txt'), file('folder/b.txt')];
  expect(buildZip(files).equals(buildZip(files))).toBe(true);
  expect(unzip(buildZip(files))).toEqual({ 'a.txt': 'a.txt', 'folder/b.txt': 'folder/b.txt' });
});

test('unsafe, ambiguous and duplicate paths are refused', () => {
  for (const path of ['../a', 'a/../b', '/a', 'a//b', 'a\\b', 'C:a', 'é.txt', 'a b', '']) expect(() => buildZip([file(path)])).toThrow();
  expect(() => buildZip([file('a.txt'), file('A.TXT')])).toThrow();
  expect(() => buildZip([])).toThrow();
});
