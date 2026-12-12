/**
 * Words for findings shown in the stop panel: a readable name and a preview
 * that hides most of the value. Display only; nothing here is stored.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});
  if (typeof require === 'function' && typeof module === 'object') require('../engine/redact.js');

  const NAMES = {
    ANTHROPIC_KEY: 'Anthropic key', OPENAI_KEY: 'OpenAI key', OPENROUTER_KEY: 'OpenRouter key',
    XAI_KEY: 'xAI key', GROQ_KEY: 'Groq key', PERPLEXITY_KEY: 'Perplexity key',
    HUGGINGFACE_TOKEN: 'Hugging Face token', REPLICATE_TOKEN: 'Replicate token',
    DEEPSEEK_KEY: 'DeepSeek key', MISTRAL_KEY: 'Mistral key', GITHUB_TOKEN: 'GitHub token',
    GITLAB_TOKEN: 'GitLab token', NPM_TOKEN: 'npm token', PYPI_TOKEN: 'PyPI token',
    ATLASSIAN_TOKEN: 'Atlassian token', LINEAR_KEY: 'Linear key', NOTION_TOKEN: 'Notion token',
    POSTMAN_KEY: 'Postman key', FIGMA_TOKEN: 'Figma token', SENTRY_TOKEN: 'Sentry token',
    AWS_ACCESS_KEY: 'AWS access key', GOOGLE_API_KEY: 'Google API key',
    DIGITALOCEAN_TOKEN: 'DigitalOcean token', DOPPLER_TOKEN: 'Doppler token',
    DATABRICKS_TOKEN: 'Databricks token', SUPABASE_KEY: 'Supabase key', VAULT_TOKEN: 'Vault token',
    HEROKU_KEY: 'Heroku key', VERCEL_TOKEN: 'Vercel token', STRIPE_KEY: 'Stripe live key',
    SENDGRID_KEY: 'SendGrid key', SHOPIFY_TOKEN: 'Shopify token', SLACK_TOKEN: 'Slack token',
    SLACK_WEBHOOK: 'Slack webhook', PRIVATE_KEY: 'Private key', JWT: 'Login token (JWT)',
    PASSWORD: 'Password', API_KEY: 'API key', CARD_NUMBER: 'Card number', IBAN: 'Bank account (IBAN)',
    SSN: 'Social Security number',
  };

  function name(label) {
    return NAMES[label] || label.toLowerCase().replace(/_/g, ' ');
  }

  // Enough to recognise which value it is, not enough to use it.
  function preview(finding) {
    const v = finding.value;
    switch (finding.kind) {
      case 'card':
        return `•••• ${v.replace(/\D/g, '').slice(-4)}`;
      case 'ssn':
        return `•••-••-${v.replace(/\D/g, '').slice(-4)}`;
      case 'iban':
        return `${v.slice(0, 2)}•• •••• ${v.replace(/ /g, '').slice(-4)}`;
      default:
        if (finding.label === 'PRIVATE_KEY') return '-----BEGIN … PRIVATE KEY-----';
        if (finding.label === 'PASSWORD') return `${v.slice(0, 1)}${'•'.repeat(Math.min(8, Math.max(3, v.length - 1)))}`;
        return v.length > 16 ? `${v.slice(0, Math.min(8, Math.floor(v.length / 4)))}…${v.slice(-4)}` : '••••••••';
    }
  }

  function lineOf(text, offset) {
    let line = 1;
    for (let i = 0; i < offset; i++) if (text.charCodeAt(i) === 10) line++;
    return line;
  }

  // "line 3", "lines 3, 7", "lines 1, 2, 3 and 3 more".
  function lineList(lines) {
    const sorted = [...new Set(lines)].sort((a, b) => a - b);
    if (sorted.length === 1) return `line ${sorted[0]}`;
    const shown = sorted.slice(0, 3).join(', ');
    return sorted.length > 3 ? `lines ${shown} and ${sorted.length - 3} more` : `lines ${shown}`;
  }

  // Where a value is: its lines, per file for attachments.
  function whereOf(places) {
    const byFile = new Map();
    for (const p of places) {
      if (!byFile.has(p.file)) byFile.set(p.file, []);
      byFile.get(p.file).push(p.line);
    }
    return [...byFile].map(([file, lines]) => (file === undefined ? lineList(lines) : `${file}, ${lineList(lines)}`)).join('; ');
  }

  const keyOf = (f) => root.PromptTracer.redaction.keyOf(f);

  /**
   * The rows a panel lists, one per value: [{ id, keys, tier, label, kind,
   * name, preview, tag, where, count }]. items: [{ finding, line, file? }],
   * every place a value appears; tags: Map(value key -> tag). Possible
   * (unsure) values come first, since they are the ones to decide on. Past
   * `limit` rows, values sharing a label are grouped into one row.
   */
  function rows(items, tags, { limit = 12 } = {}) {
    const byKey = new Map();
    for (const { finding: f, line, file } of items) {
      const key = keyOf(f);
      if (!byKey.has(key)) {
        byKey.set(key, {
          id: key, keys: [key], tier: f.tier, label: f.label, kind: f.kind,
          name: name(f.label) + (f.tier === 'unsure' ? '?' : ''),
          preview: preview(f), tag: tags.get(key), places: [], count: 1,
        });
      }
      byKey.get(key).places.push({ line, file });
    }
    const order = (r) => (r.tier === 'unsure' ? 0 : 1);
    let list = [...byKey.values()].sort((a, b) => order(a) - order(b)); // stable: first appearance within a tier
    if (list.length > limit) list = group(list);
    return list.map(({ places, ...r }) => ({ ...r, where: r.where || whereOf(places) }));
  }

  function group(list) {
    const out = [];
    const groups = new Map(); // tier + label -> rows
    for (const r of list) {
      const k = `${r.tier}\u0000${r.label}`;
      if (!groups.has(k)) {
        groups.set(k, []);
        out.push(k);
      }
      groups.get(k).push(r);
    }
    return out.map((k) => {
      const members = groups.get(k);
      if (members.length === 1) return members[0];
      const [first] = members;
      const lines = members.flatMap((r) => r.places.map((p) => p.line));
      const files = new Set(members.flatMap((r) => r.places.map((p) => p.file)).filter(Boolean));
      const span = `lines ${Math.min(...lines)}–${Math.max(...lines)}`;
      return {
        id: `group\u0000${k}`, keys: members.flatMap((r) => r.keys), tier: first.tier, label: first.label, kind: first.kind,
        name: `${name(first.label)}${first.tier === 'unsure' ? '?' : ''} × ${members.length}`,
        preview: `${members.length} different values`,
        tag: `${members[0].tag} to ${members[members.length - 1].tag}`,
        where: files.size > 1 ? `${files.size} files` : files.size ? `${[...files][0]}, ${span}` : span,
        places: [], count: members.length,
      };
    });
  }

  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  // A kind of value in a sentence: "an OpenAI key", "2 card numbers",
  // "a possible password". Generic names start lower case; brands keep theirs.
  const GENERIC = /^(Card|Password|Private|Login|Bank|API)\b/;
  const AN = /^([aeiou]|npm |xAI |AWS |API |SSN)/i;
  function kindPhrase(label, tier, n) {
    let base = name(label);
    if (GENERIC.test(base) && !base.startsWith('API')) base = base[0].toLowerCase() + base.slice(1);
    if (tier === 'unsure') base = `possible ${base}`;
    if (n !== 1) return `${n} ${base.replace(/^(.*?)( \(.*\))?$/, (m, word, paren = '') => `${word}s${paren}`)}`;
    return `${AN.test(base) ? 'an' : 'a'} ${base}`;
  }

  // "an OpenAI key and a card number" for one or two kinds of value; past
  // that, "3 secrets" or "2 secrets and 1 possible password", since the list
  // under the title names each one.
  function amounts(rowList) {
    const kinds = new Map(); // tier + label -> { label, tier, n }, sure kinds first
    for (const r of [...rowList].sort((a, b) => (a.tier === 'sure' ? 0 : 1) - (b.tier === 'sure' ? 0 : 1))) {
      const k = `${r.tier}\u0000${r.label}`;
      if (!kinds.has(k)) kinds.set(k, { label: r.label, tier: r.tier, n: 0 });
      kinds.get(k).n += r.count;
    }
    if (kinds.size <= 2) return [...kinds.values()].map((k) => kindPhrase(k.label, k.tier, k.n)).join(' and ');
    const count = (tier) => rowList.filter((r) => r.tier === tier).reduce((n, r) => n + r.count, 0);
    const sure = count('sure');
    const unsure = count('unsure');
    const onlyPasswords = rowList.filter((r) => r.tier === 'unsure').every((r) => r.label === 'PASSWORD');
    const parts = [];
    if (sure) parts.push(plural(sure, 'secret'));
    if (unsure) parts.push(plural(unsure, onlyPasswords ? 'possible password' : 'possible secret'));
    return parts.join(' and ');
  }

  // The stop panel's title and main button, given the ids of rows redacted.
  function sendSummary(rowList, done) {
    const total = rowList.reduce((n, r) => n + r.count, 0);
    const redacted = rowList.filter((r) => done.has(r.id)).reduce((n, r) => n + r.count, 0);
    const left = total - redacted;
    let title;
    if (!redacted) title = `Hold on: this has ${amounts(rowList)}`;
    else if (left) title = `${redacted} of ${total} redacted`;
    else title = total === 1 ? 'Redacted' : `All ${total} redacted`;
    return { title, primary: left ? 'Redact all & send' : 'Send', anyway: left > 0 };
  }

  function attachTitle(rowList, fileNames) {
    const what = amounts(rowList);
    return fileNames.length === 1
      ? `Hold on: ${fileNames[0]} has ${what}`
      : `Hold on: ${fileNames.length} files have ${what}`;
  }

  const describe = { name, preview, lineOf, rows, kindPhrase, sendSummary, attachTitle };
  PT.describe = describe;
  if (typeof module === 'object' && module.exports) module.exports = describe;
})(globalThis);
