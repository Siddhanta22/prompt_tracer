# Prompt Tracer

**Keeps your secrets out of your prompts.** Paste an API key, a password or a card number into a prompt on ChatGPT, Claude, Gemini, Grok, DeepSeek, Copilot, Perplexity or Le Chat, and Prompt Tracer catches it before it's sent. Every check runs on your own device, and nothing is ever sent anywhere.

## What it does (3.0.1)

- **Underlines as you type.** A red wavy line marks something that will be stopped. An amber dotted line marks something that might be a secret, such as `password = ...`.
- **Holds the send.** Press Enter with a secret in the message, and the message waits while a panel lists everything found, possible passwords included. Its title names what it found when there are one or two kinds ("this has an OpenAI key and a card number") and counts them when there are more.
- **Redacts in one click.** Redact each value on its own (and undo it), or press Enter for **Redact all & send**. Each value becomes a tag like `[OPENAI_KEY_1]`, so the AI can still follow your message. **Send anyway** sends it as written, and that tab stops asking about those values until it's closed.
- **Checks attached text files** before the site gets them: **Attach redacted copy**, **Remove file** or **Attach anyway**. The file on your computer is never changed.
- **Shows when it's on.** The toolbar shield turns indigo on a site it's checking, and the popup says whether this tab is checked and counts the leaks it has stopped.
- **Starts with a short demo.** A fresh install opens a welcome page where you watch it catch a key in a practice prompt, then try it yourself.

Not checked yet: images and PDFs.

## Why it changed

Versions 1.x were a prompt optimizer: they scored prompts from 0 to 100 and appended suggested improvements. Testing showed that approach didn't hold up:

- **The score measured keywords, not quality.** "What's the capital of France" scored 20/100, while "hi please give me a specific list for a beginner" scored 100.
- **It only worked in English.** The same request scored 80 in English and 0 in Chinese.
- **It solved a problem the AI already solves.** Anyone can ask the AI to improve their prompt, and every major model handles rough prompts differently anyway.

A leak check solves a problem the AI can't: once a secret is sent, it's too late. Detection is model-independent, can be tested precisely, and can run entirely on-device.

## Privacy rules

1. **Detection on the device only.** Text is checked inside the browser tab, never sent anywhere to be checked.
2. **No message text stored.** Only four counts of leaks stopped (secrets, card numbers, IBANs, SSNs) and the one setting. No values, sites or times. Values you send anyway are remembered in the tab's memory only, never written to disk.
3. **No network requests.** Site access is used only to read and change the message box, and to read files you attach, on the eight sites listed above.

Updating from 1.x deletes everything 1.x stored, including prompt history and any saved OpenAI API key. See [PRIVACY_POLICY.md](PRIVACY_POLICY.md).

## Install for development

1. Clone this repository.
2. Open `chrome://extensions/` and turn on **Developer mode**.
3. Click **Load unpacked** and select the repository folder.

To build a Chrome Web Store upload ZIP: `scripts/package-store.sh`.

## How detection works

The engine in [`engine/`](engine/) is plain JavaScript with no page access, so it is tested on its own. For each rule it runs: keyword prefilter, pattern match, randomness and placeholder checks, a skip list of published test values (Stripe test cards, AWS's example key, example IBANs and SSNs), then checksums (GitHub's CRC32, Luhn, IBAN mod-97, SSN rules).

- **Sure** findings (a key with a provider prefix, a checksum-valid number) get a red underline and stop the send.
- **Unsure** findings (generic `password = ...` or `api_key = ...` assignments) get an amber underline only, with a note on hover. On their own they never stop a send; when a send is stopped for something sure, they are listed too, and **Redact all & send** redacts them.

On the page, [`content/`](content/) finds the message box, underlines findings ([CSS Custom Highlight API](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API), or an overlay for plain text boxes), catches the send in the capture phase (Enter outside IME composition, the send button, form submit), and shows the stop panel. Redaction goes through the editor (`execCommand('insertText')`), so the site sees a normal edit and Undo works. The panel matches the site's light or dark background; its colours, and the popup's, come from one file, [`ui/colors.js`](ui/colors.js).

Attached files are caught the same way, from the file picker, drag-and-drop and paste, before the site's own handlers run. Text, config, log and code files up to 5 MB are read in memory and checked; binary files, images and PDFs go through unchecked. Only sure findings hold a file. A redacted copy has the same name and type, and the file on disk is never changed.

Provider rules are adapted from Betterleaks and gitleaks (see [NOTICE](NOTICE)). Measured quality: [docs/quality-report.md](docs/quality-report.md).

## Tests

Tests use Node's built-in test runner (Node 22 or later) and need no install:

```bash
npx playwright install chromium   # once, for the browser tests
npm test          # unit tests, quality targets, browser tests
npm run quality   # regenerate docs/quality-report.md
```

They also run on every pull request.

## Checking the real sites

The browser tests serve a mock chat app at each site's address. The real sites change their editors often, so before a release, run through [docs/manual-site-check.md](docs/manual-site-check.md) on each one.

## License

MIT, see [LICENSE](LICENSE). Provider detection rules are adapted from [Betterleaks](https://github.com/betterleaks/betterleaks) and [gitleaks](https://github.com/gitleaks/gitleaks), both MIT; [NOTICE](NOTICE) lists the pinned versions and their licenses.
