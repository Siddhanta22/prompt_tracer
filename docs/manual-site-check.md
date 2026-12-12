# Manual check on the real sites

The automated browser tests (`test/e2e/`) serve a mock chat app at each site's address. They prove the extension's logic, not that each real site's editor behaves the same way. Run this list on each site before a release, signed in with your own account.

**Setup:** `chrome://extensions` → Developer mode → Load unpacked → this folder (or Reload if already loaded). A first load opens the welcome page: check that its demo plays through and that a key typed there is stopped. Then open a new chat on the site.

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
| 4 | With the card in the box, press Enter | Held back; panel above the box lists "Card number •••• 8790"; it matches the site's light or dark theme |
| 5 | Press Enter again | Sent as `[CARD_NUMBER_1]`; check the sent message in the chat |
| 5a | Card and the unsure password line, press Enter, then **Redact** on the card's row | The card becomes `[CARD_NUMBER_1]` in the box and the panel stays; **Undo** puts it back |
| 5b | Press Enter | Sent with both the card and the password as tags |
| 6 | Card again, press Enter, then Esc | Panel closes, card selected in the box, nothing sent |
| 7 | Press Enter, click **Send anyway** | Sent as written (use only the fake card); a note says this tab won't ask again |
| 7a | Type the same card again | No underline, and Enter sends it. Click **Ask again** in the note, or reload, and it is checked again |
| 8 | Card again, click the site's send button (not Enter) | Held back; panel opens |
| 9 | Click **Redact all & send** | Sent redacted |
| 10 | Shift+Enter with the card in the box | New line, no panel |
| 11 | Edit an earlier message of yours (if the site allows) and add the card | The edit box is checked, not the main box |
| 12 | Attach `leak.env` (below) with the site's attach button | Panel "Hold on: leak.env has a card number"; no file chip appears in the site yet |
| 13 | Click **Attach redacted copy** | The file appears in the site; open its preview if the site has one: the card shows as `[CARD_NUMBER_1]` |
| 14 | Remove it from the site, attach `leak.env` again, press Esc | Panel closes; nothing is attached |
| 15 | Drag `leak.env` onto the chat | Panel opens; the site's drop area closes after **Remove file** |
| 16 | Copy `leak.env` in Finder/Explorer, paste into the message box | Panel opens (some sites don't take pasted files at all; then note "no paste") |
| 17 | Attach `clean.txt` and a screenshot | Both attach normally, no panel |
| 18 | After rows 5, 9 and 13, open the extension popup | "leaks stopped" shows the saves; card numbers went up for each, not for row 7 |
| 19 | In the popup, turn off **Underline possible secrets**, then type the unsure password line | No amber underline; the card still gets a red one. Turn it back on. |
| 20 | Point at an amber underline | A note: "Possible password. It won't stop your send." |
| 21 | Look at the toolbar shield on the chat, then on another site | Indigo with a tick on the chat; grey elsewhere. The popup says "On for" the site's name, or "Off on this site" |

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
