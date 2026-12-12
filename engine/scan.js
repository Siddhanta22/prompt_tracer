/**
 * Leak check engine: finds secrets and personal data in text.
 *
 * Pipeline per rule: keyword prefilter -> regex -> randomness and placeholder
 * filter -> rule check (checksums, context) -> known test values -> sure or
 * unsure. Overlapping findings are then reduced to the strongest one.
 *
 * Runs in content scripts (classic scripts sharing the PromptTracer namespace)
 * and in Node tests (CommonJS). No DOM, no network, nothing stored.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});
  if (typeof require === 'function' && typeof module === 'object') {
    require('./validators.js');
    require('./rules.js');
    require('./known-test-values.js');
  }
  const V = PT.validators;

  /**
   * @returns {{ruleId, label, kind, tier: 'sure'|'unsure', start, end, value}[]}
   *   sorted by start. `value` stays in memory only; never store or send it.
   */
  function scan(text) {
    const lower = text.toLowerCase();
    const findings = [];
    for (const rule of PT.rules) {
      if (rule.keywords && !rule.keywords.some((k) => lower.includes(k))) continue;
      for (const m of text.matchAll(rule.regex)) {
        // The reported value is the named group "value", else the first group that matched.
        const g = m.groups?.value !== undefined ? m.indices.groups.value : m.indices.find((span, i) => i > 0 && span);
        let value = text.slice(g[0], g[1]);
        let start = g[0];
        if (rule.kind === 'secret' && (V.entropy(value) <= (rule.minEntropy ?? 3.0) || (!rule.noPlaceholderFilter && V.looksLikePlaceholder(value)))) continue;
        let verdict = rule.check ? rule.check(value, text, start, m) : 'sure';
        if (!verdict) continue;
        if (typeof verdict === 'string') verdict = { tier: verdict };
        // A check may narrow the value to part of the match (offset, length).
        if (verdict.length !== undefined) {
          start += verdict.offset;
          value = value.slice(verdict.offset, verdict.offset + verdict.length);
        }
        if (PT.knownTestValues.has(rule.normalize ? rule.normalize(value) : value)) continue;
        findings.push({
          generic: !!rule.generic,
          ruleId: rule.id,
          label: verdict.label || rule.label,
          kind: rule.kind,
          tier: verdict.tier,
          start,
          end: start + value.length,
          value,
        });
      }
    }
    return resolveOverlaps(findings);
  }

  // When findings overlap, keep the strongest: sure over unsure, a specific
  // rule over a generic one, then the longer match.
  function resolveOverlaps(findings) {
    const rank = (f) => [f.tier === 'sure' ? 1 : 0, f.generic ? 0 : 1, f.end - f.start];
    const ranked = findings.slice().sort((a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      return rb[0] - ra[0] || rb[1] - ra[1] || rb[2] - ra[2] || a.start - b.start;
    });
    // Kept findings never overlap, so sorted by start they are also sorted by
    // end; a binary search finds the only neighbours that could collide.
    const kept = [];
    for (const f of ranked) {
      let lo = 0;
      let hi = kept.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (kept[mid].start < f.start) lo = mid + 1;
        else hi = mid;
      }
      const prev = kept[lo - 1];
      const next = kept[lo];
      if ((!prev || prev.end <= f.start) && (!next || f.end <= next.start)) kept.splice(lo, 0, f);
    }
    return kept.map(({ generic, ...f }) => f);
  }

  PT.scan = scan;
  if (typeof module === 'object' && module.exports) module.exports = { scan };
})(globalThis);
