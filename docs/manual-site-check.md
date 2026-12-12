# Manual check on the real sites

The automated browser tests (`test/e2e/`) serve a mock chat app at each site's address. They prove the extension's logic, not that each real site's editor behaves the same way. Run this list on each site before a release, signed in with your own account.

**Setup:** `chrome://extensions` → Developer mode → Load unpacked → this folder (or Reload if already loaded). Open a new chat on the site.

**Use fake values only.** Never paste a real key to test. Values that look real but aren't:

- Card: `4539 7877 8932 8790` (passes the card checks, issued to nobody)
- SSN: `536-90-4271`
- Unsure only: `DB_PASSWORD="Summer2024!x"`
- A key: run `node -e "const f=require('./test/helpers/fake-secrets');console.log(f.githubToken(f.rng(Date.now())))"` for a fake GitHub token with a valid checksum.

## For each site

| # | Do | Expect |
|---|---|---|
| 1 | Type `hello`, press Enter | Sends normally, no panel |
| 2 | Type the card number | Red wavy underline under it within a moment |
| 3 | Type the unsure password line | Amber dotted underline, nothing else |
| 4 | With the card in the box, press Enter | Not sent; panel above the box lists "Card number •••• 8790" |
| 5 | Press Enter again | Sent as `[CARD_NUMBER_1]`; check the sent message in the chat |
| 6 | Card again, press Enter, then Esc | Panel closes, card selected in the box, nothing sent |
| 7 | Press Enter, click **Send anyway** | Sent as written (use only the fake card) |
| 8 | Card again, click the site's send button (not Enter) | Not sent; panel opens |
| 9 | Click **Redact & send** | Sent redacted |
| 10 | Shift+Enter with the card in the box | New line, no panel |
| 11 | Edit an earlier message of yours (if the site allows) and add the card | The edit box is checked, not the main box |

## Results

Record the date, browser version and any row that fails, per site:

| Site | Date | Chrome | Failing rows / notes |
|---|---|---|---|
| ChatGPT | | | |
| Claude | | | |
| Gemini | | | |
| Grok | | | |
| DeepSeek | | | |
| Copilot | | | |
| Perplexity | | | |
| Le Chat | | | |
