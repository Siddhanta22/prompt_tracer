const { test } = require('node:test');
const assert = require('node:assert/strict');
const describe = require('../../content/describe.js');
const { scan } = require('../../engine/scan.js');
const { assignTags } = require('../../engine/redact.js');
const { rng, providerSamples } = require('../helpers/fake-secrets');

const samples = Object.fromEntries(providerSamples(rng(61)).map(([label, key]) => [label, key]));
const KEY = samples.OPENAI_KEY;
const CARD = '4539 7877 8932 8790';

// What the stop panel lists for a message.
function rowsFor(text, opts) {
  const findings = scan(text);
  return describe.rows(findings.map((f) => ({ finding: f, line: describe.lineOf(text, f.start) })), assignTags(findings), opts);
}

test('one row per value: a repeated key is one row listing its lines', () => {
  const rows = rowsFor(`a ${KEY}\nb\nc ${KEY}\nd ${CARD}`);
  assert.deepEqual(rows.map((r) => [r.name, r.where, r.tag, r.count]), [
    ['OpenAI key', 'lines 1, 3', '[OPENAI_KEY_1]', 1],
    ['Card number', 'line 4', '[CARD_NUMBER_1]', 1],
  ]);
  assert.equal(rows[1].preview, '•••• 8790');
});

test('possible passwords are listed first, marked unsure, with a question mark', () => {
  const rows = rowsFor(`key ${KEY}\nDB_PASSWORD="Summer2024!x"`);
  assert.deepEqual(rows.map((r) => [r.name, r.tier, r.tag]), [
    ['Password?', 'unsure', '[PASSWORD_1]'],
    ['OpenAI key', 'sure', '[OPENAI_KEY_1]'],
  ]);
});

test('a value on many lines lists the first three and how many more', () => {
  const rows = rowsFor(Array.from({ length: 6 }, (_, i) => `${i} ${KEY}`).join('\n'));
  assert.equal(rows[0].where, 'lines 1, 2, 3 and 3 more');
});

test('rows in files name the file', () => {
  const findings = scan(`K=${KEY}`);
  const rows = describe.rows([{ finding: findings[0], file: 'prod.env', line: 1 }, { finding: findings[0], file: 'prod.env', line: 4 }], assignTags(findings));
  assert.equal(rows[0].where, 'prod.env, lines 1, 4');
});

test('past the limit, values of one kind are grouped into a single row', () => {
  const keys = providerSamples(rng(62)).filter(([l]) => l === 'GITHUB_TOKEN').map(([, k]) => k);
  for (let s = 63; keys.length < 5; s++) keys.push(providerSamples(rng(s)).find(([l]) => l === 'GITHUB_TOKEN')[1]);
  keys.length = 5;
  const text = [...keys.map((k, i) => `t${i} ${k}`), `card ${CARD}`].join('\n');
  assert.equal(rowsFor(text).length, 6, 'under the limit every value has its row');
  const rows = rowsFor(text, { limit: 3 });
  assert.deepEqual(rows.map((r) => [r.name, r.preview, r.where, r.count]), [
    ['GitHub token × 5', '5 different values', 'lines 1–5', 5],
    ['Card number', '•••• 8790', 'line 6', 1],
  ]);
  assert.equal(rows[0].tag, '[GITHUB_TOKEN_1] to [GITHUB_TOKEN_5]');
});

test('a group spread over several files names how many, not one line range', () => {
  const keys = [];
  for (let s = 80; keys.length < 3; s++) keys.push(providerSamples(rng(s)).find(([l]) => l === 'GITHUB_TOKEN')[1]);
  const findings = keys.flatMap((k) => scan(`T=${k}`));
  const rows = describe.rows(findings.map((f, i) => ({ finding: f, file: i ? 'b.env' : 'a.env', line: i ? 400 : 2 })), assignTags(findings), { limit: 1 });
  assert.equal(rows[0].where, '2 files');
});

test('send title, main button and Send anyway follow what is redacted', () => {
  const rows = rowsFor(`key ${KEY}\ncard ${CARD}\nDB_PASSWORD="Summer2024!x"`);
  const at = (...done) => describe.sendSummary(rows, new Set(done));
  assert.deepEqual(at(), { title: 'Hold on: this has 2 secrets and 1 possible password', primary: 'Redact all & send', anyway: true });
  assert.deepEqual(at(rows[1].id), { title: '1 of 3 redacted', primary: 'Redact all & send', anyway: true });
  assert.deepEqual(at(rows[1].id, rows[2].id), { title: '2 of 3 redacted', primary: 'Redact all & send', anyway: true },
    'a possible password left is still redacted by the main button');
  assert.deepEqual(at(...rows.map((r) => r.id)), { title: 'All 3 redacted', primary: 'Send', anyway: false });
});

test('send titles name the kinds when there are one or two, and count past that', () => {
  const title = (text) => describe.sendSummary(rowsFor(text), new Set()).title;
  const KEY2 = Object.fromEntries(providerSamples(rng(8))).OPENAI_KEY;
  assert.equal(title(`card ${CARD}`), 'Hold on: this has a card number');
  assert.equal(title(`key ${KEY}`), 'Hold on: this has an OpenAI key');
  assert.equal(title(`a ${KEY}\nb ${KEY2}`), 'Hold on: this has 2 OpenAI keys');
  assert.equal(title(`key ${KEY}\ncard ${CARD}`), 'Hold on: this has an OpenAI key and a card number');
  assert.equal(title(`ssn 536-90-4271 card ${CARD}`), 'Hold on: this has a Social Security number and a card number');
  assert.equal(title(`key ${KEY}\nDB_PASSWORD="Summer2024!x"`), 'Hold on: this has an OpenAI key and a possible password');
  assert.equal(title(`key ${KEY}\ncard ${CARD}\nssn 536-90-4271`), 'Hold on: this has 3 secrets');
  const one = rowsFor(`key ${KEY}`);
  assert.equal(describe.sendSummary(one, new Set([one[0].id])).title, 'Redacted', 'not "All 1 redacted"');
});

test('kind names take the right article and plural', () => {
  assert.equal(describe.kindPhrase('AWS_ACCESS_KEY', 'sure', 1), 'an AWS access key');
  assert.equal(describe.kindPhrase('NPM_TOKEN', 'sure', 1), 'an npm token');
  assert.equal(describe.kindPhrase('XAI_KEY', 'sure', 1), 'an xAI key');
  assert.equal(describe.kindPhrase('GITHUB_TOKEN', 'sure', 1), 'a GitHub token');
  assert.equal(describe.kindPhrase('JWT', 'sure', 2), '2 login tokens (JWT)');
  assert.equal(describe.kindPhrase('IBAN', 'sure', 1), 'a bank account (IBAN)');
  assert.equal(describe.kindPhrase('API_KEY', 'unsure', 1), 'a possible API key');
  assert.equal(describe.kindPhrase('PASSWORD', 'unsure', 3), '3 possible passwords');
});

test('file titles name the file or count the files', () => {
  const findings = scan(`K=${KEY}\nC=${CARD}`);
  const tags = assignTags(findings);
  const one = describe.rows(findings.map((f) => ({ finding: f, file: '.env', line: 1 })), tags);
  assert.equal(describe.attachTitle(one, ['.env']), 'Hold on: .env has an OpenAI key and a card number');
  assert.equal(describe.attachTitle(one.slice(0, 1), ['a.env', 'b.env']), 'Hold on: 2 files have an OpenAI key');
});
