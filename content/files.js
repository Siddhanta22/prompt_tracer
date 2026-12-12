/**
 * Checks attached files: which ones are text worth reading, what sure
 * findings they hold, and a redacted copy to attach in their place. Files are
 * read in memory only; nothing is stored or sent.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});
  if (typeof require === 'function' && typeof module === 'object') {
    require('../engine/scan.js');
    require('../engine/redact.js');
  }

  const MAX_BYTES = 5 * 1024 * 1024;

  // Text, config, data, logs, code, and files that commonly hold keys.
  const EXTENSIONS = new Set(`
    txt text md markdown rst log out csv tsv json jsonl ndjson ipynb yaml yml toml ini cfg conf config properties
    env xml plist html htm css scss less sql graphql gql diff patch
    js mjs cjs jsx ts tsx vue svelte py rb go java kt kts scala swift m mm c h cc cpp hpp cs fs php rs
    sh bash zsh fish ps1 bat cmd pl r lua dart ex exs erl clj hs tf tfvars hcl gradle groovy nix
    pem key crt cer pub p8 npmrc pypirc netrc pgpass htpasswd git-credentials dockercfg
  `.trim().split(/\s+/));
  const NAMES = new Set(['dockerfile', 'makefile', 'procfile', 'gemfile', 'credentials', 'config',
    'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519']);
  const TYPES = /^(?:text\/|application\/(?:json|xml|x-yaml|yaml|toml|sql|javascript|x-sh|x-httpd-php)\b)/;

  function isCheckable(file) {
    if (file.size > MAX_BYTES) return false;
    const name = file.name.toLowerCase();
    if (name.startsWith('.env') || NAMES.has(name)) return true;
    const dot = name.lastIndexOf('.');
    if (dot >= 0 && EXTENSIONS.has(name.slice(dot + 1))) return true;
    return TYPES.test(file.type);
  }

  /**
   * @returns {Promise<{file, status: 'skipped'|'clean'|'found', text?, findings}>}
   *   findings: the sure ones only; unsure findings never hold a file.
   */
  async function check(file) {
    if (!isCheckable(file)) return { file, status: 'skipped', findings: [] };
    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      return { file, status: 'skipped', findings: [] }; // unreadable: the site can't read it either
    }
    // Like git: a NUL byte near the start means binary.
    if (bytes.subarray(0, 8000).includes(0)) return { file, status: 'skipped', findings: [] };
    const text = new TextDecoder().decode(bytes);
    const findings = PT.scan(text).filter((f) => f.tier === 'sure');
    return { file, status: findings.length ? 'found' : 'clean', text, findings };
  }

  // tags: shared across the files of one attach, so a key in two files gets
  // one tag.
  function redactedCopy(result, tags) {
    const { file, text, findings } = result;
    return new File([PT.redact(text, findings, tags)], file.name, { type: file.type, lastModified: file.lastModified });
  }

  const files = { isCheckable, check, redactedCopy, MAX_BYTES };
  PT.files = files;
  if (typeof module === 'object' && module.exports) module.exports = files;
})(globalThis);
