// server/tests/projectOrder.test.js
// Tests for the personal project order and favourites rules. No database needed.
// Run with: npm test (inside the server folder)

const test = require('node:test');
const assert = require('node:assert/strict');
const { sortByMyOrder, favouriteIds } = require('../utils/projectOrder');

const projects = ['a', 'b', 'c', 'd'].map((id) => ({ _id: id, name: id.toUpperCase() }));
const ids = (list) => list.map((project) => project._id);
const positions = (...order) => order.map((projectId, position) => ({ projectId, position }));

test('sortByMyOrder: nothing saved keeps the default order', () => {
  assert.deepEqual(ids(sortByMyOrder(projects)), ['a', 'b', 'c', 'd']);
  assert.deepEqual(ids(sortByMyOrder(projects, [])), ['a', 'b', 'c', 'd']);
});

test('sortByMyOrder: saved projects come first in the saved order', () => {
  assert.deepEqual(ids(sortByMyOrder(projects, positions('c', 'a', 'b', 'd'))), ['c', 'a', 'b', 'd']);
});

test('sortByMyOrder: projects that were never moved keep their default order after the saved ones', () => {
  assert.deepEqual(ids(sortByMyOrder(projects, positions('c', 'a'))), ['c', 'a', 'b', 'd']);
});

test('sortByMyOrder: a row with no position (only a favourite) does not move the project', () => {
  const rows = [{ projectId: 'c', favourite: true, position: null }, ...positions('d')];
  assert.deepEqual(ids(sortByMyOrder(projects, rows)), ['d', 'a', 'b', 'c']);
});

test('sortByMyOrder: ids of projects that are gone are ignored, and the list is not changed', () => {
  const copy = [...projects];
  assert.deepEqual(ids(sortByMyOrder(projects, positions('zzz', 'd', 'a'))), ['d', 'a', 'b', 'c']);
  assert.deepEqual(projects, copy);
});

test('favouriteIds: only the projects marked as favourite, as text ids', () => {
  const rows = [
    { projectId: { toString: () => 'a' }, favourite: true },
    { projectId: 'b', favourite: false },
    { projectId: 'c' },
  ];
  assert.deepEqual([...favouriteIds(rows)], ['a']);
  assert.equal(favouriteIds().size, 0);
});