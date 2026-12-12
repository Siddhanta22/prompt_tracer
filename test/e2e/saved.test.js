const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { launch, open, sent, received, storage, clearStorage, setStorage, extensionId } = require('./harness');
const { rng, providerSamples } = require('../helpers/fake-secrets');

const KEY = providerSamples(rng(51)).find(([l]) => l === 'OPENAI_KEY')[1];
const CARD = '4539 7877 8932 8790';
let context;
before(async () => { context = await launch(); });
after(async () => { await context?.close(); });
beforeEach(async () => { await clearStorage(context); });

const panel = (page) => page.locator('prompt-tracer-panel');
const saved = async () => (await storage(context)).saved;
const waitForSaved = async (expected) => {
  for (let i = 0; i < 40; i++) {
    const now = await saved();
    if (now && Object.keys(expected).every((k) => now[k] === expected[k])) return now;
    await new Promise((r) => setTimeout(r, 50));
  }
  return saved();
};
const typeAndEnter = async (page, text) => {
  await page.locator('#composer').click();
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
};

test('Redact & send counts each redacted value once, by kind', async () => {
  const page = await open(context, 'https://chatgpt.com/', 'textarea');
  await typeAndEnter(page, `key ${KEY} again ${KEY} card ${CARD}`);
  await panel(page).getByRole('button', { name: /Redact & send/ }).click();
  assert.deepEqual(await waitForSaved({ secret: 1, card: 1, iban: 0, ssn: 0 }), { secret: 1, card: 1, iban: 0, ssn: 0 });
  await page.close();
});

test('Edit counts a value only once it is gone at the next send; Send anyway counts nothing', async () => {
  const page = await open(context, 'https://claude.ai/', 'textarea');
  await typeAndEnter(page, `card ${CARD} key ${KEY}`);
  await panel(page).getByRole('button', { name: /^Edit/ }).click();
  // Remove the card, keep the key: the send is stopped again.
  await page.locator('#composer').fill(`key ${KEY}`);
  await page.keyboard.press('Enter');
  await panel(page).getByRole('dialog').waitFor();
  assert.equal(await saved(), undefined, 'nothing counted while the message is not sent');
  await panel(page).getByRole('button', { name: /Send anyway/ }).click();
  await page.waitForFunction(() => window.__sent.length === 1);
  assert.deepEqual(await waitForSaved({ secret: 0, card: 1, iban: 0, ssn: 0 }), { secret: 0, card: 1, iban: 0, ssn: 0 }, 'the card was removed; the key went out');
  await page.close();
});

test('deleting the value by typing, without pressing Edit, counts too', async () => {
  const page = await open(context, 'https://chatgpt.com/', 'textarea');
  await typeAndEnter(page, `card ${CARD}`);
  await panel(page).getByRole('dialog').waitFor();
  await page.locator('#composer').fill('no card after all');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__sent.length === 1);
  assert.deepEqual(await waitForSaved({ card: 1 }), { secret: 0, card: 1, iban: 0, ssn: 0 });
  await page.close();
});

test('an Enter the site ignores counts nothing yet; the real send does', async () => {
  const page = await open(context, 'https://chatgpt.com/', 'textarea');
  await typeAndEnter(page, `card ${CARD}`);
  await panel(page).getByRole('button', { name: /^Edit/ }).click();
  await page.locator('#composer').fill('no card');
  await page.evaluate(() => { window.__busy = true; });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1600);
  assert.equal(await saved(), undefined, 'the site did not send');
  await page.evaluate(() => { window.__busy = false; });
  await page.keyboard.press('Enter');
  assert.deepEqual(await waitForSaved({ card: 1 }), { secret: 0, card: 1, iban: 0, ssn: 0 });
  await page.close();
});

test('a value sent anyway is never counted later, even when the next message leaves it out', async () => {
  const page = await open(context, 'https://chatgpt.com/', 'textarea');
  await typeAndEnter(page, `card ${CARD}`);
  await panel(page).getByRole('button', { name: /Send anyway/ }).click();
  await page.waitForFunction(() => window.__sent.length === 1);
  await page.waitForTimeout(1200);
  await typeAndEnter(page, 'thanks');
  await page.waitForTimeout(1300);
  assert.equal(await saved(), undefined);
  await page.close();
});

test('a clean send counts nothing', async () => {
  const page = await open(context, 'https://chatgpt.com/', 'textarea');
  await typeAndEnter(page, 'hello');
  await page.waitForTimeout(300);
  assert.deepEqual(await sent(page), ['hello']);
  assert.equal(await saved(), undefined);
  await page.close();
});

test('Attach redacted copy and Remove file count; Attach anyway does not', async () => {
  const file = { name: '.env', mimeType: 'text/plain', buffer: Buffer.from(`KEY=${KEY}\nCARD=${CARD}\n`) };
  const page = await open(context, 'https://gemini.google.com/');
  for (const choice of [/Attach redacted copy/, /Remove file/, /Attach anyway/]) {
    await page.locator('#file').setInputFiles([file]);
    await panel(page).getByRole('button', { name: choice }).click();
    await page.waitForTimeout(150);
  }
  assert.deepEqual(await waitForSaved({ secret: 2, card: 2, iban: 0, ssn: 0 }), { secret: 2, card: 2, iban: 0, ssn: 0 });
  assert.equal((await received(page)).length, 2);
  await page.close();
});

async function openPopup() {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${await extensionId(context)}/popup.html`);
  return page;
}

test('the popup shows the totals, and Reset asks once, then sets them to 0', async () => {
  await setStorage(context, { saved: { secret: 9, card: 3, iban: 1, ssn: 1 } });
  const page = await openPopup();
  await page.waitForFunction(() => document.getElementById('total').textContent === '14');
  assert.equal(await page.locator('[data-kind="secret"] .count').textContent(), '9');
  assert.equal(await page.locator('[data-kind="ssn"] .count').textContent(), '1');
  assert.equal(await page.locator('#total-word').textContent(), 'leaks stopped');

  assert.equal(await page.getByRole('button', { name: 'Reset', exact: true }).isVisible(), false, 'no confirmation before asking');
  await page.getByRole('button', { name: 'Reset totals' }).click();
  assert.deepEqual(await saved(), { secret: 9, card: 3, iban: 1, ssn: 1 }, 'the first click only asks');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  assert.deepEqual(await waitForSaved({ secret: 0, card: 0, iban: 0, ssn: 0 }), { secret: 0, card: 0, iban: 0, ssn: 0 });
  await page.waitForFunction(() => !document.getElementById('empty').hidden);
  assert.equal(await page.getByRole('button', { name: /^Reset/ }).first().isVisible(), false, 'nothing to reset at 0');
  await page.close();
});

test('the popup updates while open when a save is counted', async () => {
  const page = await openPopup();
  await page.waitForFunction(() => !document.getElementById('empty').hidden);
  const chat = await open(context, 'https://chatgpt.com/', 'textarea');
  await typeAndEnter(chat, `card ${CARD}`);
  await panel(chat).getByRole('button', { name: /Redact & send/ }).click();
  await page.waitForFunction(() => document.getElementById('total').textContent === '1', null, { timeout: 3000 });
  assert.equal(await page.locator('#total-word').textContent(), 'leak stopped');
  await chat.close();
  await page.close();
});

test('turning off "Underline unsure findings" removes amber underlines at once; red ones stay', async () => {
  const chat = await open(context, 'https://chatgpt.com/', 'contenteditable');
  await chat.locator('#composer').click();
  await chat.keyboard.type(`DB_PASSWORD="Summer2024!x" and ${KEY}`);
  const marks = () => chat.evaluate(() => ['sure', 'unsure'].map((k) => (CSS.highlights.get(`prompt-tracer-${k}`)?.size || 0)));
  await chat.waitForFunction(() => CSS.highlights.get('prompt-tracer-unsure')?.size === 1);

  const page = await openPopup();
  const toggle = page.getByRole('switch', { name: /Underline unsure findings/ });
  assert.equal(await toggle.getAttribute('aria-checked'), 'true', 'on by default');
  await toggle.click();
  for (let i = 0; i < 40 && (await storage(context)).underlineUnsure !== false; i++) await page.waitForTimeout(50);
  assert.equal((await storage(context)).underlineUnsure, false);
  await chat.waitForFunction(() => !CSS.highlights.get('prompt-tracer-unsure')?.size, null, { timeout: 2000 });
  assert.deepEqual(await marks(), [1, 0]);

  await toggle.click();
  await chat.waitForFunction(() => CSS.highlights.get('prompt-tracer-unsure')?.size === 1, null, { timeout: 2000 });
  await page.close();
  await chat.close();
});
