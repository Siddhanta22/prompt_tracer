/**
 * Replaces findings with tags such as [OPENAI_KEY_1]. The same value always
 * gets the same tag (a card written with and without spaces is one value);
 * different values of one label are numbered in order of appearance.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});
  if (typeof require === 'function' && typeof module === 'object') require('./rules.js');

  // Identity of a finding's value: the same card with and without spaces is
  // one value.
  let byId = null;
  function keyOf(f) {
    byId ||= new Map(PT.rules.map((r) => [r.id, r]));
    const normalize = byId.get(f.ruleId)?.normalize;
    return `${f.label}\u0000${normalize ? normalize(f.value) : f.value}`;
  }

  // Tags for findings in order of appearance: key -> "[LABEL_N]".
  function assignTags(findings) {
    const tags = new Map();
    const perLabel = new Map();
    for (const f of findings.slice().sort((a, b) => a.start - b.start)) {
      const key = keyOf(f);
      if (tags.has(key)) continue;
      const n = (perLabel.get(f.label) || 0) + 1;
      perLabel.set(f.label, n);
      tags.set(key, `[${f.label}_${n}]`);
    }
    return tags;
  }

  function redact(text, findings) {
    const tags = assignTags(findings);
    let out = '';
    let at = 0;
    for (const f of findings.slice().sort((a, b) => a.start - b.start)) {
      out += text.slice(at, f.start) + tags.get(keyOf(f));
      at = f.end;
    }
    return out + text.slice(at);
  }

  PT.redact = redact;
  PT.redaction = { keyOf, assignTags };
  if (typeof module === 'object' && module.exports) module.exports = { redact, keyOf, assignTags };
})(globalThis);
