const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { launch, open, sent, received, storage, clearStorage, setStorage, extensionId, worker } = require('./harness');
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
  await panel(page).getByRole('button', { name: /Redact all & send/ }).click();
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

test('a stopped value that later goes out is not counted, even after Attach anyway remembered it', async () => {
  const page = await open(context, 'https://chatgpt.com/', 'textarea');
  await typeAndEnter(page, `card ${CARD}`);
  await panel(page).getByRole('button', { name: /^Edit/ }).click();
  await page.locator('#file').setInputFiles([{ name: 'c.env', mimeType: 'text/plain', buffer: Buffer.from(`CARD=${CARD}\n`) }]);
  await panel(page).getByRole('button', { name: /Attach anyway/ }).click();
  await page.locator('#composer').click();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
  await page.waitForTimeout(1300);
  assert.equal(await saved(), undefined, 'the card went out in the message');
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

// The popup as Chrome opens it: in its own window, over the active tab of
// the window behind it.
async function popupOver(tabPage) {
  await tabPage.bringToFront();
  const url = `chrome-extension://${await extensionId(context)}/popup.html`;
  const [page] = await Promise.all([
    context.waitForEvent('page', (p) => p.url() === url),
    (await worker(context)).evaluate((u) => chrome.windows.create({ url: u, type: 'popup', focused: false }), url),
  ]);
  await page.waitForLoadState();
  return page;
}

test('the popup shows the total and one line by kind, with no reset', async () => {
  await setStorage(context, { saved: { secret: 12, card: 2, iban: 0, ssn: 0 } });
  const page = await openPopup();
  await page.waitForFunction(() => document.getElementById('total').textContent === '14 leaks stopped');
  assert.equal(await page.locator('#by-kind').textContent(), '12 secrets · 2 card numbers');
  assert.equal(await page.getByRole('button', { name: /reset/i }).count(), 0);
  await setStorage(context, { saved: { secret: 0, card: 0, iban: 1, ssn: 0 } });
  await page.waitForFunction(() => document.getElementById('total').textContent === '1 leak stopped');
  assert.equal(await page.locator('#by-kind').textContent(), '1 bank account');
  await page.close();
});

test('with nothing stopped yet, the popup says so', async () => {
  const page = await openPopup();
  await page.waitForFunction(() => document.getElementById('total').textContent === 'Nothing caught yet');
  assert.match(await page.locator('#by-kind').textContent(), /never the value/);
  await page.close();
});

test('the popup says whether the tab behind it is checked', async () => {
  const chat = await open(context, 'https://claude.ai/');
  let page = await popupOver(chat);
  await page.waitForFunction(() => /Checking this chat/.test(document.getElementById('status').textContent));
  assert.match(await page.locator('#status').textContent(), /claude\.ai/);
  await page.close();

  const other = await context.newPage();
  await other.goto(`chrome-extension://${await extensionId(context)}/popup.html?not-a-chat`);
  page = await popupOver(other);
  await page.waitForFunction(() => /Not checking this tab/.test(document.getElementById('status').textContent));
  await page.close();
  await other.close();
  await chat.close();
});

test('the popup updates while open when a save is counted', async () => {
  const page = await openPopup();
  await page.waitForFunction(() => document.getElementById('total').textContent === 'Nothing caught yet');
  const chat = await open(context, 'https://chatgpt.com/', 'textarea');
  await typeAndEnter(chat, `card ${CARD}`);
  await panel(chat).getByRole('button', { name: /Redact all & send/ }).click();
  await page.waitForFunction(() => document.getElementById('total').textContent === '1 leak stopped', null, { timeout: 3000 });
  await chat.close();
  await page.close();
});

test('turning off "Underline possible secrets" removes amber underlines at once; red ones stay', async () => {
  const chat = await open(context, 'https://chatgpt.com/', 'contenteditable');
  await chat.locator('#composer').click();
  await chat.keyboard.type(`DB_PASSWORD="Summer2024!x" and ${KEY}`);
  const marks = () => chat.evaluate(() => ['sure', 'unsure'].map((k) => (CSS.highlights.get(`prompt-tracer-${k}`)?.size || 0)));
  await chat.waitForFunction(() => CSS.highlights.get('prompt-tracer-unsure')?.size === 1);

  const page = await openPopup();
  const toggle = page.getByRole('switch', { name: /Underline possible secrets/ });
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
