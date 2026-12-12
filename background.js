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
