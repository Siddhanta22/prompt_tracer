/**
 * Checks that confirm a match is real: checksums and randomness.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(str) {
    let c = 0xffffffff;
    for (let i = 0; i < str.length; i++) c = CRC_TABLE[(c ^ str.charCodeAt(i)) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

  function base62(n, width) {
    let s = '';
    while (n > 0) {
      s = BASE62[n % 62] + s;
      n = Math.floor(n / 62);
    }
    return s.padStart(width, '0');
  }

  // GitHub tokens (ghp_, gho_, ghu_, ghs_, ghr_): 30 random characters, then a
  // 6-character base62 CRC32 of them.
  // https://github.blog/engineering/platform-security/behind-githubs-new-authentication-token-formats/
  function githubChecksumValid(token) {
    const body = token.slice(4, 34);
    return base62(crc32(body), 6) === token.slice(34, 40);
  }

  // Shannon entropy in bits per character.
  // Counts UTF-16 code units, which is exact for the ASCII values rules match.
  const counts = new Uint32Array(65536);
  function entropy(str) {
    const seen = [];
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (counts[c]++ === 0) seen.push(c);
    }
    let bits = 0;
    for (const c of seen) {
      const p = counts[c] / str.length;
      bits -= p * Math.log2(p);
      counts[c] = 0;
    }
    return bits;
  }

  // Values that are clearly made up: a runs of the alphabet or of one
  // character, or obvious filler words. Adapted from Betterleaks' global filter.
  const PLACEHOLDER = /abcdefghijklmnopqrstuvwxyz|0123456789|1234567890|(.)\1{7,}|x{4,}|example|your[_-]?(?:api[_-]?)?(?:key|token|secret)|redacted|placeholder/i;

  function looksLikePlaceholder(value) {
    return PLACEHOLDER.test(value);
  }

  function decodeBase64UrlJson(part) {
    try {
      const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
      const json = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
      return json && typeof json === 'object' ? json : null;
    } catch {
      return null;
    }
  }

  // A JWT's header is JSON naming its algorithm, and its payload is JSON.
  function jwtValid(token) {
    const [header, payload] = token.split('.');
    const h = decodeBase64UrlJson(header);
    return !!(h && typeof h.alg === 'string' && decodeBase64UrlJson(payload));
  }

  // Passwords that stand in for a real one in docs, templates and examples.
  const PLACEHOLDER_PASSWORD = /^(?:pass(?:word)?|passwd|pwd|pw|changeme|change_me|secret|admin|root|test|user(?:name)?|foo|bar|x+|\*+|\.+|-+|null|none|empty)$|^\$\{?[A-Za-z_]\w*\}?$|^%[A-Za-z_]\w*%$|^<[^>]*>$|^\[[^\]]*\]$|^\{\{.*\}\}$|^\$\(.*\)$|^(?:my|your|the|db|some)[_.-]?pass|example|placeholder|redacted/i;

  function looksLikePlaceholderPassword(pw) {
    return PLACEHOLDER_PASSWORD.test(pw) || looksLikePlaceholder(pw);
  }

  const LOCAL_HOST = /^(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\]|host\.docker\.internal)$/i;

  // A reference to a value rather than the value: env lookups, calls,
  // dotted names, null-like words.
  function looksLikeCode(v) {
    return /[()[\]]/.test(v)
      || /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+$/.test(v)
      || /^(?:none|null|nil|undefined|true|false)$/i.test(v);
  }

  function luhnValid(digits) {
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let d = digits.charCodeAt(digits.length - 1 - i) - 48;
      if (i % 2) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
    }
    return sum % 10 === 0;
  }

  // Issuer prefixes and lengths of the major card networks.
  // https://en.wikipedia.org/wiki/Payment_card_number#Issuer_identification_number_(IIN)
  function cardBrand(digits) {
    const n = digits.length;
    const p6 = +digits.slice(0, 6);
    const p4 = +digits.slice(0, 4);
    const p3 = +digits.slice(0, 3);
    const p2 = +digits.slice(0, 2);
    if (digits[0] === '4' && (n === 13 || n === 16 || n === 19)) return 'visa';
    if (((p2 >= 51 && p2 <= 55) || (p6 >= 222100 && p6 <= 272099)) && n === 16) return 'mastercard';
    if ((p2 === 34 || p2 === 37) && n === 15) return 'amex';
    if ((p4 === 6011 || p2 === 65 || (p3 >= 644 && p3 <= 649) || (p6 >= 622126 && p6 <= 622925)) && n >= 16 && n <= 19) return 'discover';
    if (p4 >= 3528 && p4 <= 3589 && n >= 16 && n <= 19) return 'jcb';
    if (((p3 >= 300 && p3 <= 305) || p2 === 36 || p2 === 38 || p2 === 39) && n >= 14 && n <= 19) return 'diners';
    if (p2 === 62 && n >= 16 && n <= 19) return 'unionpay';
    if ([5018, 5020, 5038, 5893, 6304, 6759, 6761, 6762, 6763].includes(p4) && n >= 12 && n <= 19) return 'maestro';
    return null;
  }

  // Separators, if any, must be one kind ("4539 7877 ..." or "4539-7877-...")
  // with groups of 3 to 6 digits, as cards are printed.
  function cardGroupingValid(shown) {
    const seps = shown.match(/[ -]/g);
    if (!seps) return true;
    if (new Set(seps).size > 1) return false;
    return shown.split(seps[0]).every((g) => g.length >= 3 && g.length <= 6);
  }

  // IBAN length per country, from the SWIFT IBAN registry.
  // https://www.swift.com/standards/data-standards/iban-international-bank-account-number
  const IBAN_LENGTHS = {
    AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22, BI: 27, BR: 29, BY: 28,
    CH: 21, CR: 22, CY: 28, CZ: 24, DE: 22, DJ: 27, DK: 18, DO: 28, EE: 20, EG: 29, ES: 24, FI: 18,
    FK: 18, FO: 18, FR: 27, GB: 22, GE: 22, GI: 23, GL: 18, GR: 27, GT: 28, HN: 28, HR: 21, HU: 28,
    IE: 22, IL: 23, IQ: 23, IS: 26, IT: 27, JO: 30, KW: 30, KZ: 20, LB: 28, LC: 32, LI: 21, LT: 20,
    LU: 20, LV: 21, LY: 25, MC: 27, MD: 24, ME: 22, MK: 19, MN: 20, MR: 27, MT: 31, MU: 30, NI: 28,
    NL: 18, NO: 15, OM: 23, PK: 24, PL: 28, PS: 29, QA: 29, RO: 24, RS: 22, RU: 33, SA: 24, SC: 31,
    SD: 18, SE: 24, SI: 19, SK: 24, SM: 27, SO: 23, ST: 25, SV: 28, TL: 23, TN: 24, TR: 26, UA: 29,
    VA: 22, VG: 24, XK: 20, YE: 30,
  };

  // Length for the country, then ISO 7064 mod 97-10: move the first four
  // characters to the end, letters become 10-35, the number mod 97 must be 1.
  function ibanValid(iban) {
    if (IBAN_LENGTHS[iban.slice(0, 2)] !== iban.length) return false;
    const moved = iban.slice(4) + iban.slice(0, 4);
    let rem = 0;
    for (const ch of moved) {
      const v = ch >= 'A' ? ch.charCodeAt(0) - 55 : ch.charCodeAt(0) - 48;
      rem = (rem * (v > 9 ? 100 : 10) + v) % 97;
    }
    return rem === 1;
  }

  // US SSN rules: area not 000, 666 or 900-999; group not 00; serial not 0000.
  // https://www.ssa.gov/employer/randomization.html
  function ssnValid(digits) {
    const area = +digits.slice(0, 3);
    return area !== 0 && area !== 666 && area < 900 && digits.slice(3, 5) !== '00' && digits.slice(5) !== '0000';
  }

  const validators = { ssnValid, ibanValid, luhnValid, cardBrand, cardGroupingValid, looksLikeCode, looksLikePlaceholderPassword, isLocalHost: (h) => LOCAL_HOST.test(h), jwtValid, crc32, githubChecksumValid, entropy, looksLikePlaceholder };
  PT.validators = validators;
  if (typeof module === 'object' && module.exports) module.exports = validators;
})(globalThis);
