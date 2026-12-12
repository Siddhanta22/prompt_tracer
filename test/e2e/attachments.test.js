const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { launch, open, received, SITES } = require('./harness');
const { rng, providerSamples } = require('../helpers/fake-secrets');

const KEY = providerSamples(rng(41)).find(([l]) => l === 'OPENAI_KEY')[1];
const SECRET_ENV = `DEBUG=1\nOPENAI_API_KEY=${KEY}\n`;
const REDACTED_ENV = 'DEBUG=1\nOPENAI_API_KEY=[OPENAI_KEY_1]\n';
const CLEAN_LOG = 'GET /health 200\nGET /api 401\n';

let context;
before(async () => { context = await launch(); });
after(async () => { await context?.close(); });

const panel = (page) => page.locator('prompt-tracer-panel');
const asFile = (name, text, mimeType = 'text/plain') => ({ name, mimeType, buffer: Buffer.from(text) });
const pick = (page, files) => page.locator('#file').setInputFiles(files);
const waitForFiles = (page, n) => page.waitForFunction((count) => window.__files.length >= count, n, { timeout: 3000 });
const names = async (page) => (await received(page)).map((f) => `${f.via}:${f.name}`).sort();

// Drop and paste as the page would see them, with files in the event.
const drop = (page, files) => page.evaluate((list) => {
  const dt = new DataTransfer();
  for (const f of list) dt.items.add(new File([f.text], f.name, { type: 'text/plain' }));
  const target = document.getElementById('composer');
  target.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
  target.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
  target.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}, files);
const paste = (page, files) => page.evaluate((list) => {
  const dt = new DataTransfer();
  for (const f of list) dt.items.add(new File([f.text], f.name, { type: 'text/plain' }));
  document.getElementById('composer').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, files);

test('a file with a key is held on every site; the site receives nothing until you choose', async () => {
  for (const site of Object.keys(SITES)) {
    const page = await open(context, site);
    await pick(page, [asFile('.env', SECRET_ENV)]);
    await assert.doesNotReject(panel(page).getByRole('dialog').waitFor({ timeout: 2000 }), site);
    assert.match(await panel(page).getByRole('heading').textContent(), /^Not attached: \.env has 1 secret$/, site);
    assert.deepEqual(await received(page), [], site);
    assert.equal(await page.locator('#file').evaluate((i) => i.files.length), 0, `${site}: the input no longer holds the file`);
    await page.close();
  }
});

test('clean text files, images and unsure findings go through untouched, with no panel', async () => {
  const page = await open(context, 'https://chatgpt.com/');
  await pick(page, [asFile('app.log', CLEAN_LOG), asFile('photo.png', `not text ${KEY}`, 'image/png'), asFile('.env', 'DB_PASSWORD="Summer2024!x"\n')]);
  await waitForFiles(page, 3);
  assert.deepEqual(await names(page), ['picker:.env', 'picker:app.log', 'picker:photo.png']);
  assert.equal((await received(page)).find((f) => f.name === 'photo.png').text, `not text ${KEY}`);
  assert.equal(await panel(page).count(), 0);
  await page.close();
});

test('Attach redacted copy sends a copy with tags in place of the key, plus the clean files', async () => {
  const page = await open(context, 'https://claude.ai/');
  await pick(page, [asFile('.env', SECRET_ENV), asFile('app.log', CLEAN_LOG)]);
  await panel(page).getByRole('button', { name: /Attach redacted copy/ }).click();
  await waitForFiles(page, 2);
  const files = await received(page);
  assert.deepEqual(files.map((f) => f.name), ['.env', 'app.log'], 'order kept');
  assert.equal(files[0].text, REDACTED_ENV);
  assert.equal(files[1].text, CLEAN_LOG);
  assert.equal(await panel(page).count(), 0);
  await page.close();
});

test('Remove file, or Esc, attaches only the clean files', async () => {
  for (const how of ['button', 'Escape']) {
    const page = await open(context, 'https://gemini.google.com/');
    await pick(page, [asFile('.env', SECRET_ENV), asFile('app.log', CLEAN_LOG)]);
    await panel(page).getByRole('dialog').waitFor();
    if (how === 'button') await panel(page).getByRole('button', { name: /Remove file/ }).click();
    else {
      await page.waitForTimeout(700); // the panel takes focus once armed
      await page.keyboard.press('Escape');
    }
    await waitForFiles(page, 1);
    await page.waitForTimeout(200);
    assert.deepEqual(await names(page), ['picker:app.log'], how);
    assert.equal(await panel(page).count(), 0, how);
    await page.close();
  }
});

test('Attach anyway sends the original file, and this tab stops asking about its values', async () => {
  const page = await open(context, 'https://grok.com/', 'textarea');
  await pick(page, [asFile('.env', SECRET_ENV)]);
  await panel(page).getByRole('button', { name: /Attach anyway/ }).click();
  await waitForFiles(page, 1);
  assert.equal((await received(page))[0].text, SECRET_ENV);
  assert.match(await page.locator('prompt-tracer-toast').getByRole('status').textContent(), /^Attached as written\. Won't ask about it again in this tab\./);

  await pick(page, [asFile('.env', SECRET_ENV)]);
  await waitForFiles(page, 2);
  assert.equal(await panel(page).count(), 0, 'the same file is not held again');
  await page.locator('#composer').click();
  await page.keyboard.type(`the key ${KEY}`);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
  assert.equal(await panel(page).count(), 0, 'nor the same value in a message');
  await page.close();
});

test('the file panel shows each value with what replaces it', async () => {
  const page = await open(context, 'https://claude.ai/');
  await pick(page, [asFile('.env', SECRET_ENV + `AGAIN=${KEY}\n`)]);
  await panel(page).getByRole('dialog').waitFor();
  const rows = await panel(page).getByRole('listitem').allTextContents();
  assert.equal(rows.length, 1);
  assert.match(rows[0], /OpenAI key.*→ {2}\[OPENAI_KEY_1\].*\.env, lines 2, 3/);
  await page.close();
});

test('dropped and pasted files are held and can be attached redacted', async () => {
  for (const [via, attach] of [['drop', drop], ['paste', paste]]) {
    const page = await open(context, 'https://chat.mistral.ai/');
    await attach(page, [{ name: 'prod.env', text: SECRET_ENV }]);
    await panel(page).getByRole('dialog').waitFor({ timeout: 2000 });
    assert.deepEqual(await received(page), [], via);
    await panel(page).getByRole('button', { name: /Attach redacted copy/ }).click();
    await waitForFiles(page, 1);
    assert.deepEqual(await received(page), [{ via, name: 'prod.env', type: 'text/plain', text: REDACTED_ENV }], via);
    await page.close();
  }
});

test('typing while a file is held keeps the panel; a stopped send covers it, and it comes back', async () => {
  const page = await open(context, 'https://chatgpt.com/', 'textarea');
  await pick(page, [asFile('.env', SECRET_ENV)]);
  await panel(page).getByRole('dialog').waitFor();
  await page.locator('#composer').click();
  await page.keyboard.type(`and here is ${KEY}`);
  assert.equal(await panel(page).getAttribute('data-owner'), 'attach', 'typing does not close the file panel');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('prompt-tracer-panel')?.dataset.owner === 'send');
  await panel(page).getByRole('button', { name: /^Edit/ }).click();
  await page.waitForFunction(() => document.querySelector('prompt-tracer-panel')?.dataset.owner === 'attach');
  assert.deepEqual(await received(page), [], 'the held file was not attached meanwhile');
  await panel(page).getByRole('button', { name: /Attach redacted copy/ }).click();
  await waitForFiles(page, 1);
  assert.equal((await received(page))[0].text, REDACTED_ENV);
  await page.close();
});

test('picking again while a file is held checks the new files too, one panel after the other', async () => {
  const page = await open(context, 'https://chat.deepseek.com/');
  await pick(page, [asFile('first.env', SECRET_ENV)]);
  await panel(page).getByRole('dialog').waitFor();
  await pick(page, [asFile('second.env', SECRET_ENV)]);
  await page.waitForFunction(() => /second\.env/.test(document.querySelector('prompt-tracer-panel')?.shadowRoot.textContent));
  assert.equal(await page.locator('#file').evaluate((i) => i.files.length), 0, 'the new pick is not left in the input');
  await panel(page).getByRole('button', { name: /Remove file/ }).click();
  await page.waitForFunction(() => /first\.env/.test(document.querySelector('prompt-tracer-panel')?.shadowRoot.textContent));
  await panel(page).getByRole('button', { name: /Remove file/ }).click();
  await page.waitForTimeout(200);
  assert.deepEqual(await received(page), []);
  assert.equal(await page.locator('#file').evaluate((i) => i.files.length), 0);
  assert.equal(await panel(page).count(), 0);
  await page.close();
});

test('a file dropped on a file input reaches the input', async () => {
  const page = await open(context, 'https://copilot.microsoft.com/');
  await page.evaluate((text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'drop.env', { type: 'text/plain' }));
    document.getElementById('file').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, SECRET_ENV);
  await panel(page).getByRole('button', { name: /Attach redacted copy/ }).click();
  await waitForFiles(page, 1);
  assert.deepEqual(await received(page), [{ via: 'picker', name: 'drop.env', type: 'text/plain', text: REDACTED_ENV }]);
  await page.close();
});

test('text pasted together with a held file is still pasted when the file is removed', async () => {
  const page = await open(context, 'https://www.perplexity.ai/', 'textarea');
  await page.locator('#composer').click();
  await page.evaluate((text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'p.env', { type: 'text/plain' }));
    dt.setData('text/plain', 'see the attached file');
    document.getElementById('composer').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, SECRET_ENV);
  await panel(page).getByRole('button', { name: /Remove file/ }).click();
  await page.waitForFunction(() => document.getElementById('composer').value === 'see the attached file', null, { timeout: 2000 });
  assert.deepEqual(await received(page), []);
  await page.close();
});
