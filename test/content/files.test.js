const { test } = require('node:test');
const assert = require('node:assert/strict');
const files = require('../../content/files.js');
const { rng, providerSamples } = require('../helpers/fake-secrets');

const samples = Object.fromEntries(providerSamples(rng(31)).map(([label, key]) => [label, key]));
const KEY = samples.OPENAI_KEY;
const GH = samples.GITHUB_TOKEN;
const file = (name, text, type = '') => new File([text], name, { type });

test('text files and code are checked; images, PDFs and archives are not', () => {
  for (const name of ['notes.txt', '.env', '.env.local', 'config.json', 'deploy.yaml', 'k8s.yml', 'data.csv', 'app.log',
    'main.py', 'index.ts', 'server.go', 'id_rsa', 'server.pem', '.npmrc', 'Dockerfile', 'README.md']) {
    assert.equal(files.isCheckable(file(name, 'x')), true, name);
  }
  for (const name of ['photo.png', 'scan.jpg', 'report.pdf', 'backup.zip', 'slides.pptx', 'song.mp3']) {
    assert.equal(files.isCheckable(file(name, 'x')), false, name);
  }
  assert.equal(files.isCheckable(file('unknown', 'x', 'text/plain')), true, 'a text type with no known name');
});

test('files over 5 MB are not checked', () => {
  assert.equal(files.isCheckable(file('big.log', 'a'.repeat(5 * 1024 * 1024 + 1))), false);
  assert.equal(files.isCheckable(file('ok.log', 'a'.repeat(5 * 1024 * 1024))), true);
});

test('a file with a key is held with its sure findings; unsure findings alone do not hold it', async () => {
  const held = await files.check(file('.env', `OPENAI_API_KEY=${KEY}\nDEBUG=1\n`));
  assert.equal(held.status, 'found');
  assert.deepEqual(held.findings.map((f) => f.label), ['OPENAI_KEY']);

  const unsure = await files.check(file('.env', 'DB_PASSWORD="Summer2024!x"\n'));
  assert.equal(unsure.status, 'clean');
  assert.deepEqual(unsure.findings, []);
});

test('a file with a NUL byte is treated as binary and not checked', async () => {
  const r = await files.check(new File([`key ${KEY}`, new Uint8Array([0, 1, 2])], 'blob.txt'));
  assert.equal(r.status, 'skipped');
});

test('redacted copies keep the name and type, and share tags across files', async () => {
  const a = await files.check(file('a.env', `KEY=${KEY}\nTOKEN=${GH}\n`, 'text/plain'));
  const b = await files.check(file('b.json', `{"token": "${GH}"}`, 'application/json'));
  const tags = new Map();
  const copyA = files.redactedCopy(a, tags);
  const copyB = files.redactedCopy(b, tags);
  assert.equal(copyA.name, 'a.env');
  assert.equal(copyA.type, 'text/plain');
  assert.equal(copyB.name, 'b.json');
  assert.equal(await copyA.text(), 'KEY=[OPENAI_KEY_1]\nTOKEN=[GITHUB_TOKEN_1]\n');
  assert.equal(await copyB.text(), '{"token": "[GITHUB_TOKEN_1]"}');
});
