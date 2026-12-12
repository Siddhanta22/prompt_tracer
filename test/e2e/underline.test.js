const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { launch, open } = require('./harness');
const { rng, providerSamples } = require('../helpers/fake-secrets');

const KEY = providerSamples(rng(31)).find(([l]) => l === 'GITHUB_TOKEN')[1];
let context;
before(async () => { context = await launch(); });
after(async () => { await context?.close(); });

// Text under each underline kind, read from the page.
const underlined = (page) => page.evaluate(() => {
  const out = { sure: [], unsure: [] };
  for (const kind of ['sure', 'unsure']) {
    const h = CSS.highlights.get(`prompt-tracer-${kind}`);
    if (h) for (const r of h) if (!r.collapsed) out[kind].push(r.toString());
    const overlay = document.querySelector('prompt-tracer-overlay');
    if (overlay) for (const m of overlay.shadowRoot.querySelectorAll(`mark.${kind}`)) out[kind].push(m.textContent);
  }
  return out;
});

const settle = (page) => page.waitForTimeout(300);

for (const editor of ['contenteditable', 'textarea']) {
  test(`${editor}: sure findings get a red underline and unsure ones an amber one, while typing`, async () => {
    const page = await open(context, 'https://chatgpt.com/', editor);
    await page.locator('#composer').click();
    await page.keyboard.type(`token ${KEY}`);
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('DB_PASSWORD="Summer2024!x"');
    await settle(page);
    assert.deepEqual(await underlined(page), { sure: [KEY], unsure: ['Summer2024!x'] });
    await page.close();
  });

  test(`${editor}: underlines go away when the text is removed`, async () => {
    const page = await open(context, 'https://chatgpt.com/', editor);
    await page.locator('#composer').click();
    await page.keyboard.type(`token ${KEY}`);
    await settle(page);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('Backspace');
    await settle(page);
    assert.deepEqual(await underlined(page), { sure: [], unsure: [] });
    await page.close();
  });
}

test('textarea overlay sits exactly over the text and lets clicks through', async () => {
  const page = await open(context, 'https://grok.com/');
  await page.locator('#composer').click();
  await page.keyboard.type(`token ${KEY}`);
  await settle(page);
  const geo = await page.evaluate(() => {
    const ta = document.querySelector('#composer').getBoundingClientRect();
    const host = document.querySelector('prompt-tracer-overlay');
    const box = host.shadowRoot.querySelector('.mirror').getBoundingClientRect();
    return { ta: [ta.left, ta.top, ta.width, ta.height], box: [box.left, box.top, box.width, box.height], pe: getComputedStyle(host).pointerEvents };
  });
  assert.deepEqual(geo.box.map(Math.round), geo.ta.map(Math.round));
  assert.equal(geo.pe, 'none');
  await page.close();
});
