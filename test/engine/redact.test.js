const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scan } = require('../../engine/scan.js');
const { redact } = require('../../engine/redact.js');
const { rng, providerSamples } = require('../helpers/fake-secrets');

const samples = Object.fromEntries(providerSamples(rng(9)).map(([label, key]) => [label, key]));

test('each finding is replaced by a labelled, numbered tag', () => {
  const text = `key ${samples.OPENAI_KEY} and card 4539 7877 8932 8790.`;
  assert.equal(redact(text, scan(text)), 'key [OPENAI_KEY_1] and card [CARD_NUMBER_1].');
});

test('the same value gets the same tag; different values of one label count up', () => {
  const a = samples.GITHUB_TOKEN;
  const b = providerSamples(rng(10)).find(([l]) => l === 'GITHUB_TOKEN')[1];
  const text = `old ${a}\nnew ${b}\nagain ${a}`;
  assert.equal(redact(text, scan(text)), 'old [GITHUB_TOKEN_1]\nnew [GITHUB_TOKEN_2]\nagain [GITHUB_TOKEN_1]');
});

test('a card shown two ways is one value, and only given findings are replaced', () => {
  const text = 'card 4539787789328790, i.e. 4539 7877 8932 8790; password = "Summer2024!x"';
  const sure = scan(text).filter((f) => f.tier === 'sure');
  assert.equal(redact(text, sure), 'card [CARD_NUMBER_1], i.e. [CARD_NUMBER_1]; password = "Summer2024!x"');
});

test('text without findings is returned unchanged', () => {
  assert.equal(redact('nothing here', []), 'nothing here');
});

test('tag numbers count per exact label, even when one label starts with another', () => {
  const { extendTags } = require('../../engine/redact.js');
  const tags = new Map([['x', '[AWS_ACCESS_KEY_1]']]);
  extendTags(tags, [{ label: 'AWS', ruleId: 'none', value: 'v', start: 0, end: 1 }]);
  assert.equal(tags.get('AWS\u0000v'), '[AWS_1]');
});
