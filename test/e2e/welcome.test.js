const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { launch, storage, extensionId } = require('./harness');
const { rng, providerSamples } = require('../helpers/fake-secrets');

const KEY = providerSamples(rng(71)).find(([l]) => l === 'OPENAI_KEY')[1];
let context;
before(async () => { context = await launch(); });
after(async () => { await context?.close(); });

const welcomeUrl = async () => `chrome-extension://${await extensionId(context)}/welcome.html`;
const transcript = (page) => page.locator('#transcript').innerText();

async function openWelcome(reducedMotion) {
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion });
  await page.goto(await welcomeUrl());
  return page;
}

test('installing the extension opens the welcome page', async () => {
  const url = await welcomeUrl();
  for (let i = 0; i < 40 && !context.pages().some((p) => p.url() === url); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(context.pages().some((p) => p.url() === url));
});

test('the demo plays by itself: typed, underlined, stopped, redacted, sent as a tag', async () => {
  const page = await openWelcome('no-preference');
  await page.waitForFunction(() => /\[OPENAI_KEY_1\]/.test(document.getElementById('transcript').innerText), null, { timeout: 25000 });
  assert.doesNotMatch(await transcript(page), /sk-/, 'the key itself never reaches the chat');
  await page.locator('#step').filter({ hasText: /Your turn/ }).waitFor({ timeout: 6000 });
  assert.equal((await storage(context)).saved, undefined, 'the demo counts nothing');
  await page.close();
});

test('with reduced motion nothing plays; trying it yourself uses the real check and counts nothing', async () => {
  const page = await openWelcome('reduce');
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('#demo-cursor').isVisible(), false, 'no animated cursor');
  assert.equal(await page.locator('prompt-tracer-panel').count(), 0);

  await page.locator('#composer').click();
  await page.keyboard.type(`my key ${KEY}`);
  await page.keyboard.press('Enter');
  await page.locator('prompt-tracer-panel').getByRole('dialog').waitFor({ timeout: 2000 });
  assert.doesNotMatch(await transcript(page), /my key/, 'stopped');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => /my key \[OPENAI_KEY_1\]/.test(document.getElementById('transcript').innerText), null, { timeout: 3000 });
  await page.waitForTimeout(1300);
  const stored = await storage(context);
  assert.equal(stored.saved, undefined);
  await page.close();
});

test('the demo stops as soon as you start typing yourself', async () => {
  const page = await openWelcome('no-preference');
  await page.waitForTimeout(1500);
  await page.locator('#composer').click();
  await page.keyboard.type('hello');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#composer').innerText(), 'hello');
  assert.equal(await page.locator('#demo-cursor').isVisible(), false);
  await page.close();
});
