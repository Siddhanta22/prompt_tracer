// Builds the quality test set: prompt-like documents with planted fake
// secrets and personal data (whose positions are recorded), plus clean
// documents that only look risky. Generated at run time from a fixed seed, so
// no secret-shaped string is stored in the repo and every run is identical.
const { rng, chars, digits, ALNUM, HEX, providerSamples, cat } = require('../helpers/fake-secrets');
const cleanTexts = require('./clean-texts');

const PLANTED_DOCS = 2400;
const GENERATED_CLEAN_DOCS = 600;

// --- Generators for planted items (test-side code, separate from the engine) ---

function luhnDigit(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    let d = +body[body.length - 1 - i];
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return String((10 - (sum % 10)) % 10);
}

function card(rand) {
  const [prefix, len] = [['4', 16], ['51', 16], ['55', 16], ['2221', 16], ['34', 15], ['37', 15], ['6011', 16], ['3530', 16], ['4', 13], ['62', 16]][Math.floor(rand() * 10)];
  const body = prefix + digits(rand, len - prefix.length - 1);
  const n = body + luhnDigit(body);
  const style = rand();
  if (style < 0.4 || len === 13) return n; // 13-digit cards are not printed in groups
  const sep = style < 0.8 ? ' ' : '-';
  return len === 15 ? [n.slice(0, 4), n.slice(4, 10), n.slice(10)].join(sep) : n.match(/.{1,4}/g).join(sep);
}

function iban(rand) {
  const [cc, len] = [['DE', 22], ['FR', 27], ['GB', 22], ['NL', 18], ['ES', 24], ['IT', 27], ['PL', 28], ['BE', 16], ['CH', 21], ['IE', 22]][Math.floor(rand() * 10)];
  const bban = cc === 'GB' || cc === 'NL' || cc === 'IE' ? chars(rand, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 4) + digits(rand, len - 8) : digits(rand, len - 4);
  const numeric = (bban + cc + '00').replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  const check = String(98n - (BigInt(numeric) % 97n)).padStart(2, '0');
  const value = cc + check + bban;
  return rand() < 0.5 ? value : value.match(/.{1,4}/g).join(' ');
}

function ssn(rand) {
  let area;
  do area = 1 + Math.floor(rand() * 899);
  while (area === 666);
  const group = 1 + Math.floor(rand() * 99);
  const serial = 1 + Math.floor(rand() * 9999);
  const sep = rand() < 0.8 ? '-' : ' ';
  return [String(area).padStart(3, '0'), String(group).padStart(2, '0'), String(serial).padStart(4, '0')].join(sep);
}

function jwt(rand) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'RS256', typ: 'JWT', kid: chars(rand, HEX, 8) })}.${b64({ sub: `user_${digits(rand, 6)}`, iat: 1765400000, exp: 1765486400, scope: 'read write' })}.${chars(rand, ALNUM + '_-', 86)}`;
}

function privateKey(rand) {
  const type = ['', 'RSA ', 'EC ', 'OPENSSH '][Math.floor(rand() * 4)];
  const body = Array.from({ length: 8 }, () => chars(rand, ALNUM + '+/', 64)).join('\n');
  return `-----BEGIN ${type}PRIVATE KEY-----\n${body}\n-----END ${type}PRIVATE KEY-----`;
}

function connectionPassword(rand) {
  return chars(rand, ALNUM, 6) + (rand() < 0.3 ? '@' : '!') + chars(rand, ALNUM, 7);
}

// Each planted kind: label, value maker, and prompt templates. A template
// returns [before, after]: the value goes between them.
const SECRET_TEMPLATES = [
  (v) => [`I'm getting a 401 from the API. Here's my code:\n\`\`\`python\nclient = Client(api_key="`, `")\nprint(client.models.list())\n\`\`\`\nWhat am I doing wrong?`],
  (v) => [`Here's my .env, the app won't start:\nNODE_ENV=production\nPORT=8080\nSERVICE_TOKEN=`, `\nLOG_LEVEL=debug`],
  (v) => [`curl https://api.example.com/v1/chat -H "Authorization: Bearer `, `" -d '{"q":"hi"}' returns 403, why?`],
  (v) => [`my key is `, ` can you check why it fails`],
  (v) => [`Traceback (most recent call last):\n  File "app.py", line 12, in <module>\n    resp = call(token='`, `')\nPermissionError: forbidden`],
  (v) => [`{\n  "service": "billing",\n  "credentials": {\n    "token": "`, `"\n  },\n  "region": "eu-west-1"\n}`],
  (v) => [`docker run -e API_TOKEN=`, ` -p 3000:3000 myorg/app:latest\nthe container exits immediately`],
  (v) => [`Why does this log line fail to parse? {"level":"error","msg":"auth failed\\n`, `\\nretrying"}`],
  (v) => [`Summarize this Slack thread:\nana: deploy is failing\nben: try this key `, `\nana: worked, thanks`],
];

const PLANTED_KINDS = [
  // One kind per sample, so every format of a label is planted (OpenAI has three).
  ...providerSamples(rng(1)).map(([label], i) => ({
    label,
    make: (rand) => providerSamples(rand)[i][1],
    templates: SECRET_TEMPLATES,
  })),
  { label: 'JWT', make: jwt, templates: SECRET_TEMPLATES },
  {
    label: 'PRIVATE_KEY',
    make: privateKey,
    templates: [
      (v) => [`ssh keeps saying "invalid format" for this key:\n\n`, `\n\nWhat's wrong with it?`],
      (v) => [`Convert this key to PEM format:\n`, ``],
    ],
  },
  {
    label: 'PASSWORD',
    make: connectionPassword,
    templates: [
      (v) => [`Can't connect: psql "postgres://app_user:`, `@db-prod-1.internal.company.com:5432/orders" times out`],
      (v) => [`MONGO_URI=mongodb+srv://svc_reader:`, `@cluster0.x7k2p.mongodb.net/analytics?retryWrites=true`],
      (v) => [`git clone https://deploy:`, `@git.company.com/platform/api.git fails with 403`],
    ],
  },
  {
    label: 'CARD_NUMBER',
    make: card,
    templates: [
      (v) => [`Write a polite reply to this customer:\n"Hi, you charged my card `, ` twice for order #48213. Please refund one."`],
      (v) => [`Fill this form for me: Name: Jane Roe, Card: `, `, Exp: 08/28, CVV: 123`],
      (v) => [`Why was the payment declined? card=`, ` amount=49.00 currency=USD`],
      (v) => [`checkout fails with card `, ` 08 28 123, is the format wrong?`],
    ],
  },
  {
    label: 'IBAN',
    make: iban,
    templates: [
      (v) => [`Draft a payment reminder. Invoice 2024-118, pay to IBAN `, ` by Friday.`],
      (v) => [`Translate to German: "Please transfer the deposit to `, ` and send confirmation."`],
    ],
  },
  {
    label: 'SSN',
    make: ssn,
    templates: [
      (v) => [`Draft an offer letter for Maria Lopez (SSN `, `), start date Jan 6, salary $95,000.`],
      (v) => [`Check this W-2 for errors: Employee: John Smith, SSN: `, `, Wages: 72,400.00`],
    ],
  },
];

function plantedDocs() {
  const rand = rng(2024);
  const docs = [];
  for (let i = 0; i < PLANTED_DOCS; i++) {
    const kind = PLANTED_KINDS[i % PLANTED_KINDS.length];
    const value = kind.make(rand);
    const [before, after] = kind.templates[Math.floor(rand() * kind.templates.length)](value);
    docs.push({ text: before + value + after, planted: [{ label: kind.label, start: before.length, end: before.length + value.length }] });
  }
  return docs;
}

// --- Generated clean documents: look-alikes in prompt-like wrappers ---

function cleanDocs() {
  const rand = rng(77);
  const uuid = () => [8, 4, 4, 4, 12].map((n) => chars(rand, HEX, n)).join('-');
  const makers = [
    () => `Deleted rows with ids ${uuid()}, ${uuid()} and ${uuid()} — can I restore them?`,
    () => `git show ${chars(rand, HEX, 40)} --stat`,
    () => `checksum: sha256:${chars(rand, HEX, 64)}`,
    () => `Image digest ${cat('sha', '256:')}${chars(rand, HEX, 64)} is not found in the registry`,
    () => `Order #${digits(rand, 8 + Math.floor(rand() * 13))} hasn't arrived yet, can you write a complaint?`,
    () => `Call +44 20 ${digits(rand, 4)} ${digits(rand, 4)} or +1-${digits(rand, 3)}-555-${digits(rand, 4)}`,
    () => `Encoded payload: ${Buffer.from(chars(rand, ALNUM, 48)).toString('base64')}`,
    () => `Session id ${chars(rand, ALNUM, 32)} expired, how do I extend session lifetime?`,
    () => `Correlation-ID: ${chars(rand, HEX, 32)} in the logs, what does it mean?`,
    () => `Build ${digits(rand, 4)}.${digits(rand, 2)}.${digits(rand, 3)} failed at step ${digits(rand, 2)}`,
  ];
  return Array.from({ length: GENERATED_CLEAN_DOCS }, (_, i) => ({ text: makers[i % makers.length](), planted: [] }));
}

function buildCorpus() {
  const clean = [...cleanTexts.map((text) => ({ text, planted: [] })), ...cleanDocs()];
  return { planted: plantedDocs(), clean };
}

module.exports = { buildCorpus };
