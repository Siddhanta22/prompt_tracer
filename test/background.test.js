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
