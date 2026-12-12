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
//
// A fresh install opens the welcome page once, to show the check working.
// Updates never open it.
chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  if (reason === 'install') {
    chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
    return;
  }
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

// The toolbar icon says whether this tab is checked: grey by default, the
// active shield for a tab where the leak check has attached (it reports in
// when a chat page loads). Chrome drops these per-tab settings when the tab
// goes to another page.
const ACTIVE_ICON = Object.fromEntries([16, 32, 48, 128].map((n) => [String(n), `icons/active-${n}.png`]));

function markChecked(tabId) {
  chrome.action.setIcon({ tabId, path: ACTIVE_ICON }).catch(() => {});
  chrome.action.setTitle({ tabId, title: 'Prompt Tracer: checking this chat' }).catch(() => {});
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (message?.type === 'attached') {
    if (Number.isInteger(sender.tab?.id)) markChecked(sender.tab.id);
    return false;
  }
  if (message?.type !== 'saved') return false;
  const task = () => addSaves(message.counts);
  const done = queue.then(task);
  queue = done.catch(() => {});
  done.then(() => reply({ ok: true }), () => reply({ ok: false }));
  return true;
});
