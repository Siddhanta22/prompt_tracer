// The popup: the "saved you" totals and the one setting. Totals are counts
// per kind only; the background keeps them (background.js).
const KINDS = ['secret', 'card', 'iban', 'ssn'];
const $ = (id) => document.getElementById(id);

$('version').textContent = 'v' + chrome.runtime.getManifest().version;

const shown = { total: 0 }; // what's on screen, to count up from
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Counts up to the new number, quickly; straight to it if motion is reduced.
function countTo(el, key, to) {
  const from = shown[key] || 0;
  shown[key] = to;
  if (calm || from === to) {
    el.textContent = String(to);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 450);
    el.textContent = String(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function render(saved = {}) {
  const counts = Object.fromEntries(KINDS.map((k) => [k, saved[k] || 0]));
  const total = KINDS.reduce((sum, k) => sum + counts[k], 0);
  $('hero').hidden = total === 0;
  $('empty').hidden = total > 0;
  $('reset').hidden = total === 0 || !$('confirm').hidden;
  countTo($('total'), 'total', total);
  $('total-word').textContent = total === 1 ? 'leak stopped' : 'leaks stopped';
  for (const k of KINDS) {
    const tile = document.querySelector(`[data-kind="${k}"]`);
    tile.classList.toggle('zero', counts[k] === 0);
    countTo(tile.querySelector('.count'), k, counts[k]);
  }
}

function renderSetting(value) {
  $('underline').setAttribute('aria-checked', String(value !== false));
}

chrome.storage.local.get(['saved', 'underlineUnsure']).then(({ saved, underlineUnsure }) => {
  render(saved);
  renderSetting(underlineUnsure);
});

// Totals can change while the popup is open (a save in another window).
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if ('saved' in changes) render(changes.saved.newValue);
  if ('underlineUnsure' in changes) renderSetting(changes.underlineUnsure.newValue);
});

// Reset asks once before setting every total to 0.
const askReset = (asking) => {
  $('confirm').hidden = !asking;
  $('reset').hidden = asking;
  (asking ? $('reset-no') : $('reset')).focus();
};
$('reset').addEventListener('click', () => askReset(true));
$('reset-no').addEventListener('click', () => askReset(false));
$('reset-yes').addEventListener('click', async () => {
  const reply = await chrome.runtime.sendMessage({ type: 'resetSaved' }).catch(() => null);
  $('confirm').hidden = true;
  // Not reset (storage failed): offer it again.
  if (!reply?.ok) $('reset').hidden = false;
  $('underline').focus(); // the confirm row that had focus is gone
});

$('underline').addEventListener('click', () => {
  const on = $('underline').getAttribute('aria-checked') !== 'true';
  renderSetting(on);
  chrome.storage.local.set({ underlineUnsure: on });
});
