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

  // Adds a tag for each new value, numbered after the tags already in the
  // map, so one map can number several texts (a message and its files).
  function extendTags(tags, findings) {
    for (const f of findings.slice().sort((a, b) => a.start - b.start)) {
      const key = keyOf(f);
      if (tags.has(key)) continue;
      let used = 0;
      for (const t of tags.values()) if (t.startsWith(`[${f.label}_`)) used++;
      tags.set(key, `[${f.label}_${used + 1}]`);
    }
    return tags;
  }

  // Tags for findings in order of appearance: key -> "[LABEL_N]".
  const assignTags = (findings) => extendTags(new Map(), findings);

  function redact(text, findings, tags = new Map()) {
    extendTags(tags, findings);
    let out = '';
    let at = 0;
    for (const f of findings.slice().sort((a, b) => a.start - b.start)) {
      out += text.slice(at, f.start) + tags.get(keyOf(f));
      at = f.end;
    }
    return out + text.slice(at);
  }

  PT.redact = redact;
  PT.redaction = { keyOf, assignTags, extendTags };
  if (typeof module === 'object' && module.exports) module.exports = { redact, keyOf, assignTags, extendTags };
})(globalThis);
