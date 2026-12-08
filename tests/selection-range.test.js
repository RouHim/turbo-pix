import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mergeRange, rangeKeys, withRange } from '../frontend/src/lib/selectionRange.js';

const KEYS = ['a', 'b', 'c', 'd', 'e'];

test('GIVEN a forward drag WHEN computing the range THEN every card between is included', () => {
  assert.deepEqual(rangeKeys(KEYS, 'b', 'd'), ['b', 'c', 'd']);
});

test('GIVEN a backward drag WHEN computing the range THEN the same cards are included', () => {
  assert.deepEqual(rangeKeys(KEYS, 'd', 'b'), ['b', 'c', 'd']);
});

test('GIVEN the anchor and target are the same card THEN only that card is included', () => {
  assert.deepEqual(rangeKeys(KEYS, 'c', 'c'), ['c']);
});

test('GIVEN a card outside the surface WHEN computing the range THEN no range is claimed', () => {
  assert.equal(rangeKeys(KEYS, 'b', 'missing'), null);
  assert.equal(rangeKeys(KEYS, 'missing', 'b'), null);
});

test('GIVEN an empty surface WHEN computing the range THEN no range is claimed', () => {
  assert.equal(rangeKeys([], 'a', 'b'), null);
});

test('GIVEN a range WHEN applying it THEN exactly the range keys are selected', () => {
  assert.deepEqual(withRange(KEYS, 'b', 'd'), { b: true, c: true, d: true });
});

test('GIVEN a reverse range WHEN applying it THEN the same keys are selected', () => {
  assert.deepEqual(withRange(KEYS, 'd', 'b'), { b: true, c: true, d: true });
});

test('GIVEN a range that moves back WHEN applying it THEN the earlier tail is removed', () => {
  const forward = withRange(KEYS, 'b', 'd');
  const back = withRange(KEYS, 'b', 'c');
  assert.deepEqual(forward, { b: true, c: true, d: true });
  assert.deepEqual(back, { b: true, c: true });
});

test('GIVEN an unknown target WHEN applying a range THEN no selection is produced', () => {
  assert.equal(withRange(KEYS, 'b', 'missing'), null);
});

test('GIVEN a pre-existing selection WHEN merging a range THEN the pre-drag keys survive', () => {
  const base = { a: true, e: true };
  assert.deepEqual(mergeRange(KEYS, base, 'b', 'c'), { a: true, b: true, c: true, e: true });
});

test('GIVEN an extended drag WHEN it moves back THEN only the base and the shorter range remain', () => {
  const base = { a: true };
  const forward = mergeRange(KEYS, base, 'c', 'e');
  const back = mergeRange(KEYS, base, 'c', 'd');
  assert.deepEqual(forward, { a: true, c: true, d: true, e: true });
  assert.deepEqual(back, { a: true, c: true, d: true });
});

test('GIVEN a merge WHEN computing the next selection THEN the base is not mutated', () => {
  const base = { a: true };
  mergeRange(KEYS, base, 'b', 'd');
  assert.deepEqual(base, { a: true });
});

test('GIVEN an unknown target WHEN merging a range THEN no selection is produced', () => {
  assert.equal(mergeRange(KEYS, { a: true }, 'b', 'missing'), null);
});
