/**
 * Replaces findings with tags such as [OPENAI_KEY_1]. The same value always
 * gets the same tag (a card written with and without spaces is one value);
 * different values of one label are numbered in order of appearance.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});
  if (typeof require === 'function' && typeof module === 'object') require('./rules.js');

  function redact(text, findings) {
    const byId = new Map(PT.rules.map((r) => [r.id, r]));
    const tags = new Map();
    const perLabel = new Map();
    const tagFor = (f) => {
      const normalize = byId.get(f.ruleId)?.normalize;
      const key = `${f.label}\u0000${normalize ? normalize(f.value) : f.value}`;
      if (!tags.has(key)) {
        const n = (perLabel.get(f.label) || 0) + 1;
        perLabel.set(f.label, n);
        tags.set(key, `[${f.label}_${n}]`);
      }
      return tags.get(key);
    };

    let out = '';
    let at = 0;
    for (const f of findings.slice().sort((a, b) => a.start - b.start)) {
      out += text.slice(at, f.start) + tagFor(f);
      at = f.end;
    }
    return out + text.slice(at);
  }

  PT.redact = redact;
  if (typeof module === 'object' && module.exports) module.exports = { redact };
})(globalThis);
