const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadExtensionScript } = require('./helpers/load-extension-script');

async function install(details, existing = { promptHistory: ['old prompt'], 'openai-api-key': 'sk-old' }) {
  const { chrome } = loadExtensionScript('background.js');
  await chrome.storage.local.set(existing);
  assert.equal(chrome.installedListeners.length, 1);
  await chrome.installedListeners[0](details);
  return chrome.store;
}

test('updating from 1.x wipes everything 1.x stored', async () => {
  const store = await install({ reason: 'update', previousVersion: '1.0.1' });
  assert.equal(store.size, 0);
});

test('updating within 2.x keeps stored data', async () => {
  const store = await install({ reason: 'update', previousVersion: '2.0.0' });
  assert.equal(store.size, 2);
});

test('fresh installs and Chrome updates leave storage alone', async () => {
  for (const reason of ['install', 'chrome_update', 'shared_module_update']) {
    const store = await install({ reason });
    assert.equal(store.size, 2, reason);
  }
});

const ZERO = { secret: 0, card: 0, iban: 0, ssn: 0 };
const totals = (chrome) => JSON.parse(JSON.stringify(chrome.store.get('saved'))); // plain copy from the script's realm

test('saves add up per kind, even when several tabs report at once', async () => {
  const { chrome } = loadExtensionScript('background.js');
  await Promise.all([
    chrome.send({ type: 'saved', counts: { secret: 2, card: 1 } }),
    chrome.send({ type: 'saved', counts: { secret: 1, ssn: 1 } }),
    chrome.send({ type: 'saved', counts: { iban: 1 } }),
  ]);
  assert.deepEqual(totals(chrome), { secret: 3, card: 1, iban: 1, ssn: 1 });
});

test('Reset sets every total back to 0', async () => {
  const { chrome } = loadExtensionScript('background.js');
  await chrome.send({ type: 'saved', counts: { secret: 4 } });
  await chrome.send({ type: 'resetSaved' });
  assert.deepEqual(totals(chrome), ZERO);
});

test('only counts are stored: unknown kinds, odd numbers and other senders are ignored', async () => {
  const { chrome } = loadExtensionScript('background.js');
  await chrome.send({ type: 'saved', counts: { secret: 1, value: 'sk-live-abc', card: -3, iban: 1.5, ssn: '2' } });
  await chrome.send({ type: 'saved', counts: { secret: 1 } }, { id: 'some-other-extension' });
  assert.deepEqual(totals(chrome), { ...ZERO, secret: 1 });
  assert.deepEqual([...chrome.store.keys()], ['saved']);
});

test('a failed update replies not ok, and later updates still run', async () => {
  const { chrome } = loadExtensionScript('background.js');
  const set = chrome.storage.local.set;
  chrome.storage.local.set = async () => { throw new Error('quota'); };
  assert.equal((await chrome.send({ type: 'resetSaved' })).ok, false);
  chrome.storage.local.set = set;
  assert.equal((await chrome.send({ type: 'saved', counts: { card: 1 } })).ok, true);
  assert.deepEqual(totals(chrome), { ...ZERO, card: 1 });
});
