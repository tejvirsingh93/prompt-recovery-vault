# Prompt Recovery Vault

A privacy-first Chrome extension that checkpoints long ChatGPT and Claude drafts locally so an accidental refresh or tab failure does not erase your work.

The extension watches supported prompt editors, saves debounced checkpoints in Chrome storage, and provides recent, searchable, starred, copyable, and restorable drafts from a compact popup.

[![CI](https://github.com/tejvirsingh93/prompt-recovery-vault/actions/workflows/ci.yml/badge.svg)](https://github.com/tejvirsingh93/prompt-recovery-vault/actions/workflows/ci.yml)

![Prompt Recovery Vault popup](docs/assets/prompt-vault-preview.png)

## Product Demo

**[Watch the Product Demo (~1 min 30 sec)](https://github.com/tejvirsingh93/prompt-recovery-vault/releases/download/v1.1.0/PromptVault_Master_1080p.mp4)**

The demo shows automatic capture in ChatGPT, draft discovery in the extension popup, copy/star/delete controls, and the equivalent recovery flow in Claude.

## Why it exists

Long prompts are working documents. Browser refreshes, tab crashes, accidental navigation, and editor resets can lose minutes of careful writing. Prompt Recovery Vault adds a local safety net without sending prompt content to another service.

## Implemented behavior

- Detects prompt-editor changes on ChatGPT and Claude.
- Debounces saves and keeps bounded checkpoint history.
- Groups drafts by conversation and labels their source.
- Supports search, recent/starred views, copy, restore, star, and delete.
- Provides a global enable/disable control and retention settings.
- Stores all data in `chrome.storage.local`; no backend or analytics endpoint exists.

## Install locally

1. Clone this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select this repository folder.
5. Type in a supported ChatGPT or Claude prompt editor, then open the extension popup.

Node.js is required only for development checks:

```bash
npm ci
npm run check
```

GitHub Actions repeats syntax and behavior-contract tests on Node.js 20 and 22.

## Architecture

```text
ChatGPT / Claude editor
          |
          v
site adapter --> content script --> background service worker
                                      |
                                      v
                              chrome.storage.local
                                      |
                                      v
                         popup search and recovery UI
```

## Privacy and permissions

- Host access is restricted to `chatgpt.com`, the legacy `chat.openai.com`, and `claude.ai`.
- The extension requests storage, alarms, and tabs permissions only.
- Prompt text never leaves the browser through this codebase.
- No credentials, API keys, remote scripts, or telemetry are included.
- Deleting extension storage or uninstalling the extension removes saved drafts; this is a recovery aid, not a durable backup service.

## Repository map

```text
src/adapters/       supported-site editor adapters
src/content/        draft observation and checkpoint triggers
src/background/     lifecycle, retention, and storage orchestration
src/shared/         constants and utilities
src/ui/             popup and settings interface
tests/              manifest, privacy, and behavior-contract tests
scripts/            dependency-free syntax checker
docs/assets/        product preview cropped from the supplied demo
```

## Limitations

Supported sites may change their editor markup. The adapters use multiple signals, but a future UI release can still require selector updates. Incognito storage behavior depends on the extension's Chrome settings.

## License

Copyright © 2026 Tejvir Singh. All rights reserved. See [LICENSE](LICENSE).
