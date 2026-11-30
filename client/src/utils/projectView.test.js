// client/src/utils/projectView.test.js
// Unit tests for the search, Show and Sort by rules. They need no browser or server.
// Run with: node --test src/utils/projectView.test.js (inside the client folder)

import test from 'node:test';
import assert from 'node:assert/strict';
import { INACTIVE_AFTER_DAYS, isActive, lastActivity, getVisibleProjects } from './projectView.js';

const NOW = new Date('2026-11-20T12:00:00Z');
const daysAgo = (days) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

// Builds a small project object like the ones the server sends.
const make = (name, createdDaysAgo, visitedDaysAgo) => ({
  id: name,
  name,
  createdAt: daysAgo(createdDaysAgo),
  lastVisitedAt: visitedDaysAgo === undefined ? null : daysAgo(visitedDaysAgo),
});

// Saved order is Bravo, Alpha, Charlie, Delta.
const projects = [
  make('Bravo', 40, 2), // visited 2 days ago: active
  make('Alpha', 100, 30), // visited 30 days ago: inactive
  make('Charlie', 5), // created 5 days ago, never visited: active
  make('Delta', 60), // created 60 days ago, never visited: inactive
];
const names = (list) => list.map((p) => p.name);
const view = (options) => names(getVisibleProjects(projects, { now: NOW, ...options }));

test('lastActivity: uses the visit date, or the creation date if never visited', () => {
  assert.equal(lastActivity(make('A', 10, 3)), new Date(daysAgo(3)).getTime());
  assert.equal(lastActivity(make('B', 10)), new Date(daysAgo(10)).getTime());
});

test('isActive: the cut-off day still counts as active, one day later does not', () => {
  assert.equal(isActive(make('A', 90, INACTIVE_AFTER_DAYS), NOW), true);
  assert.equal(isActive(make('B', 90, INACTIVE_AFTER_DAYS + 1), NOW), false);
});

test('isActive: a new project that was never visited is active', () => {
  assert.equal(isActive(make('New', 1), NOW), true);
});

test('default view keeps every project in the saved order', () => {
  assert.deepEqual(view({}), ['Bravo', 'Alpha', 'Charlie', 'Delta']);
});

test('Show active and Show inactive split the projects', () => {
  assert.deepEqual(view({ show: 'active' }), ['Bravo', 'Charlie']);
  assert.deepEqual(view({ show: 'inactive' }), ['Alpha', 'Delta']);
});

test('Sort by recently visited puts the newest activity first', () => {
  // Bravo 2 days ago, Charlie 5 (created), Alpha 30, Delta 60
  assert.deepEqual(view({ sort: 'visited' }), ['Bravo', 'Charlie', 'Alpha', 'Delta']);
});

test('Sort by least recently visited reverses it', () => {
  assert.deepEqual(view({ sort: 'visited-oldest' }), ['Delta', 'Alpha', 'Charlie', 'Bravo']);
});

test('Sort by created: newest and oldest', () => {
  assert.deepEqual(view({ sort: 'created' }), ['Charlie', 'Bravo', 'Delta', 'Alpha']);
  assert.deepEqual(view({ sort: 'created-oldest' }), ['Alpha', 'Delta', 'Bravo', 'Charlie']);
});

test('Sort by name ignores upper and lower case', () => {
  const mixed = [make('beta', 1), make('Alpha', 1), make('gamma', 1)];
  assert.deepEqual(names(getVisibleProjects(mixed, { sort: 'name', now: NOW })), ['Alpha', 'beta', 'gamma']);
});

test('search, Show and Sort by work together', () => {
  assert.deepEqual(view({ search: 'a', show: 'inactive', sort: 'name' }), ['Alpha', 'Delta']);
  assert.deepEqual(view({ search: '  CHAR ' }), ['Charlie']);
});

test('the original list is never changed by sorting', () => {
  const before = names(projects);
  getVisibleProjects(projects, { sort: 'name', now: NOW });
  assert.deepEqual(names(projects), before);
});

test('Show favourites only keeps the projects marked as favourite', () => {
  const marked = projects.map((project) => (project.name === 'Alpha' || project.name === 'Delta' ? { ...project, favourite: true } : project));
  assert.deepEqual(names(getVisibleProjects(marked, { show: 'favourites', now: NOW })), ['Alpha', 'Delta']);
});

test('favourites are shown first whatever the sort is, and keep that sort between themselves', () => {
  const marked = projects.map((project) => (project.name === 'Alpha' || project.name === 'Charlie' ? { ...project, favourite: true } : project));
  assert.deepEqual(names(getVisibleProjects(marked, { now: NOW })), ['Alpha', 'Charlie', 'Bravo', 'Delta']);
  assert.deepEqual(names(getVisibleProjects(marked, { sort: 'name', now: NOW })), ['Alpha', 'Charlie', 'Bravo', 'Delta']);
  assert.deepEqual(names(getVisibleProjects(marked, { sort: 'visited', now: NOW })), ['Charlie', 'Alpha', 'Bravo', 'Delta']);
});