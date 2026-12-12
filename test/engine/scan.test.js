const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scan } = require('../../engine/scan.js');
const { rng, chars, ALNUM, cat } = require('../helpers/fake-secrets');

const r = rng(42);

test('an Anthropic API key is a sure secret', () => {
  const key = cat('sk-ant-', 'api03-', chars(r, ALNUM + '_-', 93), 'AA');
  const text = `my code fails with ${key} as the key`;
  const [f, ...rest] = scan(text);
  assert.equal(rest.length, 0);
  assert.equal(f.label, 'ANTHROPIC_KEY');
  assert.equal(f.kind, 'secret');
  assert.equal(f.tier, 'sure');
  assert.equal(text.slice(f.start, f.end), key);
});

test('a GitHub token with a valid checksum is sure; a broken checksum is only unsure', () => {
  const { githubToken } = require('../helpers/fake-secrets');
  for (const prefix of ['ghp', 'gho', 'ghu', 'ghs', 'ghr']) {
    const good = githubToken(r, prefix);
    const bad = githubToken(r, prefix, { badChecksum: true });
    const [g] = scan(`token: ${good}`);
    assert.deepEqual([g.label, g.tier, g.value], ['GITHUB_TOKEN', 'sure', good], prefix);
    const [b] = scan(`token: ${bad}`);
    assert.deepEqual([b.label, b.tier, b.value], ['GITHUB_TOKEN', 'unsure', bad], prefix);
  }
});

test('placeholder keys with no randomness are not flagged', () => {
  const placeholders = [
    cat('sk-ant-', 'api03-', 'x'.repeat(93), 'AA'),
    cat('sk-ant-', 'api03-', 'abcdefghijklmnopqrstuvwxyz'.repeat(4).slice(0, 93), 'AA'),
    cat('ghp', '_', 'a'.repeat(36)),
    cat('ghp', '_', 'xxxxxxxxxxXXXXXXXXXX0000000000000000'),
  ];
  for (const p of placeholders) assert.deepEqual(scan(`use ${p} here`), [], p);
});

test('every provider key format is a sure secret with its own label', () => {
  const { providerSamples } = require('../helpers/fake-secrets');
  for (const [label, key] of providerSamples(rng(7))) {
    for (const text of [`here: ${key}`, `KEY="${key}"`, `curl -H 'Authorization: Bearer ${key}' https://api.example.com`]) {
      const found = scan(text);
      assert.equal(found.length, 1, `${label} in ${text.slice(0, 40)}`);
      assert.deepEqual([found[0].label, found[0].tier, found[0].kind, found[0].value], [label, 'sure', 'secret', key], label);
    }
  }
});

test('an AI provider key is sure when the provider is named nearby', () => {
  const deepseek = cat('sk', '-', chars(r, '0123456789abcdef', 32));
  const [d] = scan(`my deepseek key is ${deepseek}`);
  assert.deepEqual([d.label, d.tier], ['DEEPSEEK_KEY', 'sure']);
  const [u] = scan(`the key is ${deepseek}`);
  assert.deepEqual([u.label, u.tier], ['API_KEY', 'unsure']);
  const mistral = chars(r, ALNUM, 32);
  const [m] = scan(`MISTRAL_API_KEY=${mistral}`);
  assert.deepEqual([m.label, m.tier, m.value], ['MISTRAL_KEY', 'sure', mistral]);
});

test('a private key block is a sure secret covering the whole block', () => {
  const { chars, ALNUM } = require('../helpers/fake-secrets');
  const body = Array.from({ length: 6 }, () => chars(r, ALNUM + '+/', 64)).join('\n');
  for (const type of ['', 'RSA ', 'EC ', 'OPENSSH ', 'ENCRYPTED ']) {
    const block = `-----BEGIN ${type}PRIVATE KEY-----\n${body}\n-----END ${type}PRIVATE KEY-----`;
    const text = `why does ssh reject this?\n\n${block}\n\nthanks`;
    const found = scan(text);
    assert.equal(found.length, 1, type);
    assert.deepEqual([found[0].label, found[0].tier, found[0].value], ['PRIVATE_KEY', 'sure', block], type);
  }
});

test('a private key header with an elided body is not flagged', () => {
  const text = '-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----';
  assert.deepEqual(scan(text), []);
  assert.deepEqual(scan('-----BEGIN PUBLIC KEY-----\n' + 'A'.repeat(10) + 'b'.repeat(60) + '\n-----END PUBLIC KEY-----'), []);
});

test('a JWT whose header and payload decode to JSON is a sure secret', () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u_81723', exp: 1893456000, role: 'admin' })}.${chars(r, ALNUM + '_-', 43)}`;
  const [f, ...rest] = scan(`Authorization: Bearer ${jwt}`);
  assert.equal(rest.length, 0);
  assert.deepEqual([f.label, f.tier, f.value], ['JWT', 'sure', jwt]);
});

test('JWT look-alikes and the jwt.io example are not flagged', () => {
  const notJson = `eyJ${chars(r, ALNUM, 30)}.eyJ${chars(r, ALNUM, 30)}.${chars(r, ALNUM, 30)}`;
  assert.deepEqual(scan(notJson), []);
  const jwtIoExample = ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ', 'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'].join('.');
  assert.deepEqual(scan(`try ${jwtIoExample}`), []);
});

test('a password inside a connection string is a sure secret, and only the password is reported', () => {
  const cases = [
    ['postgres://admin:', 'Tr0ub4dor&3-Qx9z', '@db.prod.internal:5432/app'],
    ['mongodb+srv://svc:', 'pZ8vLq2Wm4Ns', '@cluster0.ab12c.mongodb.net/orders?retryWrites=true'],
    ['redis://default:', 'Kj4nP9sQ2xLm', '@redis-12345.c1.us-east-1.cloud.redislabs.com:12345'],
    ['https://deploy:', 'hF7kL2mN9pQ4', '@git.company.com/repo.git'],
  ];
  for (const [pre, password, post] of cases) {
    const text = `connection fails: ${pre}${password}${post}`;
    const found = scan(text);
    assert.equal(found.length, 1, pre);
    assert.deepEqual([found[0].label, found[0].tier, found[0].value], ['PASSWORD', 'sure', password], pre);
    assert.equal(text.slice(found[0].start, found[0].end), password);
  }
});

test('placeholder passwords in connection strings are ignored and local hosts are only unsure', () => {
  for (const pw of ['password', 'pass', 'changeme', 'secret', '${DB_PASSWORD}', '<password>', '****', 'your_password', 'PASSWORD', '$PGPASS', '{{password}}', '[password]', 'xxx']) {
    assert.deepEqual(scan(`postgres://user:${pw}@db.example.com:5432/app`), [], pw);
  }
  const [local] = scan('postgres://app:Kj4nP9sQ2xLm@localhost:5432/dev');
  assert.deepEqual([local.label, local.tier], ['PASSWORD', 'unsure']);
  const [loop] = scan('mysql://root:Kj4nP9sQ2xLm@127.0.0.1/test');
  assert.equal(loop.tier, 'unsure');
});

test('generic password and key assignments are only unsure', () => {
  const pw = scan('DB_PASSWORD="Summer2024!x"');
  assert.deepEqual(pw.map((f) => [f.label, f.tier, f.value]), [['PASSWORD', 'unsure', 'Summer2024!x']]);
  const secret = chars(r, ALNUM, 32);
  for (const text of [`api_key = "${secret}"`, `client_secret: ${secret}`, `export AUTH_TOKEN=${secret}`]) {
    const found = scan(text);
    assert.deepEqual(found.map((f) => [f.label, f.tier, f.value]), [['API_KEY', 'unsure', secret]], text);
  }
});

test('generic assignments of placeholders, code and prose are not flagged', () => {
  for (const text of [
    'api_key = "YOUR_API_KEY"',
    'password = os.environ["DB_PASSWORD"]',
    'token: ${GITHUB_TOKEN}',
    'secret = getSecret()',
    'password: ********',
    'the key: the most important thing is consistency',
    'password = process.env.PASSWORD',
    'Your password: must be at least 12 characters',
    'token = None',
  ]) {
    assert.deepEqual(scan(text), [], text);
  }
});

test('overlapping matches are reported once, as the strongest finding', () => {
  const { providerSamples } = require('../helpers/fake-secrets');
  const [, openai] = providerSamples(rng(3)).find(([l]) => l === 'OPENAI_KEY');
  const found = scan(`OPENAI_API_KEY="${openai}"\npassword: hunter2-but-longer`);
  assert.deepEqual(found.map((f) => [f.label, f.tier]), [['OPENAI_KEY', 'sure'], ['PASSWORD', 'unsure']]);
  assert.ok(found[0].start < found[1].start, 'sorted by position');
});

test('published test and example keys are not flagged', () => {
  const texts = [
    cat('sk', '_test_', chars(r, ALNUM, 24)), // Stripe test mode
    cat('pk', '_test_', chars(r, ALNUM, 24)),
    cat('AKIA', 'IOSFODNN7', 'EXAMPLE'), // AWS documentation key pair
    cat('aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/', 'bPxRfiCYEXAMPLEKEY'),
  ];
  for (const t of texts) assert.deepEqual(scan(t), [], t);
});

test('a key right after an escaped newline or tab in pasted JSON or logs is found', () => {
  const { providerSamples } = require('../helpers/fake-secrets');
  const [, key] = providerSamples(rng(5)).find(([l]) => l === 'ANTHROPIC_KEY');
  for (const esc of ['\\n', '\\r\\n', '\\t']) {
    const text = `{"msg":"auth failed${esc}${key}${esc}retrying"}`;
    const found = scan(text);
    assert.deepEqual(found.map((f) => [f.label, f.value]), [['ANTHROPIC_KEY', key]], esc);
  }
});

test('a connection string password containing @ is reported whole', () => {
  const text = 'postgres://u:Kj4@nP9sQ2@db.prod.example.net/app';
  const [f] = scan(text);
  assert.deepEqual([f.label, f.tier, f.value], ['PASSWORD', 'sure', 'Kj4@nP9sQ2']);
});

test('passwords that only start with $ or % are real; template variables are not', () => {
  for (const pw of ['$uperS3cret!', '%Kj4nP9sQ2']) {
    const [f] = scan(`mysql://app:${pw}@db.prod.example.net/x`);
    assert.deepEqual([f?.label, f?.value], ['PASSWORD', pw], pw);
  }
  for (const pw of ['$DB_PASS', '${DB_PASS}', '%DB_PASS%', '<db-password>', '[password]', '{{ db_pass }}']) {
    assert.deepEqual(scan(`mysql://app:${pw}@db.prod.example.net/x`), [], pw);
  }
});

test('shell output and paths are not underlined as passwords', () => {
  for (const text of ['pwd: /home/user/project', '$ pwd\n/Users/me/code', 'cwd=/srv/app/releases/20241211', 'password_file: ~/.secrets/db.txt', 'PASSWORD_PATH=./config/pass.txt']) {
    assert.deepEqual(scan(text), [], text);
  }
});
