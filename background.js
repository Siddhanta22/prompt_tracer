/**
 * Background service worker for Prompt Tracer.
 */

// One-time cleanup when updating from 1.x (the prompt optimizer). Those
// versions kept data that the 2.x leak check must not leave behind:
// promptHistory (up to 100 full prompts, possibly containing pasted keys or
// personal data), errorLogs (full chat URLs and user agents), the user's
// OpenAI API key (openai-api-key), and settings/flags for removed features
// (settings, auto-analysis, show-panel, save-history, llm-optimization,
// tutorialCompleted, firstInstall, openToTab).
//
// clear() rather than a key list, so nothing a 1.x build wrote can survive.
// Keyed on the previous major version, so later 2.x updates keep their data.
chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  if (reason !== 'update' || !previousVersion) return;
  const previousMajor = parseInt(previousVersion.split('.')[0], 10);
  if (previousMajor < 2) {
    chrome.storage.local.clear();
  }
});

// "Saved you" totals: four counts, one per kind of finding, added to only
// when a secret didn't go out (see content/saves.js). Nothing else is kept:
// no values, no sites, no times. Every tab reports here, and updates run
// one after another, so two tabs can't overwrite each other's count.
const KINDS = ['secret', 'card', 'iban', 'ssn'];
const ZERO = Object.fromEntries(KINDS.map((k) => [k, 0]));
let queue = Promise.resolve();

async function addSaves(counts) {
  const { saved } = await chrome.storage.local.get('saved');
  const next = { ...ZERO, ...saved };
  for (const k of KINDS) {
    const n = counts?.[k];
    if (Number.isInteger(n) && n > 0 && n <= 10000) next[k] += n;
  }
  await chrome.storage.local.set({ saved: next });
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  let task;
  if (message?.type === 'saved') task = () => addSaves(message.counts);
  else if (message?.type === 'resetSaved') task = () => chrome.storage.local.set({ saved: { ...ZERO } });
  else return false;
  const done = queue.then(task);
  queue = done.catch(() => {});
  done.then(() => reply({ ok: true }), () => reply({ ok: false }));
  return true;
});
