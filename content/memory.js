/**
 * Values the user chose to send or attach anyway, so this tab doesn't ask
 * about them again. In memory only, for the life of the page: never stored,
 * never sent, gone when the tab closes or reloads. Kept by value key
 * (PT.redaction.keyOf), the same identity redaction uses.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  const allowed = new Set();
  const listeners = [];
  const changed = () => listeners.forEach((fn) => fn());

  PT.memory = {
    // Findings minus the values remembered for this tab.
    filter: (findings) => findings.filter((f) => !allowed.has(PT.redaction.keyOf(f))),
    remember(keys) {
      for (const k of keys) allowed.add(k);
      changed();
    },
    forget(keys) {
      for (const k of keys) allowed.delete(k);
      changed();
    },
    onChange: (fn) => listeners.push(fn),
  };
})(globalThis);
