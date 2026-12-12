# Privacy Policy for Prompt Tracer

**Last updated: December 2026 (version 2.0.0)**

Prompt Tracer is being rebuilt as an on-device leak check for AI chats. This policy describes what version 2.0.0 actually does, and the rules every later 2.x version will follow.

## What version 2.0.0 does

Version 2.0.0 is a placeholder while the leak check is built. It:

- **Runs on no website.** It injects no scripts into any page, including ChatGPT, Claude, Grok and Gemini, so it cannot read anything you type.
- **Has no network access.** Its only permission is `storage`. It has no host permissions, so it cannot contact any server.
- **Stores nothing about you.** The popup shows only the extension's name and version.

## Data from 1.x is deleted

Versions 1.x (the prompt optimizer) stored data in your browser, including up to 100 of your prompts and, if you added one, your OpenAI API key. When Prompt Tracer updates from any 1.x version to 2.x, it **deletes all of that data** from the extension's storage once, automatically. It is not exported or sent anywhere first.

If you saved an OpenAI API key in 1.x, consider revoking it at [platform.openai.com/api-keys](https://platform.openai.com/api-keys) if you no longer use it elsewhere.

## Rules for the leak check (2.x)

When the leak check ships, it will follow these rules:

1. **Detection happens on your device only.** Your text is checked inside your browser tab. It is never sent to a server, an AI model or any other service to be checked.
2. **No prompt text is stored.** At most, the extension keeps counts (for example, "3 API keys caught this week"), never the text it checked or what it found.
3. **No network access.** The extension will not request permission to contact any server.

Any change to these rules will be stated in this policy before it ships.

## Third parties

None. Prompt Tracer uses no analytics, tracking, advertising or third-party services.

## Contact

Questions or concerns: open an issue at [github.com/Siddhanta22/prompt_tracer/issues](https://github.com/Siddhanta22/prompt_tracer/issues).
