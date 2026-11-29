// server/tests/projectOrder.test.js
// Tests for the personal project order rule. No database needed.
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const { sortByMyOrder } = require('../utils/projectOrder');

const projects = ['a', 'b', 'c', 'd'].map((id) => ({ _id: id, name: id.toUpperCase() }));
const ids = (list) => list.map((project) => project._id);

test('sortByMyOrder: nothing saved keeps the default order', () => {
  assert.deepEqual(ids(sortByMyOrder(projects)), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(sortByMyOrder(projects, [])), ['a', 'b', 'c', 'd']);
});

test('sortByMyOrder: saved projects come first in the saved order', () => {
  assert.deepEqual(ids(sortByMyOrder(projects, ['c', 'a', 'b', 'd'])), ['c', 'a', 'b', 'd']);
});

test('sortByMyOrder: projects that were never moved keep their default order after the saved ones', () => {
  assert.deepEqual(ids(sortByMyOrder(projects, ['c', 'a'])), ['c', 'a', 'b', 'd']);
});

test('sortByMyOrder: ids of projects that are gone or archived are ignored, and the list is not changed', () => {
  const copy = [...projects];
  assert.deepEqual(ids(sortByMyOrder(projects, ['zzz', 'd', 'a'])), ['d', 'a', 'b', 'c']);
  assert.deepEqual(projects, copy);
});