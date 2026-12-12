/**
 * Published test and example values. They match the rules but are not
 * secrets, so they never stop a send. Fixed list; users can't edit it.
 * Values are stored as the engine normalizes them: digits only for cards and
 * SSNs, no spaces and upper case for IBANs, as-is for tokens.
 */
(function (root) {
  const PT = root.PromptTracer || (root.PromptTracer = {});

  const values = [
    // jwt.io's default example token
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',

    // Card numbers published by payment providers for testing (Stripe,
    // Braintree, Adyen, PayPal docs). Digits only.
    '4242424242424242', '4000056655665556', '4111111111111111', '4012888888881881',
    '4000000000000002', '4000000000009995', '4000002500003155', '4000000000003220',
    '4444333322221111', '4917610000000000', '4462030000000000', '4005519200000004',
    '4222222222222', '4000000000000077', '4000000000000093',
    '5555555555554444', '2223003122003222', '5200828282828210', '5105105105105100',
    '5454545454545454', '5500000000000004', '2221000000000009', '5425233430109903',
    '378282246310005', '371449635398431', '340000000000009', '378734493671000',
    '6011111111111117', '6011000990139424', '6011000000000004', '6555900000604105',
    '3530111333300000', '3566002020360505', '3566111111111113',
    '30569309025904', '38520000023237', '36227206271667', '30000000000004',
    '6200000000000005', '6200000000000047',

    // Example IBANs from the SWIFT registry, Wikipedia and bank documentation.
    'GB82WEST12345698765432', 'GB29NWBK60161331926819', 'GB33BUKB20201555555555',
    'DE89370400440532013000', 'DE75512108001245126199', 'FR1420041010050500013M02606',
    'FR7630006000011234567890189', 'NL91ABNA0417164300', 'NL02ABNA0123456789',
    'ES9121000418450200051332', 'IT60X0542811101000000123456', 'CH9300762011623852957',
    'CH5604835012345678009', 'BE68539007547034', 'AT611904300234573201',
    'DE44500105175407324931', 'IE29AIBK93115212345678', 'PL61109010140000071219812874',

    // SSNs used as examples: the SSA's advertising and Woolworth wallet cards,
    // and the classic placeholder. Digits only.
    '123456789', '078051120', '219099999', '457555462',
  ];

  const set = new Set(values);
  const knownTestValues = { has: (normalized) => set.has(normalized) };
  PT.knownTestValues = knownTestValues;
  if (typeof module === 'object' && module.exports) module.exports = knownTestValues;
})(globalThis);
