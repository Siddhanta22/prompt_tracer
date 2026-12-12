// The welcome page, opened once after a fresh install. A practice chat with
// the real leak check running on it: a short demo plays by itself (a cursor
// types a message with a fake key, the send is stopped, the key redacted),
// then it's the user's turn. Nothing is counted or stored (content/saves.js
// skips extension pages), and the practice chat sends nothing anywhere.
const PT = globalThis.PromptTracer;
const $ = (id) => document.getElementById(id);

const style = document.createElement('style');
style.textContent = `:root { ${PT.colors.vars('light')} } @media (prefers-color-scheme: dark) { :root { ${PT.colors.vars('dark')} } }`;
document.head.append(style);

const composer = $('composer');
const transcript = $('transcript');
const cursor = $('demo-cursor');

// --- The practice chat: sends to its own transcript, like a chat site. ---

function bubble(text, who) {
  const b = document.createElement('div');
  b.className = `bubble ${who}`;
  b.textContent = text;
  transcript.append(b);
}

function send() {
  const text = composer.innerText.trim();
  if (!text) return;
  bubble(text, 'you');
  composer.replaceChildren();
  const tag = /\[[A-Z_]+_\d+\]/.exec(text);
  setTimeout(() => bubble(tag
    ? `Got it. I see ${tag[0]} where your key was, never the key itself.`
    : 'This is a practice chat, so nothing was sent anywhere.', 'ai'), 500);
}

composer.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    send();
  }
});
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  send();
});

// --- Steps under the chat. ---

function step(n, text) {
  $('step').textContent = text;
  for (const li of document.querySelectorAll('.steps li')) li.toggleAttribute('data-on', Number(li.dataset.step) <= n);
}

// --- The demo. ---

// A key in OpenAI's short format, made fresh each time so it is nobody's.
function fakeKey() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const part = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => abc[b % abc.length]).join('');
  return `sk-${part()}T3Blbk${'FJ'}${part()}`;
}

let run = 0; // the demo playing now; changing it stops the one before
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function moveTo(el, id) {
  if (!el || id !== run) return;
  const r = el.getBoundingClientRect();
  cursor.hidden = false;
  cursor.style.transform = `translate(${r.left + Math.min(r.width / 2, 40)}px, ${r.top + r.height / 2}px)`;
  await sleep(750);
}

async function press(id) {
  if (id !== run) return;
  cursor.classList.add('press');
  await sleep(140);
  cursor.classList.remove('press');
}

async function type(text, id, perChar = 32) {
  for (const ch of text) {
    if (id !== run) return;
    if (ch === '\n') document.execCommand('insertLineBreak');
    else document.execCommand('insertText', false, ch);
    await sleep(perChar);
  }
}

async function waitFor(check, id, ms = 3000) {
  for (let t = 0; t < ms && id === run; t += 50) {
    if (check()) return true;
    await sleep(50);
  }
  return false;
}

async function play() {
  const id = ++run;
  const key = fakeKey();
  PT.panel.hide();
  composer.replaceChildren();
  cursor.style.transform = `translate(${window.innerWidth - 80}px, ${window.innerHeight - 60}px)`;
  cursor.hidden = false;
  await sleep(300);

  step(1, 'Watch: a key goes into a message.');
  await moveTo(composer, id);
  await press(id);
  if (id !== run) return;
  composer.focus();
  await type('Why does this return 401?\nclient = OpenAI(api_key="', id);
  if (id !== run) return;
  document.execCommand('insertText', false, key); // pasted, all at once
  await type('")', id);
  step(1, 'Underlined as you type: red means it will be stopped.');
  await sleep(1600);

  step(2, 'Stopped before it\'s sent.');
  await moveTo($('send'), id);
  await press(id);
  if (id !== run) return;
  $('send').click();
  if (!(await waitFor(() => PT.panel.demo.target('Redact OpenAI key'), id))) return;
  await sleep(1400);

  step(3, 'Redacted in one click: the key becomes a tag.');
  await moveTo(PT.panel.demo.target('Redact OpenAI key'), id);
  await press(id);
  if (id !== run) return;
  PT.panel.demo.press('Redact OpenAI key');
  await sleep(1500);

  await moveTo(PT.panel.demo.target('Send'), id);
  await press(id);
  if (id !== run) return;
  PT.panel.demo.press('Send');
  step(3, 'The AI gets the tag, never the key.');
  await sleep(2400);
  if (id !== run) return;
  finish();
}

function finish() {
  run++;
  cursor.hidden = true;
  step(0, 'Your turn: type or paste anything. It\'s checked here and nothing is stored.');
}

// Any real click or key stops the demo and hands over.
function takeOver(e) {
  if (!e.isTrusted || cursor.hidden || e.target === $('replay')) return;
  run++;
  cursor.hidden = true;
  PT.panel.hide();
  composer.replaceChildren();
  step(0, 'Your turn: type or paste anything. It\'s checked here and nothing is stored.');
}
document.addEventListener('pointerdown', takeOver, true);
document.addEventListener('keydown', takeOver, true);

$('replay').addEventListener('click', play);

if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  step(0, 'Your turn: type or paste anything. It\'s checked here and nothing is stored.');
} else {
  setTimeout(play, 600);
}
