# Privacy Policy for Prompt Tracer

**Last updated: December 2026 (version 3.0.0)**

Prompt Tracer keeps your secrets out of your prompts: it warns you before you send API keys, passwords or personal data in a prompt on ChatGPT, Claude, Gemini or the other sites listed below, and every check runs on your own device.

## What version 3.0.0 does

**Where it runs.** Only on these sites: ChatGPT (chatgpt.com), Claude (claude.ai), Gemini (gemini.google.com), Grok (grok.com), DeepSeek (chat.deepseek.com), Copilot (copilot.microsoft.com), Perplexity (perplexity.ai) and Le Chat (chat.mistral.ai). Chrome shows this at install as permission to "read and change your data" on those sites. The extension needs it to read the message you are writing and the files you attach, and, if you choose to redact, to replace the sensitive parts.

**What it reads.** The text in the message box you are typing in, and text files you attach to the chat (such as `.txt`, `.env`, `.json`, `.csv`, logs and code, up to 5 MB), and nothing else on the page. Files are read in memory, in your browser tab, at the moment you attach them. Images, PDFs and other binary files are not read.

**What it does with it.** It checks the text inside your browser tab for API keys, private keys, login tokens, passwords in connection strings, card numbers, IBANs and US Social Security numbers. It underlines what it finds and, if something would clearly leak, stops the send and asks you what to do:

- **Redact** on a row replaces that item in your message with a tag such as `[OPENAI_KEY_1]`; **Undo** puts it back.
- **Redact all & send** replaces every item listed, possible passwords too, then sends the message.
- **Edit** takes you back to your message.
- **Send anyway** sends the message as written, and that tab stops asking about those items until you close or reload it, or choose **Ask again**. This is kept in the tab's memory only; it is never saved.

If an attached file would clearly leak something, the file is held before the site receives it:

- **Attach redacted copy** attaches a copy with each item replaced by a tag. The file on your computer is not changed.
- **Remove file** attaches nothing from that file.
- **Attach anyway** attaches the file as it is, and that tab stops asking about those items, as with Send anyway. Kept in the tab's memory only.

**What it stores.** Two things, in the extension's local storage on your device:

- **Four counts of leaks stopped**, one each for secrets, card numbers, IBANs and Social Security numbers, shown in the popup as "14 leaks stopped". A count goes up when you keep something out: you redact it in a message that is then sent, choose Attach redacted copy, remove the file, or edit the item out and the message is sent without it. Send anyway and Attach anyway never count.
- **Your setting** for "Underline possible secrets".

Nothing else: not your text, not your files, not what was found, not which site or when.

**Other things it does, without storing anything.** The toolbar icon turns indigo on a chat tab it is checking; the chat page tells the extension it is there, and Chrome forgets this when the tab goes elsewhere. The popup asks the tab in front whether it is checked, and shows the site's name. After a fresh install, the extension opens a welcome page once, with a practice chat: what you type there is checked the same way, never counted and never sent.

**What it sends.** Nothing. The extension makes no network requests and contacts no server. Your text and files are never sent anywhere to be checked.

## Data from 1.x is deleted

Versions 1.x (the prompt optimizer) stored data in your browser, including up to 100 of your prompts and, if you added one, your OpenAI API key. When Prompt Tracer updates from any 1.x version to 2.0 or later, it **deletes all of that data** from the extension's storage once, automatically. It is not exported or sent anywhere first.

If you saved an OpenAI API key in 1.x, consider revoking it at [platform.openai.com/api-keys](https://platform.openai.com/api-keys) if you no longer use it elsewhere.

## Rules for every version from 2.0

1. **Detection happens on your device only.** Your text is checked inside your browser tab. It is never sent to a server, an AI model or any other service to be checked.
2. **No message text is stored.** At most, the extension keeps counts (for example, "saved you from leaking 3 API keys"), never the text it checked or what it found.
3. **No network requests.** The extension never sends anything over the network. It asks for access to the chat sites only to read and change the message box on the page.

Any change to these rules will be stated in this policy before it ships.

## Third parties

None. Prompt Tracer uses no analytics, tracking, advertising or third-party services.

## Contact

Questions or concerns: open an issue at [github.com/Siddhanta22/prompt_tracer/issues](https://github.com/Siddhanta22/prompt_tracer/issues).
