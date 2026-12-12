const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { launch, open, extensionId, worker } = require('./harness');

let context;
before(async () => { context = await launch(); });
after(async () => { await context?.close(); });

// The toolbar title Chrome shows for each open tab, by its address.
const titles = async () => (await worker(context)).evaluate(async () => {
  const tabs = await chrome.tabs.query({});
  return Promise.all(tabs.map(async (t) => [t.id, await chrome.action.getTitle({ tabId: t.id })]));
});

test('a chat tab shows "checking this chat"; once it goes to another page, the default comes back', async () => {
  const page = await open(context, 'https://claude.ai/');
  await page.waitForTimeout(300);
  const [[id, title]] = (await titles()).filter(([, t]) => t === 'Prompt Tracer: checking this chat');
  assert.equal(title, 'Prompt Tracer: checking this chat');
  await page.goto(`chrome-extension://${await extensionId(context)}/popup.html`);
  await page.waitForTimeout(300);
  const after = new Map(await titles());
  assert.equal(after.get(id), 'Prompt Tracer: not checking this tab');
  await page.close();
});
