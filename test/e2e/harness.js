// Loads the unpacked extension into Playwright's Chromium and serves the mock
// chat app at the real site addresses, so content scripts inject as they
// would on the real sites. No request leaves the machine.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-chat.html'), 'utf8');

const SITES = {
  'https://chatgpt.com/': 'contenteditable',
  'https://claude.ai/': 'contenteditable',
  'https://gemini.google.com/': 'contenteditable',
  'https://grok.com/': 'textarea',
  'https://chat.deepseek.com/': 'textarea',
  'https://copilot.microsoft.com/': 'textarea',
  'https://www.perplexity.ai/': 'contenteditable',
  'https://chat.mistral.ai/': 'contenteditable',
};

async function launch() {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`],
  });
  // Anything not handled below is blocked, so tests never touch the network.
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'chrome-extension:') return route.continue(); // the extension's own pages
    const site = `${url.protocol}//${url.host}/`;
    if (SITES[site] && route.request().resourceType() === 'document') {
      return route.fulfill({ contentType: 'text/html', body: MOCK.replace('<html lang="en">', `<html lang="en" data-editor="${SITES[site]}">`) });
    }
    return route.abort();
  });
  return context;
}

// Opens a site and waits until the extension has attached (it adds the
// stylesheet for its underlines).
async function open(context, site, editor) {
  const page = await context.newPage();
  await page.goto(editor ? `${site}?editor=${editor}` : site);
  await page.waitForFunction(() => document.querySelector('style[data-prompt-tracer]'), null, { timeout: 5000 });
  return page;
}

const sent = (page) => page.evaluate(() => window.__sent);
const received = (page) => page.evaluate(() => window.__files);

// The extension's service worker, to read and clear its storage.
async function worker(context) {
  return context.serviceWorkers()[0] || context.waitForEvent('serviceworker');
}
const storage = async (context) => (await worker(context)).evaluate(() => chrome.storage.local.get(null));
const clearStorage = async (context) => (await worker(context)).evaluate(() => chrome.storage.local.clear());
const setStorage = async (context, items) => (await worker(context)).evaluate((v) => chrome.storage.local.set(v), items);
const extensionId = async (context) => new URL((await worker(context)).url()).host;

module.exports = { launch, open, sent, received, storage, clearStorage, setStorage, extensionId, worker, SITES };
