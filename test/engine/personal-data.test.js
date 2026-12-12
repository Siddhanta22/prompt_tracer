const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scan } = require('../../engine/scan.js');

// Valid numbers below were generated and checked with python-stdnum
// (luhn.is_valid / iban.is_valid), independently of the engine.
const CARDS = {
  visa: '4539787789328790',
  mastercard: '5425217421809670',
  mastercard2: '2720929081003399',
  amex: '370757938347017',
  discover: '6011746814538403',
  jcb: '3530191614610038',
  visa19: '4916307666193451458',
};

const only = (text) => {
  const found = scan(text);
  assert.equal(found.length, 1, `expected one finding in: ${text}`);
  return found[0];
};

test('card numbers that pass Luhn and match a card brand are sure', () => {
  for (const [brand, n] of Object.entries(CARDS)) {
    const f = only(`charge card ${n} please`);
    assert.deepEqual([f.label, f.kind, f.tier, f.value], ['CARD_NUMBER', 'card', 'sure', n], brand);
  }
});

test('card numbers written with spaces or dashes are found, span included', () => {
  for (const shown of ['4539 7877 8932 8790', '4539-7877-8932-8790', '3707 579383 47017']) {
    const text = `my card is ${shown}, exp 09/29`;
    const f = only(text);
    assert.deepEqual([f.label, f.tier, text.slice(f.start, f.end)], ['CARD_NUMBER', 'sure', shown]);
  }
});

test('numbers that fail Luhn, have no card brand, or sit inside longer numbers are not cards', () => {
  for (const text of [
    'order 4539787789328791 shipped', // fails Luhn
    'id 9539787789328799', // Luhn-valid but no brand starts with 9
    'tracking 1Z45397877893287901234', // inside a longer token
    'value 45397877893287901', // 17 digits with a Visa prefix but not a valid length/Luhn
    'phone 4539 7877 89',
  ]) {
    assert.deepEqual(scan(text).filter((f) => f.kind === 'card'), [], text);
  }
});

test('published test card numbers are not flagged', () => {
  for (const n of ['4242424242424242', '4111 1111 1111 1111', '5555555555554444', '378282246310005', '6011111111111117', '4000056655665556', '5105105105105100', '4012888888881881']) {
    assert.deepEqual(scan(`use test card ${n}`), [], n);
  }
});

// Random IBANs with valid check digits, generated and checked with python-stdnum.
const IBANS = ['DE32945807302157368193', 'FR130364262129S8800DDAAIK38', 'GB75VUGF36405622415499', 'NL26ATVW5145475277', 'IT17O58584719542R5DLWN9LHY5', 'CH50454219JUA35YP2FMG', 'PL05762007532926126520642792'];
const grouped = (s) => s.match(/.{1,4}/g).join(' ');

test('IBANs with valid check digits are sure, compact or grouped in fours', () => {
  for (const iban of IBANS) {
    for (const shown of [iban, grouped(iban)]) {
      const text = `please wire it to ${shown} today`;
      const f = only(text);
      assert.deepEqual([f.label, f.kind, f.tier, text.slice(f.start, f.end)], ['IBAN', 'iban', 'sure', shown], shown);
    }
  }
});

test('IBAN look-alikes and the well-known example IBANs are not flagged', () => {
  for (const text of [
    'DE32945807302157368194', // check digits fail
    'DE3294580730215736819', // wrong length for Germany
    'XX32945807302157368193', // not a country
    'GB82 WEST 1234 5698 7654 32', // the classic example IBAN
    'DE89370400440532013000',
    'GB29NWBK60161331926819',
  ]) {
    assert.deepEqual(scan(`account ${text}`).filter((f) => f.kind === 'iban'), [], text);
  }
});

// SSN validity per the SSA: area not 000, 666 or 900-999; group not 00;
// serial not 0000. https://www.ssa.gov/employer/randomization.html
test('SSNs written as 3-2-4 digits are sure', () => {
  for (const shown of ['536-90-4271', '536 90 4271', '772-18-0093']) {
    const text = `employee ${shown} started monday`;
    const f = only(text);
    assert.deepEqual([f.label, f.kind, f.tier, text.slice(f.start, f.end)], ['SSN', 'ssn', 'sure', shown], shown);
  }
});

test('nine bare digits are an SSN only when named as one', () => {
  for (const text of ['SSN: 536904271', 'her social security number is 536904271', 'ssn=536904271']) {
    const f = only(text);
    assert.deepEqual([f.label, f.tier, f.value], ['SSN', 'sure', '536904271'], text);
  }
  assert.deepEqual(scan('order 536904271 shipped'), []);
});

test('impossible SSNs, phone numbers, and published example SSNs are not flagged', () => {
  for (const text of ['000-12-3456', '666-12-3456', '912-34-5678', '536-00-4271', '536-90-0000', '536-904-2711', '(536) 904-2711', '2024-12-1234', '123-45-6789', '078-05-1120', '219-09-9999', 'SSN: 123456789']) {
    assert.deepEqual(scan(`value ${text}`).filter((f) => f.kind === 'ssn'), [], text);
  }
});

test('a card followed by an expiry date or CVV is still found, without the extra digits', () => {
  for (const [text, shown] of [
    ['Card 4539 7877 8932 8790 12/27 CVV 123', '4539 7877 8932 8790'],
    ['Card 4539787789328790 123', '4539787789328790'],
    ['cvv 123 4539 7877 8932 8790', '4539 7877 8932 8790'],
    ['amex 3707 579383 47017 exp 0928', '3707 579383 47017'],
  ]) {
    const f = only(text);
    assert.deepEqual([f.label, text.slice(f.start, f.end)], ['CARD_NUMBER', shown], text);
  }
});

test('an SSN next to other numbers is still found', () => {
  for (const text of ['SSN 536-90-4271 1985', 'born 1985 536-90-4271', 'id 536 90 4271, dob 1985']) {
    const f = only(text);
    assert.deepEqual([f.label, f.value.replace(/\D/g, '')], ['SSN', '536904271'], text);
  }
});
