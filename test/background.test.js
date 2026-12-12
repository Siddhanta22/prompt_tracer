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

test('totals cannot be reset by a message: there is no reset any more', async () => {
  const { chrome } = loadExtensionScript('background.js');
  await chrome.send({ type: 'saved', counts: { secret: 4 } });
  assert.equal(await chrome.send({ type: 'resetSaved' }), undefined);
  assert.deepEqual(totals(chrome), { ...ZERO, secret: 4 });
});

test('a fresh install opens the welcome page once; updates and Chrome updates do not', async () => {
  for (const [details, opened] of [
    [{ reason: 'install' }, ['chrome-extension://test-extension/welcome.html']],
    [{ reason: 'update', previousVersion: '2.3.0' }, []],
    [{ reason: 'chrome_update' }, []],
  ]) {
    const { chrome } = loadExtensionScript('background.js');
    await chrome.installedListeners[0](details);
    assert.deepEqual(chrome.opened.map((t) => t.url), opened, details.reason);
  }
});

test('a chat tab the extension checks gets the active icon and title; other senders change nothing', async () => {
  const { chrome } = loadExtensionScript('background.js');
  await chrome.send({ type: 'attached' }, { id: 'test-extension', tab: { id: 7 } });
  await new Promise((r) => setImmediate(r));
  const seven = chrome.perTab.get(7);
  assert.equal(seven.title, 'Prompt Tracer: checking this chat');
  assert.match(seven.icon['16'], /icons\/active-16\.png$/);
  await chrome.send({ type: 'attached' }, { id: 'some-other-extension', tab: { id: 8 } });
  await chrome.send({ type: 'attached' }, { id: 'test-extension' }); // not from a tab
  assert.deepEqual([...chrome.perTab.keys()], [7]);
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
  assert.equal((await chrome.send({ type: 'saved', counts: { secret: 1 } })).ok, false);
  chrome.storage.local.set = set;
  assert.equal((await chrome.send({ type: 'saved', counts: { card: 1 } })).ok, true);
  assert.deepEqual(totals(chrome), { ...ZERO, card: 1 });
});
