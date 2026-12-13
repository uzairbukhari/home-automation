/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test'),
  assert = require('node:assert/strict');
require('./helpers.cjs');
const { iescoBills, billingCycle } = require('../lib/tariff.ts');
test('real bills are keyed by the first day of their 28th-to-27th cycle', () => {
  assert.equal(billingCycle('2026-10-27', 28), '2026-09-28');
  assert.deepEqual(iescoBills['2026-09-28'], { month: 'Oct 26', units: 52, payable: 1197 });
  assert.equal(iescoBills['2026-10-28'].payable, 1091);
  for (const key of Object.keys(iescoBills)) assert.equal(billingCycle(key, 28), key);
});
