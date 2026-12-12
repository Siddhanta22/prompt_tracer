# Prompt Tracer

**A leak check for AI chats.** Prompt Tracer will warn you before you send API keys, passwords or personal data to ChatGPT, Claude, Grok or Gemini, with every check running on your own device.

> **Status: being rebuilt.** Version 2.0.0 is a placeholder. The leak check is not here yet: the extension runs on no website and does nothing beyond showing its popup.

## Why it changed

Versions 1.x were a prompt optimizer: they scored prompts from 0 to 100 and appended suggested improvements. Testing showed that approach didn't hold up:

- **The score measured keywords, not quality.** "What's the capital of France" scored 20/100, while "hi please give me a specific list for a beginner" scored 100.
- **It only worked in English.** The same request scored 80 in English and 0 in Chinese.
- **It solved a problem the AI already solves.** Anyone can ask the AI to improve their prompt, and every major model handles rough prompts differently anyway.

A leak check solves a problem the AI can't: once a secret is sent, it's too late. Detection is model-independent, can be tested precisely, and can run entirely on-device.

## Privacy rules

1. **Detection on the device only.** Text is checked inside the browser tab, never sent anywhere to be checked.
2. **No prompt text stored.** At most, counts of what was caught.
3. **No network access.** The extension's only permission is `storage`.

Updating from 1.x deletes everything 1.x stored, including prompt history and any saved OpenAI API key. See [PRIVACY_POLICY.md](PRIVACY_POLICY.md).

## Install for development

1. Clone this repository.
2. Open `chrome://extensions/` and turn on **Developer mode**.
3. Click **Load unpacked** and select the repository folder.

To build a Chrome Web Store upload ZIP: `scripts/package-store.sh`.

## How detection works

The engine in [`engine/`](engine/) is plain JavaScript with no page access, so it is tested on its own. For each rule it runs: keyword prefilter, pattern match, randomness and placeholder checks, a skip list of published test values (Stripe test cards, AWS's example key, example IBANs and SSNs), then checksums (GitHub's CRC32, Luhn, IBAN mod-97, SSN rules).

- **Sure** findings (a key with a provider prefix, a checksum-valid number) will stop the send.
- **Unsure** findings (generic `password = ...` or `api_key = ...` assignments) will only be underlined.

Provider rules are adapted from Betterleaks and gitleaks (see [NOTICE](NOTICE)). Measured quality: [docs/quality-report.md](docs/quality-report.md).

## Tests

Tests use Node's built-in test runner (Node 22 or later) and need no install:

```bash
npm test          # unit tests and the quality targets
npm run quality   # regenerate docs/quality-report.md
```

They also run on every pull request.

## Rebuild notes

The 1.x page script was removed in 2.0.0, but these fixes to it are worth reusing when the leak check needs the same plumbing. Find them in the history by subject:

| Commit | What it solved |
|---|---|
| `Read the prompt box the user is actually typing in` | Finding the right editor when the page has several (e.g. editing an earlier message) |
| `Record history when a prompt is sent, not on typing pauses` | Detecting a send (Enter outside IME composition, send button, form submit) before the site clears the box |
| `Insert suggestions through the editor so they keep line breaks and undo` | Replacing the prompt text via `execCommand('insertText')` so rich-text editors see it and Undo works |
| `Escape prompt and AI text before rendering it as HTML` | Never rendering user text as markup on the host page |

```bash
git log --all --format='%h %s' | grep -F 'Read the prompt box'
```

## License

MIT, see [LICENSE](LICENSE). Provider detection rules are adapted from [Betterleaks](https://github.com/betterleaks/betterleaks) and [gitleaks](https://github.com/gitleaks/gitleaks), both MIT; [NOTICE](NOTICE) lists the pinned versions and their licenses.
