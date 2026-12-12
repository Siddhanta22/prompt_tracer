const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { launch, open, sent, SITES } = require('./harness');
const { rng, providerSamples } = require('../helpers/fake-secrets');

const KEY = providerSamples(rng(21)).find(([l]) => l === 'OPENAI_KEY')[1];
let context;
before(async () => { context = await launch(); });
after(async () => { await context?.close(); });

const panel = (page) => page.locator('prompt-tracer-panel');

test('a message with a key is not sent on any site; the stop panel opens instead', async () => {
  for (const site of Object.keys(SITES)) {
    const page = await open(context, site);
    await page.locator('#composer').click();
    await page.keyboard.type(`my key is ${KEY} why 401?`);
    await page.keyboard.press('Enter');
    await assert.doesNotReject(panel(page).getByRole('dialog').waitFor({ timeout: 2000 }), site);
    assert.deepEqual(await sent(page), [], site);
    await page.close();
  }
});

const typeAndEnter = async (page, text) => {
  await page.locator('#composer').click();
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
};
const EDITORS = ['textarea', 'contenteditable'];

test('clean messages and messages with only unsure findings send normally', async () => {
  for (const editor of EDITORS) {
    const page = await open(context, 'https://chatgpt.com/', editor);
    await typeAndEnter(page, 'what is the capital of France?');
    await typeAndEnter(page, 'DB_PASSWORD="Summer2024!x" is in my config');
    assert.deepEqual(await sent(page), ['what is the capital of France?', 'DB_PASSWORD="Summer2024!x" is in my config'], editor);
    assert.equal(await panel(page).count(), 0, editor);
    await page.close();
  }
});

test('Shift+Enter adds a line, and Enter that confirms IME input is not a send', async () => {
  const page = await open(context, 'https://claude.ai/', 'textarea');
  await page.locator('#composer').click();
  await page.keyboard.type(`line one ${KEY}`);
  await page.keyboard.press('Shift+Enter');
  assert.equal(await panel(page).count(), 0);
  await page.locator('#composer').dispatchEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true });
  assert.equal(await panel(page).count(), 0);
  await page.close();
});

test('Redact & send sends the message with tags in place of the key', async () => {
  for (const editor of EDITORS) {
    const page = await open(context, 'https://chatgpt.com/', editor);
    await typeAndEnter(page, `my key is ${KEY} and again ${KEY} why 401?`);
    await panel(page).getByRole('button', { name: /Redact all & send/ }).click();
    await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
    assert.deepEqual(await sent(page), ['my key is [OPENAI_KEY_1] and again [OPENAI_KEY_1] why 401?'], editor);
    assert.equal(await panel(page).count(), 0, editor);
    await page.close();
  }
});

test('pressing Enter again in the panel means Redact & send', async () => {
  const page = await open(context, 'https://grok.com/');
  await typeAndEnter(page, `card 4539 7877 8932 8790 please`);
  await panel(page).getByRole('dialog').waitFor();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
  assert.deepEqual(await sent(page), ['card [CARD_NUMBER_1] please']);
  await page.close();
});

test('Edit (or Esc) returns to the box with the key selected and sends nothing', async () => {
  for (const how of ['button', 'Escape']) {
    const page = await open(context, 'https://claude.ai/', 'contenteditable');
    await typeAndEnter(page, `use ${KEY} ok`);
    await panel(page).getByRole('dialog').waitFor();
    if (how === 'button') await panel(page).getByRole('button', { name: /^Edit/ }).click();
    else await page.keyboard.press('Escape');
    assert.equal(await panel(page).count(), 0, how);
    assert.deepEqual(await sent(page), [], how);
    assert.equal(await page.evaluate(() => window.getSelection().toString()), KEY, how);
    await page.close();
  }
});

test('Send anyway sends as written and this tab stops asking about that value; Ask again undoes it', async () => {
  const OTHER = providerSamples(rng(22)).find(([l]) => l === 'OPENAI_KEY')[1];
  const page = await open(context, 'https://chat.deepseek.com/');
  await typeAndEnter(page, `first ${KEY}`);
  await panel(page).getByRole('button', { name: 'Send anyway' }).click();
  await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
  assert.deepEqual(await sent(page), [`first ${KEY}`]);
  const toast = page.locator('prompt-tracer-toast');
  assert.equal(await toast.getByRole('status').textContent(), "Sent as written. This tab won't ask about it again.Ask again");

  await typeAndEnter(page, `again ${KEY}`);
  await page.waitForFunction(() => window.__sent.length === 2, null, { timeout: 3000 });
  assert.equal(await panel(page).count(), 0, 'the same value is not asked about again');

  await typeAndEnter(page, `other ${OTHER}`);
  await panel(page).getByRole('dialog').waitFor({ timeout: 2000 });
  await page.keyboard.press('Escape');

  const fresh = await open(context, 'https://chat.deepseek.com/');
  await typeAndEnter(fresh, `first ${KEY}`);
  await assert.doesNotReject(panel(fresh).getByRole('dialog').waitFor({ timeout: 2000 }), 'another tab still asks');
  await fresh.close();
  await page.close();
});

test('Ask again in the confirmation makes the tab check the value again', async () => {
  const page = await open(context, 'https://chat.deepseek.com/');
  await typeAndEnter(page, `first ${KEY}`);
  await panel(page).getByRole('button', { name: 'Send anyway' }).click();
  await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
  await page.locator('prompt-tracer-toast').getByRole('button', { name: 'Ask again' }).click();
  await typeAndEnter(page, `again ${KEY}`);
  await assert.doesNotReject(panel(page).getByRole('dialog').waitFor({ timeout: 2000 }));
  assert.equal((await sent(page)).length, 1);
  await page.close();
});

test('the send button is caught too, and Redact & send presses it again', async () => {
  const page = await open(context, 'https://www.perplexity.ai/', 'contenteditable');
  await page.locator('#composer').click();
  await page.keyboard.type(`ssn 536-90-4271 for the form`);
  await page.locator('#send').click();
  await panel(page).getByRole('dialog').waitFor({ timeout: 2000 });
  assert.deepEqual(await sent(page), []);
  await panel(page).getByRole('button', { name: /Redact all & send/ }).click();
  await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
  assert.deepEqual(await sent(page), ['ssn [SSN_1] for the form']);
  await page.close();
});

test('a page script cannot press the panel buttons for the user', async () => {
  const page = await open(context, 'https://chat.mistral.ai/');
  await typeAndEnter(page, `key ${KEY}`);
  await panel(page).getByRole('dialog').waitFor();
  await page.waitForTimeout(700); // past the arming delay
  await page.evaluate(() => {
    for (const b of document.querySelector('prompt-tracer-panel').shadowRoot.querySelectorAll('button')) b.click();
  });
  await page.waitForTimeout(300);
  assert.deepEqual(await sent(page), []);
  assert.equal(await panel(page).count(), 1);
  await page.close();
});

test('holding Enter stops the send but does not also redact and send', async () => {
  const page = await open(context, 'https://gemini.google.com/');
  await page.locator('#composer').click();
  await page.keyboard.type(`key ${KEY}`);
  await page.keyboard.down('Enter');
  await panel(page).getByRole('dialog').waitFor({ timeout: 2000 });
  await page.keyboard.down('Enter'); // key repeat while still held
  await page.waitForTimeout(200);
  assert.deepEqual(await sent(page), []);
  assert.equal(await panel(page).count(), 1);
  await page.keyboard.up('Enter');
  await page.close();
});

test('redaction in a multi-line rich-text message keeps the other lines intact', async () => {
  const page = await open(context, 'https://claude.ai/', 'contenteditable');
  await page.locator('#composer').click();
  await page.keyboard.type('first line');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type(`client = OpenAI(api_key="${KEY}")`);
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('card 4539 7877 8932 8790 and done');
  await page.keyboard.press('Enter');
  await panel(page).getByRole('button', { name: /Redact all & send/ }).click();
  await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
  assert.deepEqual(await sent(page), ['first line\nclient = OpenAI(api_key="[OPENAI_KEY_1]")\ncard [CARD_NUMBER_1] and done']);
  await page.close();
});

test('Send anyway works when the send button submits a form', async () => {
  const page = await open(context, 'https://copilot.microsoft.com/');
  await page.locator('#composer').click();
  await page.keyboard.type(`key ${KEY}`);
  await page.locator('#send').click();
  await panel(page).getByRole('button', { name: 'Send anyway' }).click();
  await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
  assert.deepEqual(await sent(page), [`key ${KEY}`]);
  assert.equal(await panel(page).count(), 0);
  await page.close();
});

test('buttons that only look like send buttons elsewhere on the page are left alone', async () => {
  const page = await open(context, 'https://chatgpt.com/');
  await page.evaluate(() => {
    const dlg = document.createElement('div');
    dlg.innerHTML = '<form id="fb"><input name="q"><button id="feedback" type="submit">Send feedback</button></form>';
    document.body.prepend(dlg);
    window.__feedback = 0;
    document.getElementById('fb').addEventListener('submit', (e) => { e.preventDefault(); window.__feedback++; });
  });
  await page.locator('#composer').click();
  await page.keyboard.type(`key ${KEY}`);
  await page.locator('#feedback').click();
  assert.equal(await page.evaluate(() => window.__feedback), 1);
  assert.equal(await panel(page).count(), 0);
  await page.close();
});

test('typing outside the message box does not close the panel', async () => {
  const page = await open(context, 'https://claude.ai/');
  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'search'; document.body.prepend(i); });
  await typeAndEnter(page, `key ${KEY}`);
  await panel(page).getByRole('dialog').waitFor();
  await page.locator('#search').click();
  await page.keyboard.type('lisbon');
  assert.equal(await panel(page).count(), 1);
  await page.close();
});

test('the panel closes when the message changes, even if the editor fires no input event', async () => {
  for (const editor of EDITORS) {
    const page = await open(context, 'https://chatgpt.com/', editor);
    await typeAndEnter(page, `my key is ${KEY}`);
    await panel(page).getByRole('dialog').waitFor();
    // Like ProseMirror's Select All + Delete: the text changes, no input event.
    await page.evaluate((kind) => {
      const box = document.getElementById('composer');
      if (kind === 'textarea') box.value = ''; else box.replaceChildren();
    }, editor);
    await assert.doesNotReject(panel(page).waitFor({ state: 'detached', timeout: 1500 }), editor);
    await page.close();
  }
});

const box = (page) => page.locator('#composer').evaluate((el) => (el.tagName === 'TEXTAREA' ? el.value : el.innerText));
const heading = (page) => panel(page).getByRole('heading').textContent();
const PASSWORD_LINE = 'DB_PASSWORD="Summer2024!x"';

test('Redact all & send also redacts a possible password the panel lists', async () => {
  for (const editor of EDITORS) {
    const page = await open(context, 'https://chatgpt.com/', editor);
    await typeAndEnter(page, `key ${KEY} and ${PASSWORD_LINE}`);
    await panel(page).getByRole('dialog').waitFor();
    assert.equal(await heading(page), 'Hold on: this has an OpenAI key and a possible password', editor);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
    assert.deepEqual(await sent(page), ['key [OPENAI_KEY_1] and DB_PASSWORD="[PASSWORD_1]"'], editor);
    await page.close();
  }
});

test('a row\'s Redact changes the message at once and the panel stays; Undo puts the value back', async () => {
  for (const editor of EDITORS) {
    const page = await open(context, 'https://claude.ai/', editor);
    await typeAndEnter(page, `key ${KEY} card 4539 7877 8932 8790`);
    await panel(page).getByRole('button', { name: 'Redact OpenAI key' }).click();
    await page.waitForFunction(() => /\[OPENAI_KEY_1\]/.test(document.getElementById('composer').value ?? document.getElementById('composer').innerText));
    assert.equal(await box(page), 'key [OPENAI_KEY_1] card 4539 7877 8932 8790', editor);
    await page.waitForTimeout(400); // past the panel's check for outside edits
    assert.equal(await heading(page), '1 of 2 redacted', editor);
    assert.deepEqual(await sent(page), [], editor);

    await panel(page).getByRole('button', { name: 'Undo OpenAI key' }).click();
    await page.waitForFunction((k) => (document.getElementById('composer').value ?? document.getElementById('composer').innerText).includes(k), KEY);
    assert.equal(await box(page), `key ${KEY} card 4539 7877 8932 8790`, editor);
    await page.waitForTimeout(400);
    assert.equal(await heading(page), 'Hold on: this has an OpenAI key and a card number', editor);
    await page.close();
  }
});

test('once every row is redacted the main button is Send, and it sends the message as it now is', async () => {
  const page = await open(context, 'https://grok.com/');
  await typeAndEnter(page, `key ${KEY} again ${KEY}`);
  await panel(page).getByRole('button', { name: 'Redact OpenAI key' }).click();
  await panel(page).getByRole('button', { name: /^Send/ }).waitFor();
  assert.equal(await heading(page), 'Redacted');
  assert.equal(await panel(page).getByRole('button', { name: 'Send anyway' }).count(), 0);
  await panel(page).getByRole('button', { name: /^Send/ }).click();
  await page.waitForFunction(() => window.__sent.length === 1, null, { timeout: 3000 });
  assert.deepEqual(await sent(page), ['key [OPENAI_KEY_1] again [OPENAI_KEY_1]']);
  await page.close();
});

test('a value that appears twice is one row naming both lines', async () => {
  const page = await open(context, 'https://claude.ai/', 'textarea');
  await page.locator('#composer').click();
  await page.keyboard.type(`a ${KEY}`);
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type(`b ${KEY}`);
  await page.keyboard.press('Enter');
  await panel(page).getByRole('dialog').waitFor();
  const rows = await panel(page).getByRole('listitem').allTextContents();
  assert.equal(rows.length, 1);
  assert.match(rows[0], /OpenAI key.*lines 1, 2/);
  await page.close();
});

test('the panel follows the chat site\'s theme, not the computer\'s', async () => {
  for (const [bg, scheme, want] of [['#212121', 'light', 'dark'], ['#ffffff', 'dark', 'light'], ['oklch(0.21 0.01 285)', 'light', 'dark']]) {
    const page = await open(context, 'https://chatgpt.com/');
    await page.emulateMedia({ colorScheme: scheme });
    await page.evaluate((c) => { document.body.style.background = c; }, bg);
    await typeAndEnter(page, `key ${KEY}`);
    await panel(page).getByRole('dialog').waitFor();
    assert.equal(await panel(page).getAttribute('data-theme'), want, `${bg} site on a ${scheme} computer`);
    await page.close();
  }
});
