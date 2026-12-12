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
| 12 | Attach `leak.env` (below) with the site's attach button | Panel "File held: 1 thing in leak.env"; no file chip appears in the site yet |
| 13 | Click **Attach redacted copy** | The file appears in the site; open its preview if the site has one: the card shows as `[CARD_NUMBER_1]` |
| 14 | Remove it from the site, attach `leak.env` again, press Esc | Panel closes; nothing is attached |
| 15 | Drag `leak.env` onto the chat | Panel opens; the site's drop area closes after **Remove file** |
| 16 | Copy `leak.env` in Finder/Explorer, paste into the message box | Panel opens (some sites don't take pasted files at all; then note "no paste") |
| 17 | Attach `clean.txt` and a screenshot | Both attach normally, no panel |

| 18 | After rows 5, 9 and 13, open the extension popup | "leaks stopped" shows the saves; Card numbers went up for each, not for row 7 |
| 19 | In the popup, turn off **Underline unsure findings**, then type the unsure password line | No amber underline; the card still gets a red one. Turn it back on. |

**Files for rows 12-17:** `printf 'NAME=test\nCARD=4539 7877 8932 8790\n' > leak.env` and `printf 'hello\n' > clean.txt`.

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
