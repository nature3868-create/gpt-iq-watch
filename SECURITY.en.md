[简体中文](SECURITY.md)

# Security

## Reporting a vulnerability

Please use GitHub's **Security → Report a vulnerability** (private), not a public issue. Include steps to reproduce and the impact.

## What this tool does

It runs on your computer with your own permissions.

| Behaviour | Details |
|---|---|
| Registers a system timer | macOS: `~/Library/LaunchAgents/com.gpt-iq-watch.plist`; Windows: scheduled task `gpt-iq-watch` |
| Keeps a copy of the script in its data folder | `~/.gpt-iq-watch/bin/iqwatch.mjs`, which is what the timer runs |
| Syncs that copy | macOS and Linux only. After you upgrade the skill folder or plugin, the timer copies the newer script over. It first checks that the file and its folder are yours, not writable by others (including your group), and that the file is complete. This step is offline. File permissions cannot be verified reliably on Windows, so nothing is synced there; run `install` again after upgrading |
| Removes its own timer | If the skill folder or plugin is truly gone three times in a row, it removes the timer and notifies you once. An unmounted external drive does not count |
| Reads top-level settings in `~/.codex/config.toml` | Only `model` and the routing settings, to know which model and route to check |
| Calls the Codex CLI | Sends the probe from an empty temporary folder; all three rounds request a read-only sandbox |
| Runs `npx lmfpd@<pinned version>` | Only when all three rounds miss, or when you ask for a fingerprint; npm install scripts are disabled |
| Reads and writes `~/.gpt-iq-watch/` | Config, log, state, API key |
| Reads the modification time and first 4 KB of recent files in `~/.codex/sessions` | To tell whether Codex is in use, recognise its own test sessions and see which route a session uses |
| Searches back from the end of active session files for the latest `turn_context` record | Takes only the model name, so it tests the model you are using. Conversation content passes through memory during the search but is not saved, shown or uploaded |
| Reads `~/.codex/auth.json` | Takes only the sign-in email and masks it at once (such as `ab***@example.com`) to show which account was tested; for API key sign-in it only says so. Tokens and keys are never saved or shown. The masked email goes into the local log and the check result, so it appears in your Codex chat. The `report` output leaves it out |
| Deletes its own test sessions | With `codex delete` (older versions: the file only). Only sessions whose working folder is inside the random temp folder created by this check (or by a previous one that crashed). The API channel deletes no sessions |
| Goes online | Model requests; this repository's `latest.json` once a day; npm to download lmfpd; the new version when you run `update` or have auto-update on |

It does **not** save or upload your conversations, upload logs, change your Codex configuration, trust hooks for you, or download and run new code of this project unless you ask.

## Safeguards

- **Supply chain:** this project has no dependencies. `lmfpd` is pinned to a version we looked at (`LMFPD_VERSION` in the code, not changeable from the command line) and runs with `npm_config_ignore_scripts=true`.
- **Auto-update:** off by default, standard version only. It turns on only when you ask. It then checks at most once a day and runs the same download, checksum, replace and rollback steps as `update`, followed by a notification. Turning it on means trusting future releases of this repository. If you would rather not, leave it off and update by hand after reading the code.
- **Updates:** `update` downloads two fixed files from this repository at the version tag and replaces them only if their SHA-256 matches the manifest and the script is complete. If any step fails, both files are restored; if that is impossible, the backups are kept and you are told where they are. The manifest and the code live in the same repository, so this protects against corruption and mismatches, not against a takeover of the repository. (`IQWATCH_UPDATE_BASE`, used by tests, only accepts `http://127.0.0.1:port`.)
- **API keys:** can only be typed into an interactive terminal; tied to the endpoint's scheme, domain and port, and not sent if any of those change (a different path on the same domain still gets it); passed to `lmfpd` through an environment variable, never in process arguments; probe requests do not follow redirects; redacted from logs and diagnostics before text is truncated. `lmfpd` gets an allowlist of environment variables: system basics, proxy, certificates and npm settings, plus, on the Codex channel, the ones needed for sign-in and routing and any that a route in your Codex configuration names through `env_key` or `env_http_headers`.
- **URL checks:** API endpoints must be https (except loopback), without credentials or query strings. The normalised URL is what gets stored.
- **Argument injection:** model names are checked against an allowlist of characters, and child processes are started with argument arrays. On Windows `npx.cmd` has to go through `cmd.exe`, so arguments with quotes or special characters are refused first.
- **Config injection:** values written to the launchd plist are XML-escaped. Notification text is string-escaped on macOS and passed through environment variables on Windows.
- **Untrusted model output:** probe replies are only matched against a pattern, then stripped of control characters and truncated before logging. Fingerprint results are type-checked.
- **False alarms:** "degraded" requires three valid samples, a calibrated confidence of at least 60%, and your model being in the reference library.
- **Accidental deletion:** only the random folder created by that check, which carries a marker file, and sessions started inside it are removed; it never guesses by name. Uninstall removes only files this tool knows about and never deletes folders recursively.
- **Windows system commands** are started by absolute path under `System32`.
- **No hanging:** a child process that times out is ended together with its descendants.
- **Hook:** runs when you send a message and before each Codex step. It reads local state, records which sessions it has seen and which alerts were shown, and prints a message. Codex passes it the content of the step, but it uses only the session ID, model name and event name and stores nothing else. It blocks a step only if you turned on auto-pause and degradation was confirmed. It runs no checks, no network requests and no child processes.

## Known limits

- `lmfpd` is third-party software running with your permissions. We checked which addresses the pinned version contacts, but did not audit all of its code. Its indirect dependencies (about 45 npm packages) are resolved by npm and not pinned.
- With a custom API endpoint, your key goes to whoever runs it.
- Files in the data folder are readable only by you on macOS and Linux (600 / 700). On Windows they inherit your user folder's permissions.
- The fingerprint check loads your Codex configuration, including its MCP servers. If you configured a third-party route in Codex, the probe does too, so that it checks the route you really use.
- Whether requests made by `lmfpd` itself follow redirects is up to `lmfpd`.
- On Windows, `install` and `update` do not check the script file's access rights; it relies on the defaults of your user folder. Do not keep the skill in a shared folder that others can write to.
- To tell whether you are using Codex, it only looks at sessions created in the last 30 days. If you keep continuing an older session, checks may not trigger.
- The timer cannot see your terminal's environment variables. On macOS `install` copies over the proxy settings, `OPENAI_BASE_URL`, `CODEX_HOME` and similar (into a plist only you can read); run `install` again if they change. The Windows scheduled task uses system and user environment variables, so set your proxy there. If a third-party route in Codex takes its key from an environment variable (`env_key`), scheduled checks cannot see it and will report "not working". We never write that key into the timer.
- `report` tries to remove keys, tokens, email addresses, URLs and your home folder, but please read it before posting.
