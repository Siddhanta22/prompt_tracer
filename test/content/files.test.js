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

test('a redacted copy of a Latin-1 file keeps every other byte as it was', async () => {
  // "José,Müller,<card>" in Latin-1: é = 0xE9, ü = 0xFC, not valid UTF-8.
  const before = Buffer.concat([Buffer.from([0x4a, 0x6f, 0x73, 0xe9]), Buffer.from(',M'), Buffer.from([0xfc]), Buffer.from('ller,4539 7877 8932 8790\n')]);
  const r = await files.check(new File([before], 'users.csv', { type: 'text/csv' }));
  assert.equal(r.status, 'found');
  const out = Buffer.from(await files.redactedCopy(r, new Map()).arrayBuffer());
  assert.deepEqual(out, Buffer.concat([Buffer.from([0x4a, 0x6f, 0x73, 0xe9]), Buffer.from(',M'), Buffer.from([0xfc]), Buffer.from('ller,[CARD_NUMBER_1]\n')]));
});

test('a UTF-8 byte order mark survives redaction', async () => {
  const r = await files.check(new File([Buffer.from([0xef, 0xbb, 0xbf]), `é ${KEY}`], 'k.txt'));
  const out = Buffer.from(await files.redactedCopy(r, new Map()).arrayBuffer());
  assert.deepEqual(out, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('é [OPENAI_KEY_1]')]));
});

test('UTF-16 text files (as Windows tools write them) are checked and redacted in UTF-16', async () => {
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`key=${KEY}\n`, 'utf16le')]);
  const r = await files.check(new File([le], 'keys.txt'));
  assert.equal(r.status, 'found');
  const out = Buffer.from(await files.redactedCopy(r, new Map()).arrayBuffer());
  assert.deepEqual(out, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('key=[OPENAI_KEY_1]\n', 'utf16le')]));

  const beText = Buffer.from(`key=${KEY}\n`, 'utf16le').swap16();
  const rb = await files.check(new File([Buffer.from([0xfe, 0xff]), beText], 'keys-be.txt'));
  assert.equal(rb.status, 'found');
  const outBe = Buffer.from(await files.redactedCopy(rb, new Map()).arrayBuffer());
  assert.deepEqual(outBe, Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from('key=[OPENAI_KEY_1]\n', 'utf16le').swap16()]));
});

test('a big file with thousands of findings is checked and redacted quickly', async () => {
  const card = (i) => { // distinct valid Visa numbers
    const body = `4539${String(i).padStart(11, '0')}`;
    let sum = 0;
    for (let k = 0; k < 15; k++) { let d = +body[14 - k]; if (k % 2 === 0) { d *= 2; if (d > 9) d -= 9; } sum += d; }
    return body + ((10 - (sum % 10)) % 10);
  };
  const rows = Array.from({ length: 20000 }, (_, i) => `customer${i},${card(i + 1000)},${'x'.repeat(150)}`);
  const t0 = performance.now();
  const r = await files.check(new File([rows.join('\n')], 'customers.csv'));
  const lines = files.lineNumbers(r.text, r.findings);
  const copy = files.redactedCopy(r, new Map());
  const ms = performance.now() - t0;
  assert.equal(r.findings.length, 20000);
  assert.equal(lines[19999], 20000);
  assert.match((await copy.text()).split('\n')[19999], /^customer19999,\[CARD_NUMBER_20000\],/);
  assert.ok(ms < 3000, `took ${ms} ms`);
});
