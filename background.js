/**
 * Background service worker for Prompt Tracer extension
 */

// Background script for Prompt Tracer extension

// Initialize storage with default settings
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({
    promptHistory: []
  });
});
