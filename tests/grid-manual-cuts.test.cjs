/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test'),
  assert = require('node:assert/strict');
require('./helpers.cjs');
const { withManualCuts } = require('../lib/grid-manual-cuts.ts');
test('manual cut is added and clears overlapping gaps', () => {
  const day = { date: '2026-12-12', outages: [], downMinutes: 0, gaps: [{ start: '2026-12-12T13:00:00.000Z', end: '2026-12-12T16:00:00.000Z', minutes: 180 }], isolated: [] };
  const out = withManualCuts(day, [{ date: '2026-12-12', start: '2026-12-12T14:00:00.000Z', end: '2026-12-12T15:00:00.000Z' }]);
  assert.equal(out.outages.length, 1);
  assert.equal(out.downMinutes, 60);
  assert.equal(out.gaps.length, 0);
});
