import test from 'node:test';
import assert from 'node:assert/strict';
import { loadRepoScout, toPlain } from './helpers.mjs';

const sandbox = loadRepoScout(['config', 'utils']);
const { CONFIG, CATEGORIES, LANGUAGES, SORTS, utils: U } = sandbox.RepoScout;

test('config exposes frozen, well-formed options', () => {
  assert.ok(Object.isFrozen(CONFIG));
  assert.ok(Object.isFrozen(CATEGORIES));
  assert.ok(Object.isFrozen(LANGUAGES));
  assert.ok(Object.isFrozen(SORTS));

  assert.equal(CONFIG.PER_PAGE, 12);
  assert.equal(CONFIG.MAX_RESULTS, 1000);
  assert.equal(CONFIG.REQUEST_TIMEOUT_MS, 30000);

  assert.ok(CATEGORIES.every((category) => Object.isFrozen(category)));
  assert.ok(CATEGORIES.every((category) => category.id && category.label && category.icon && category.query));
  assert.equal(new Set(CATEGORIES.map((category) => category.id)).size, CATEGORIES.length);
  assert.ok(CATEGORIES.some((category) => category.id === CONFIG.DEFAULT_CATEGORY_ID));

  assert.equal(new Set(SORTS.map((sort) => sort.id)).size, SORTS.length);
  assert.ok(SORTS.every((sort) => sort.id && sort.label && sort.order === 'desc'));
  assert.ok(SORTS.some((sort) => sort.id === CONFIG.DEFAULT_SORT_ID));

  assert.equal(new Set(LANGUAGES).size, LANGUAGES.length);
});

test('formatNumber handles values and invalid input', () => {
  assert.equal(U.formatNumber(4222), '4,222');
  assert.equal(U.formatNumber(0), '0');
  assert.equal(U.formatNumber('1200'), '1,200');
  assert.equal(U.formatNumber(undefined), '0');
  assert.equal(U.formatNumber(Number.NaN), '0');
});

test('formatCompactNumber abbreviates thousands and millions', () => {
  assert.equal(U.formatCompactNumber(999), '999');
  assert.equal(U.formatCompactNumber(1000), '1K');
  assert.equal(U.formatCompactNumber(1500), '1.5K');
  assert.equal(U.formatCompactNumber(-1500), '-1.5K');
  assert.equal(U.formatCompactNumber(1_000_000), '1M');
  assert.equal(U.formatCompactNumber('nope'), '0');
});

test('formatRelativeTime describes past and future dates', () => {
  const now = Date.parse('2026-06-15T12:00:00Z');
  assert.equal(U.formatRelativeTime('2026-06-15T11:59:50Z', now), 'just now');
  assert.equal(U.formatRelativeTime('2026-06-15T10:00:00Z', now), '2 hours ago');
  assert.equal(U.formatRelativeTime('2026-06-14T12:00:00Z', now), 'yesterday');
  assert.equal(U.formatRelativeTime('2026-06-12T12:00:00Z', now), '3 days ago');
  assert.equal(U.formatRelativeTime('2026-06-17T12:00:00Z', now), 'in 2 days');
  assert.equal(U.formatRelativeTime('not-a-date', now), '');
});

test('formatFullDate renders locale dates and falls back for invalid input', () => {
  const timestamp = Date.parse('2020-02-02T12:00:00Z');
  const expected = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(timestamp);
  assert.equal(U.formatFullDate('2020-02-02T12:00:00Z'), expected);
  assert.equal(U.formatFullDate(''), 'Unknown');
});

test('formatClockTime renders a clock time', () => {
  const timestamp = Date.parse('2026-06-15T14:05:00Z');
  const expected = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(timestamp);
  assert.equal(U.formatClockTime(timestamp), expected);
});

test('formatCountdown rounds up to readable units', () => {
  const now = Date.parse('2026-06-15T12:00:00Z');
  assert.equal(U.formatCountdown(now - 5000, now), 'any moment now');
  assert.equal(U.formatCountdown(now + 1000, now), 'in 1 second');
  assert.equal(U.formatCountdown(now + 5000, now), 'in 5 seconds');
  assert.equal(U.formatCountdown(now + 90_000, now), 'in about 2 minutes');
  assert.equal(U.formatCountdown(now + 3_600_000, now), 'in about 1 hour');
  assert.equal(U.formatCountdown(now + 7_200_000, now), 'in about 2 hours');
});

test('getInitials produces up to two uppercase alphanumerics', () => {
  assert.equal(U.getInitials('acme-labs'), 'AC');
  assert.equal(U.getInitials('x'), 'X');
  assert.equal(U.getInitials(''), 'GH');
  assert.equal(U.getInitials('---'), 'GH');
  assert.equal(U.getInitials(null), 'GH');
  assert.equal(U.getInitials('my repo'), 'MY');
});

test('getLanguageColor returns known colors and a fallback', () => {
  assert.equal(U.getLanguageColor('JavaScript'), '#e9c846');
  assert.equal(U.getLanguageColor('TypeScript'), '#3178c6');
  assert.equal(U.getLanguageColor('Brainfuck'), '#7c8a81');
  assert.equal(U.getLanguageColor(null), '#7c8a81');
});

test('getActivity classifies repository momentum', () => {
  const now = Date.parse('2026-06-15T12:00:00Z');
  const daysAgo = (days) => new Date(now - days * 86_400_000).toISOString();

  const activity = (input) => toPlain(U.getActivity(input, now));

  assert.deepEqual(activity(daysAgo(10)), { id: 'active', label: 'Active' });
  assert.deepEqual(activity(daysAgo(90)), { id: 'active', label: 'Active' });
  assert.deepEqual(activity(daysAgo(91)), { id: 'steady', label: 'Steady' });
  assert.deepEqual(activity(daysAgo(365)), { id: 'steady', label: 'Steady' });
  assert.deepEqual(activity(daysAgo(366)), { id: 'quiet', label: 'Quiet' });
  assert.deepEqual(activity('nope'), { id: 'unknown', label: 'No push data' });
  assert.deepEqual(activity(null), { id: 'unknown', label: 'No push data' });
});

test('issue URL builders append the right paths', () => {
  const repoUrl = 'https://github.com/acme-labs/openapi-kit';
  assert.equal(U.getIssuesUrl(repoUrl), `${repoUrl}/issues`);
  assert.equal(
    U.getGoodFirstIssuesUrl(repoUrl),
    `${repoUrl}/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22`
  );
});
