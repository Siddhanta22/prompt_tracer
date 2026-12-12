// Builds fake secrets in valid formats at test time. Nothing secret-shaped is
// written into the repo, so GitHub push protection and anyone copying the repo
// never see a real-looking key.
const zlib = require('node:zlib');

const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const HEX = '0123456789abcdef';

// Seeded PRNG (mulberry32) so a failing case can be reproduced.
function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function chars(rand, alphabet, n) {
  let s = '';
  for (let i = 0; i < n; i++) s += alphabet[Math.floor(rand() * alphabet.length)];
  return s;
}

function base62(n, width) {
  let s = '';
  while (n > 0) {
    s = BASE62[n % 62] + s;
    n = Math.floor(n / 62);
  }
  return s.padStart(width, '0');
}

// GitHub tokens end in a base62 CRC32 of the 30 random characters.
// Uses Node's zlib.crc32 so the checksum is computed independently of the engine.
function githubToken(rand, prefix = 'ghp', { badChecksum = false } = {}) {
  const body = chars(rand, ALNUM, 30);
  let sum = base62(zlib.crc32(body), 6);
  if (badChecksum) sum = sum.slice(0, 5) + (sum[5] === 'A' ? 'B' : 'A');
  return `${prefix}_${body}${sum}`;
}

function cat(...parts) {
  return parts.join('');
}

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = LOWER.toUpperCase();
const DIGITS = '0123456789';
const URLSAFE = ALNUM + '_-';
const digits = (rand, n) => chars(rand, DIGITS, n);

// One fake key per provider rule, in that provider's real format. Prefixes are
// split with cat() so this file never contains a scannable key.
function providerSamples(rand) {
  const c = (alphabet, n) => chars(rand, alphabet, n);
  return [
    ['ANTHROPIC_KEY', cat('sk-ant-', 'api03-', c(URLSAFE, 93), 'AA')],
    ['ANTHROPIC_KEY', cat('sk-ant-', 'admin01-', c(URLSAFE, 93), 'AA')],
    ['OPENAI_KEY', cat('sk-', 'proj-', c(URLSAFE, 74), 'T3Blbk', 'FJ', c(URLSAFE, 74))],
    ['OPENAI_KEY', cat('sk-', 'svcacct-', c(URLSAFE, 58), 'T3Blbk', 'FJ', c(URLSAFE, 58))],
    ['OPENAI_KEY', cat('sk-', c(ALNUM, 20), 'T3Blbk', 'FJ', c(ALNUM, 20))],
    ['OPENROUTER_KEY', cat('sk-', 'or-v1-', c(HEX, 64))],
    ['XAI_KEY', cat('xai', '-', c(ALNUM, 80))],
    ['GROQ_KEY', cat('gsk', '_', c(ALNUM, 52))],
    ['PERPLEXITY_KEY', cat('pplx', '-', c(ALNUM, 48))],
    ['HUGGINGFACE_TOKEN', cat('hf', '_', c(LOWER + UPPER, 34))],
    ['REPLICATE_TOKEN', cat('r8', '_', c(ALNUM, 37))],
    ['GITHUB_TOKEN', githubToken(rand, 'ghp')],
    ['GITHUB_TOKEN', cat('github', '_pat_', c(ALNUM + '_', 82))],
    ['GITLAB_TOKEN', cat('glpat', '-', c(URLSAFE, 20))],
    ['AWS_ACCESS_KEY', cat('AK', 'IA', c(UPPER + '234567', 16))],
    ['GOOGLE_API_KEY', cat('AI', 'za', c(URLSAFE, 35))],
    ['SLACK_TOKEN', cat('xo', 'xb-', digits(rand, 12), '-', digits(rand, 13), '-', c(ALNUM, 24))],
    ['SLACK_TOKEN', cat('xo', 'xp-', digits(rand, 12), '-', digits(rand, 12), '-', digits(rand, 13), '-', c(HEX, 32))],
    ['SLACK_WEBHOOK', cat('https://hooks.', 'slack.com/services/', 'T', c(UPPER + DIGITS, 8), '/B', c(UPPER + DIGITS, 10), '/', c(ALNUM, 24))],
    ['STRIPE_KEY', cat('sk', '_live_', c(ALNUM, 99))],
    ['STRIPE_KEY', cat('rk', '_live_', c(ALNUM, 24))],
    ['SENDGRID_KEY', cat('SG', '.', c(URLSAFE, 22), '.', c(URLSAFE, 43))],
    ['NPM_TOKEN', cat('npm', '_', c(ALNUM, 36))],
    ['PYPI_TOKEN', cat('pypi-', 'AgEIcHlwaS5vcmc', c(URLSAFE, 120))],
    ['SHOPIFY_TOKEN', cat('shp', 'at_', c(HEX, 32))],
    ['DIGITALOCEAN_TOKEN', cat('dop', '_v1_', c(HEX, 64))],
    ['DOPPLER_TOKEN', cat('dp', '.pt.', c(ALNUM, 43))],
    ['DATABRICKS_TOKEN', cat('da', 'pi', c(HEX, 32))],
    ['LINEAR_KEY', cat('lin', '_api_', c(ALNUM, 40))],
    ['NOTION_TOKEN', cat('ntn', '_', digits(rand, 11), c(ALNUM, 35))],
    ['POSTMAN_KEY', cat('PM', 'AK-', c(HEX, 24), '-', c(HEX, 34))],
    ['ATLASSIAN_TOKEN', cat('AT', 'ATT3', c(URLSAFE, 180))],
    ['SUPABASE_KEY', cat('sb', '_secret_', c(URLSAFE, 31))],
    ['VAULT_TOKEN', cat('hv', 's.', c(URLSAFE, 95))],
    ['HEROKU_KEY', cat('HR', 'KU-AA', c(URLSAFE, 58))],
    ['VERCEL_TOKEN', cat('vc', 'p_', c(URLSAFE, 56))],
    ['SENTRY_TOKEN', cat('sntry', 'u_', c(HEX, 64))],
    ['FIGMA_TOKEN', cat('fig', 'd_', c(URLSAFE, 40))],
  ];
}

module.exports = { rng, chars, digits, ALNUM, HEX, LOWER, UPPER, URLSAFE, githubToken, providerSamples, cat };
