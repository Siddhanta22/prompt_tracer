/**
 * Counts a "save": a value that was stopped and did not go out. Only a
 * count per kind is reported to the background, which keeps the totals;
 * the values themselves never leave this tab.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  // Findings -> Map(value key -> kind), one entry per distinct value.
  const keysOf = (findings) => new Map(findings.map((f) => [PT.redaction.keyOf(f), f.kind]));

  // saved: Map(value key -> kind).
  // On the welcome page (the extension's own page) the check runs for real
  // but nothing is counted.
  const demo = typeof location === 'object' && location.protocol === 'chrome-extension:';

  function record(saved) {
    if (!saved.size || demo) return;
    const counts = {};
    for (const kind of saved.values()) counts[kind] = (counts[kind] || 0) + 1;
    try {
      chrome.runtime.sendMessage({ type: 'saved', counts }).catch(() => {});
    } catch {
      // The extension was reloaded or removed while this page was open.
    }
  }

  PT.saves = { keysOf, record };
})(globalThis);
