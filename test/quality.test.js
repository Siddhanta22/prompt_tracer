// Quality targets agreed for v1, measured on the generated test set.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { evaluate } = require('./corpus/evaluate');

const r = evaluate();

test('at most 1 in 100 stops is wrong (precision of sure findings >= 99%)', () => {
  assert.ok(r.precision >= 0.99, `precision ${r.precision}; false stops: ${JSON.stringify(r.falseStops.slice(0, 5))}`);
});

test('at least 95% of planted items are caught as sure, and every label at least 90%', () => {
  assert.ok(r.recall >= 0.95, `recall ${r.recall}`);
  for (const [label, s] of Object.entries(r.perLabel)) assert.ok(s.found / s.planted >= 0.9, `${label}: ${s.found}/${s.planted}`);
});

test('scans are fast enough to run while typing', () => {
  // Generous bounds so slow CI machines pass; the report shows real numbers.
  assert.ok(r.speed.typical2kb < 5, `2 KB took ${r.speed.typical2kb} ms`);
  assert.ok(r.speed.paste100kb < 50, `100 KB took ${r.speed.paste100kb} ms`);
});
