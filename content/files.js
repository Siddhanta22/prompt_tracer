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

  const SKIPPED = (file) => ({ file, status: 'skipped', findings: [] });

  // Text and how to write it back. A redacted copy must keep every byte
  // that isn't redacted, so the encoding is kept: UTF-16 by its byte order
  // mark, UTF-8 if it decodes cleanly, otherwise one byte per character
  // (Latin-1 and similar), redacted in place in the original bytes.
  function decode(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return { encoding: 'utf-16le', text: new TextDecoder('utf-16le', { ignoreBOM: true }).decode(bytes) };
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return { encoding: 'utf-16be', text: new TextDecoder('utf-16be', { ignoreBOM: true }).decode(bytes) };
    // Like git: a NUL byte near the start means binary.
    if (bytes.subarray(0, 8000).includes(0)) return null;
    try {
      return { encoding: 'utf-8', text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) };
    } catch {
      return { encoding: 'bytes', text: new TextDecoder('windows-1252').decode(bytes) };
    }
  }

  /**
   * @returns {Promise<{file, status: 'skipped'|'clean'|'found', text?, findings}>}
   *   findings: the sure ones only; unsure findings never hold a file.
   */
  async function check(file) {
    if (!isCheckable(file)) return SKIPPED(file);
    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      return SKIPPED(file); // unreadable: the site can't read it either
    }
    const decoded = decode(bytes);
    if (!decoded) return SKIPPED(file);
    const findings = PT.scan(decoded.text).filter((f) => f.tier === 'sure');
    return { file, status: findings.length ? 'found' : 'clean', findings, bytes, ...decoded };
  }

  // Line number of each finding, in one pass over the text.
  function lineNumbers(text, findings) {
    const order = findings.map((f, i) => i).sort((a, b) => findings[a].start - findings[b].start);
    const lines = new Array(findings.length);
    let line = 1;
    let at = 0;
    for (const i of order) {
      for (; at < findings[i].start; at++) if (text.charCodeAt(at) === 10) line++;
      lines[i] = line;
    }
    return lines;
  }

  function utf16(text, bigEndian) {
    const out = new Uint8Array(text.length * 2);
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      out[2 * i + (bigEndian ? 1 : 0)] = c & 0xff;
      out[2 * i + (bigEndian ? 0 : 1)] = c >> 8;
    }
    return out;
  }

  // tags: shared across the files of one attach, so a key in two files gets
  // one tag.
  function redactedCopy(result, tags) {
    const { file, text, findings, encoding, bytes } = result;
    let parts;
    if (encoding === 'bytes') {
      // One byte per character: offsets in the text are offsets in the bytes.
      PT.redaction.extendTags(tags, findings);
      parts = [];
      let at = 0;
      for (const f of findings.slice().sort((a, b) => a.start - b.start)) {
        parts.push(bytes.subarray(at, f.start), tags.get(PT.redaction.keyOf(f)));
        at = f.end;
      }
      parts.push(bytes.subarray(at));
    } else {
      const redacted = PT.redact(text, findings, tags);
      parts = [encoding === 'utf-8' ? redacted : utf16(redacted, encoding === 'utf-16be')];
    }
    return new File(parts, file.name, { type: file.type, lastModified: file.lastModified });
  }

  const files = { isCheckable, check, redactedCopy, lineNumbers, MAX_BYTES };
  PT.files = files;
  if (typeof module === 'object' && module.exports) module.exports = files;
})(globalThis);
