/**
 * Detection rules. Provider patterns are adapted from Betterleaks v1.10.1
 * (config/betterleaks.toml) and cross-checked against gitleaks v8.30.1; see
 * NOTICE. Changes from upstream:
 * - Only formats with a distinctive prefix are "sure" here. Rules that depend on
 *   a nearby word (like "twilio") are left out, because chat text is prose.
 * - Boundaries are simplified to "not part of a longer token".
 * - Upstream's live verification (calling the provider's API) is dropped: the
 *   extension never makes network requests.
 *
 * A rule: { id, label, kind, keywords, regex (global, one capture group = the
 * value; flags must include d and g), generic? (loses overlaps), minEntropy?, check?(value, text, start) -> tier | {tier, label} | null }
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});
  if (typeof require === 'function' && typeof module === 'object') require('./validators.js');
  const V = PT.validators;

  // Not preceded / followed by more token characters. A literal \n, \r or \t
  // escape (as in pasted JSON or logs) also counts as a boundary.
  const B = '(?:(?<=\\\\[nrt])|(?<![\\w-]))';
  const E = '(?![\\w-])';

  function token(id, label, keywords, body, extra = {}) {
    return { id, label, kind: 'secret', keywords, regex: new RegExp(`${B}(${body})${E}`, 'dg'), ...extra };
  }

  // Sure only when a word naming the provider appears just before the value.
  function namedNearby(pattern, label) {
    return (value, text, start) => {
      const before = text.slice(Math.max(0, start - 60), start);
      return pattern.test(before) ? { tier: 'sure', label } : { tier: 'unsure', label: 'API_KEY' };
    };
  }

  const rules = [
    // Key material. Real OpenSSH keys contain long runs like "AAAAAAAAAB", so
    // the placeholder filter is skipped; an elided body is too short to match.
    {
      id: 'private-key',
      label: 'PRIVATE_KEY',
      kind: 'secret',
      keywords: ['-----begin'],
      regex: /(-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----[\s\S]{64,}?-----END[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----)/dgi,
      noPlaceholderFilter: true,
    },
    token('jwt', 'JWT', ['eyj'], 'ey[a-zA-Z0-9_-]{17,}\\.ey[a-zA-Z0-9_-]{17,}\\.[a-zA-Z0-9_-]{10,}={0,2}', {
      check: (v) => (V.jwtValid(v) ? 'sure' : null),
    }),

    // Password in a URL such as postgres://user:password@host. Only the
    // password is reported, so redaction keeps the rest readable. The password
    // runs to the last @ before the host, so an unencoded @ in it is covered;
    // an unencoded / is invalid in a URL (RFC 3986) and is not handled.
    {
      id: 'credential-uri',
      label: 'PASSWORD',
      kind: 'secret',
      keywords: ['://'],
      regex: /\b(?:https?|postgres(?:ql)?|mysql|mariadb|mssql|sqlserver|mongodb(?:\+srv)?|rediss?|amqps?|ldaps?|smtps?|s?ftps?|ssh):\/\/[^:/@\s'"`]{0,128}:(?<value>[^/\s'"`]{1,256})@(?<host>\[[0-9a-f:.%]+\]|[a-z0-9][a-z0-9._-]{0,252})/dgi,
      minEntropy: -1,
      noPlaceholderFilter: true,
      check: (value, text, start, m) => {
        if (V.looksLikePlaceholderPassword(value)) return null;
        return V.isLocalHost(m.groups.host) ? 'unsure' : 'sure';
      },
    },

    // Generic assignments, adapted from Betterleaks' generic-password and
    // generic-api-key. Never sure: they only underline. Quoted or unquoted
    // values; the first group that matched is the value.
    {
      id: 'generic-password',
      generic: true,
      label: 'PASSWORD',
      kind: 'secret',
      keywords: ['passw', 'pwd', 'psw'],
      regex: /(?<![A-Za-z])(?:passw(?:or)?d|pwd|psw)\w{0,10}["'`]?[ \t]{0,3}(?:=|:=|:|=>)[ \t]{0,5}(?:"([^"\r\n]{5,250})"|'([^'\r\n]{5,250})'|`([^`\r\n]{5,250})`|([^\s'"`,;:=][^\s'"`,;]{4,249}))/dgi,
      minEntropy: -1,
      noPlaceholderFilter: true,
      check: (value, text, start, m) => {
        if (V.looksLikePlaceholderPassword(value) || V.looksLikeCode(value)) return null;
        // An unquoted value made only of letters is usually prose ("password: whatever").
        if (m[4] !== undefined && /^[A-Za-z]+$/.test(value)) return null;
        // A file path (pwd output, password_file: ~/.secrets/db.txt) is not a password.
        if (/^(?:~|\.{1,2})?\//.test(value)) return null;
        return 'unsure';
      },
    },
    {
      id: 'generic-api-key',
      generic: true,
      label: 'API_KEY',
      kind: 'secret',
      keywords: ['access', 'auth', 'api', 'credential', 'creds', 'key', 'secret', 'token'],
      regex: /(?:access|auth|api|credential|creds|key|secret|token)[\w.-]{0,20}["'`]?[ \t]{0,3}(?:=|:=|:|=>)[ \t]{0,5}["'`]?([\w.=+/-]{10,150})/dgi,
      minEntropy: 3.5,
      check: (value) => {
        if (V.looksLikeCode(value) || !/\d/.test(value) || !/[A-Za-z]/.test(value)) return null;
        return 'unsure';
      },
    },

    // AI providers
    token('anthropic-api-key', 'ANTHROPIC_KEY', ['sk-ant-api03'], 'sk-ant-api03-[a-zA-Z0-9_-]{93}AA'),
    token('anthropic-admin-api-key', 'ANTHROPIC_KEY', ['sk-ant-admin01'], 'sk-ant-admin01-[a-zA-Z0-9_-]{93}AA'),
    token('openai-api-key', 'OPENAI_KEY', ['t3blbkfj'],
      'sk-(?:proj|svcacct|admin)-(?:[A-Za-z0-9_-]{74}|[A-Za-z0-9_-]{58}|[A-Za-z0-9_-]{20})T3BlbkFJ(?:[A-Za-z0-9_-]{74}|[A-Za-z0-9_-]{58}|[A-Za-z0-9_-]{20})|sk-[a-zA-Z0-9]{20}T3BlbkFJ[a-zA-Z0-9]{20}'),
    token('openrouter-api-key', 'OPENROUTER_KEY', ['sk-or-v1-'], 'sk-or-v1-[0-9a-f]{64}', { minEntropy: 3.5 }),
    token('xai-api-key', 'XAI_KEY', ['xai-'], 'xai-[A-Za-z0-9_-]{70,120}', { minEntropy: 3.5 }),
    token('groq-api-key', 'GROQ_KEY', ['gsk_'], 'gsk_[A-Za-z0-9]{52}', { minEntropy: 3.5 }),
    token('perplexity-api-key', 'PERPLEXITY_KEY', ['pplx-'], 'pplx-[a-zA-Z0-9]{48}', { minEntropy: 4.0 }),
    token('huggingface-access-token', 'HUGGINGFACE_TOKEN', ['hf_', 'api_org_'], '(?:hf|api_org)_[a-zA-Z]{34}', { minEntropy: 2.0 }),
    token('replicate-api-token', 'REPLICATE_TOKEN', ['r8_'], 'r8_[A-Za-z0-9]{37}'),
    token('deepseek-api-key', 'DEEPSEEK_KEY', ['sk-'], 'sk-[a-f0-9]{32}', {
      minEntropy: 3.0,
      check: namedNearby(/deepseek/i, 'DEEPSEEK_KEY'),
    }),
    {
      id: 'mistral-api-key',
      label: 'MISTRAL_KEY',
      kind: 'secret',
      keywords: ['mistral'],
      regex: /mistral[\w .-]{0,20}?["'`]?\s{0,3}(?:=|:|=>|\bis\b)\s{0,3}["'`]?([A-Za-z0-9]{32})(?![\w-])/dgi,
      minEntropy: 3.5,
    },

    // Code hosting and developer platforms
    token('github-token', 'GITHUB_TOKEN', ['ghp_', 'gho_', 'ghu_', 'ghs_', 'ghr_'], 'gh[pousr]_[0-9a-zA-Z]{36}', {
      // Classic tokens carry a CRC32 checksum; a failed one is likely a typo or fake.
      check: (v) => (V.githubChecksumValid(v) ? 'sure' : 'unsure'),
    }),
    token('github-fine-grained-pat', 'GITHUB_TOKEN', ['github_pat_'], 'github_pat_\\w{82}'),
    token('gitlab-pat', 'GITLAB_TOKEN', ['glpat-'], 'glpat-[\\w-]{20,64}'),
    token('npm-access-token', 'NPM_TOKEN', ['npm_'], 'npm_[A-Za-z0-9]{36}', { minEntropy: 2.0 }),
    token('pypi-upload-token', 'PYPI_TOKEN', ['pypi-ageichlwas5vcmc'], 'pypi-AgEIcHlwaS5vcmc[\\w-]{50,1000}'),
    token('atlassian-api-token', 'ATLASSIAN_TOKEN', ['atat'], 'ATAT[A-Za-z0-9_=-]{100,}', { minEntropy: 3.5 }),
    token('linear-api-key', 'LINEAR_KEY', ['lin_api_'], 'lin_api_[A-Za-z0-9]{40}', { minEntropy: 3.5 }),
    token('notion-api-token', 'NOTION_TOKEN', ['ntn_'], 'ntn_[0-9]{11}[A-Za-z0-9]{35}', { minEntropy: 4.0 }),
    token('postman-api-token', 'POSTMAN_KEY', ['pmak-'], 'PMAK-[a-fA-F0-9]{24}-[a-fA-F0-9]{34}'),
    token('figma-personal-access-token', 'FIGMA_TOKEN', ['figd_'], 'figd_[A-Za-z0-9_-]{38,42}', { minEntropy: 3.5 }),
    token('sentry-user-token', 'SENTRY_TOKEN', ['sntryu_'], 'sntryu_[a-f0-9]{64}', { minEntropy: 3.5 }),

    // Cloud and infrastructure
    token('aws-access-token', 'AWS_ACCESS_KEY', ['a3t', 'akia', 'asia', 'abia', 'acca'], '(?:A3T[A-Z0-9]|AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}'),
    token('gcp-api-key', 'GOOGLE_API_KEY', ['aiza'], 'AIza[\\w-]{35}', { minEntropy: 4.0 }),
    token('digitalocean-token', 'DIGITALOCEAN_TOKEN', ['_v1_'], 'do[opr]_v1_[a-f0-9]{64}'),
    token('doppler-api-token', 'DOPPLER_TOKEN', ['dp.pt.'], 'dp\\.pt\\.[a-zA-Z0-9]{43}', { minEntropy: 2.0 }),
    token('databricks-api-token', 'DATABRICKS_TOKEN', ['dapi'], 'dapi[a-f0-9]{32}(?:-\\d)?'),
    token('supabase-secret-key', 'SUPABASE_KEY', ['sb_secret_', 'sbp_'], 'sb_secret_[A-Za-z0-9_-]{31}|sbp_[a-z0-9]{40}', { minEntropy: 3.5 }),
    token('vault-service-token', 'VAULT_TOKEN', ['hvs.'], 'hvs\\.[\\w-]{90,120}', { minEntropy: 3.5 }),
    token('heroku-api-key-v2', 'HEROKU_KEY', ['hrku-aa'], 'HRKU-AA[0-9a-zA-Z_-]{58}', { minEntropy: 4.0 }),
    token('vercel-token', 'VERCEL_TOKEN', ['vcp_', 'vck_', 'vci_', 'vca_', 'vcr_'], 'vc[pkiar]_[A-Za-z0-9_-]{56}', { minEntropy: 3.5 }),

    // Payments, messaging, commerce
    token('stripe-live-key', 'STRIPE_KEY', ['sk_live', 'rk_live', 'sk_prod', 'rk_prod'], '(?:sk|rk)_(?:live|prod)_[a-zA-Z0-9]{10,99}', { minEntropy: 2.0 }),
    token('sendgrid-api-token', 'SENDGRID_KEY', ['sg.'], 'SG\\.[\\w=.-]{66}', { minEntropy: 2.0 }),
    token('shopify-token', 'SHOPIFY_TOKEN', ['shpat_', 'shpca_', 'shppa_', 'shpss_'], 'shp(?:at|ca|pa|ss)_[a-fA-F0-9]{32}', { minEntropy: 2.0 }),
    token('slack-bot-token', 'SLACK_TOKEN', ['xoxb'], 'xoxb-[0-9]{10,13}-[0-9]{10,13}[a-zA-Z0-9-]*'),
    token('slack-user-token', 'SLACK_TOKEN', ['xoxp-', 'xoxe-'], 'xox[pe](?:-[0-9]{10,13}){3}-[a-zA-Z0-9-]{28,34}', { minEntropy: 2.0 }),
    {
      id: 'slack-webhook-url',
      label: 'SLACK_WEBHOOK',
      kind: 'secret',
      keywords: ['hooks.slack.com'],
      regex: /((?:https?:\/\/)?hooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9+/]{43,56})(?![\w-])/dg,
    },
  ];

  // Personal data. No keyword prefilter: the patterns are cheap digit scans.
  const digitsOnly = (v) => v.replace(/\D/g, '');
  rules.push(
    {
      id: 'card-number',
      label: 'CARD_NUMBER',
      kind: 'card',
      // A run of digits, optionally separated by single spaces or dashes. The
      // run may also hold an expiry or CVV ("4539 ... 8790 123"), so the check
      // looks for the longest stretch of whole groups that is a valid card.
      // A compact number longer than 19 digits is one group and never matches.
      regex: /(?<![\w-])(?<!\d[ -])(\d(?:[ -]?\d){11,59})(?!\d)/dg,
      normalize: digitsOnly,
      check: (shown) => {
        const groups = [...shown.matchAll(/\d+/g)].map((g) => [g.index, g.index + g[0].length]);
        for (let len = groups.length; len >= 1; len--) {
          for (let i = 0; i + len <= groups.length; i++) {
            const a = groups[i][0];
            const b = groups[i + len - 1][1];
            const cand = shown.slice(a, b);
            const d = digitsOnly(cand);
            if (d.length >= 12 && d.length <= 19 && V.cardGroupingValid(cand) && V.cardBrand(d) && V.luhnValid(d)) {
              return { tier: 'sure', offset: a, length: b - a };
            }
          }
        }
        return null;
      },
    },
    {
      id: 'iban',
      label: 'IBAN',
      kind: 'iban',
      // Compact, or in groups of four separated by single spaces.
      regex: /(?<![A-Za-z0-9])([A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?)(?![A-Za-z0-9])/dg,
      normalize: (v) => v.replace(/ /g, ''),
      check: (shown) => (V.ibanValid(shown.replace(/ /g, '')) ? 'sure' : null),
    },
    {
      id: 'ssn',
      label: 'SSN',
      kind: 'ssn',
      // 3-2-4 digits with the same separator twice. Phone numbers are 3-3-4.
      // Dashes make the shape distinctive; with spaces, the groups must not
      // run on into neighbouring numbers ("1 536 90 4271 2").
      regex: /(?<![\w-])(\d{3}([- ])\d{2}\2\d{4})(?![\w-])/dg,
      normalize: digitsOnly,
      check: (v, text, start, m) => {
        const end = start + v.length;
        if (m[2] === ' ' && (/\d $/.test(text.slice(Math.max(0, start - 2), start)) || /^ \d/.test(text.slice(end, end + 2)))) return null;
        return V.ssnValid(digitsOnly(v)) ? 'sure' : null;
      },
    },
    {
      id: 'ssn-named',
      label: 'SSN',
      kind: 'ssn',
      // Nine bare digits are too common to flag unless the text names them.
      keywords: ['ssn', 'social security'],
      regex: /(?:\bssn|social security)[^\d\n]{0,25}(?<!\d)(\d{9})(?!\d)/dgi,
      normalize: digitsOnly,
      check: (v) => (V.ssnValid(v) ? 'sure' : null),
    },
  );

  PT.rules = rules;
  if (typeof module === 'object' && module.exports) module.exports = rules;
})(globalThis);
