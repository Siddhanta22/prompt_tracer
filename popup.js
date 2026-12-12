// The popup: whether this tab is checked, the "saved you" totals and the one
// setting. Totals are counts per kind only; the background keeps them
// (background.js).
const $ = (id) => document.getElementById(id);
const PT = globalThis.PromptTracer;

// Colours from the shared file, following the computer's theme (the popup
// is part of Chrome, not of the site).
const style = document.createElement('style');
style.textContent = `:root { ${PT.colors.vars('light')} } @media (prefers-color-scheme: dark) { :root { ${PT.colors.vars('dark')} } }`;
document.head.append(style);

const KINDS = [['secret', 'secret', 'secrets'], ['card', 'card number', 'card numbers'], ['iban', 'bank account', 'bank accounts'],
  ['ssn', 'Social Security number', 'Social Security numbers']];

function render(saved = {}) {
  const parts = KINDS.map(([k, one, many]) => [saved[k] || 0, one, many]).filter(([n]) => n > 0);
  const total = parts.reduce((sum, [n]) => sum + n, 0);
  if (!total) {
    $('total').textContent = 'All clear so far';
    $('by-kind').textContent = 'Each leak it stops is counted here: just the number, never what it was.';
    return;
  }
  $('total').textContent = `${total} ${total === 1 ? 'leak' : 'leaks'} stopped`;
  $('by-kind').textContent = parts.map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(' · ');
}

function renderSetting(value) {
  $('underline').setAttribute('aria-checked', String(value !== false));
}

// The tab behind the popup is checked if the leak check there answers.
async function renderStatus() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const reply = tab ? await chrome.tabs.sendMessage(tab.id, { type: 'status' }).catch(() => null) : null;
  if (!reply?.site) return;
  $('status').classList.add('on');
  $('status-title').textContent = `On for ${reply.site}`;
  $('status-text').textContent = 'Checks your messages and the text files you attach. Not images or PDFs yet.';
}

chrome.storage.local.get(['saved', 'underlineUnsure']).then(({ saved, underlineUnsure }) => {
  render(saved);
  renderSetting(underlineUnsure);
});
renderStatus();

// Totals can change while the popup is open (a save in another window).
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if ('saved' in changes) render(changes.saved.newValue);
  if ('underlineUnsure' in changes) renderSetting(changes.underlineUnsure.newValue);
});

$('underline').addEventListener('click', () => {
  const on = $('underline').getAttribute('aria-checked') !== 'true';
  renderSetting(on);
  chrome.storage.local.set({ underlineUnsure: on });
});
