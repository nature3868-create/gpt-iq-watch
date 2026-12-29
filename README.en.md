<p align="center"><img src="docs/images/en/hero.png" width="820" alt="GPT Live IQ Watch: a dumber model is bad, not knowing is worse"></p>

<p align="center"><a href="README.md">简体中文</a> · <b>English</b></p>

# GPT Live IQ Watch (gpt-iq-watch)

**Keeps watching, in the background, for GPT being degraded while your tasks run.** This is not a one-off test before you start. It keeps checking for as long as the task runs: every 5 minutes by default, close to real time, so you hear about it early and lose less work.

It is an open-source Codex skill that runs on your own computer and tests your own account.

## The problem

Long tasks run for hours. The worst part of a degraded model is that **it can happen halfway through and you have no idea**. By the time the results look wrong, the work has already gone off course.

- **One check is not enough.** A good result before you start says nothing about half an hour later.
- **Checking by hand is not realistic.** Nobody can work and send a test prompt every few minutes, let alone keep running benchmark questions.

So this keeps testing during the task. It stays silent when all is well and sends a system notification when something is wrong.

## How it checks

1. **Quick screen first.** It opens a temporary session in the background and sends the Chinese meme line 叮咚鸡. If the model answers with the matching line, 大狗叫, it passes. It tries up to three rounds.
2. **Fingerprint only if that fails.** After three misses, it uses the open-source project [Ikaleio/dubias](https://github.com/Ikaleio/dubias) to see which model the answers most resemble.
3. **It reports "degraded" only if the fingerprint also clearly points to another model.**

Why a meme? It is fast, usually done in 10 to 20 seconds. Asking for a drawing, such as the well-known pelican test, is slow, and running a fingerprint test every time might trigger risk controls on your account.

The method comes from the degradation checks we run on our own API relay, where in our experience it has been close to 100% effective. That is our own experience, not a published benchmark, and your results may differ.

<img src="docs/images/en/degraded.png" width="680" alt="Three misses, and the fingerprint looks like gpt-5.6-luna: degraded">

## When it runs, when it stops

- **It is on once installed.** There is nothing to switch on each time. Start a task and it checks alongside.
- **When the task ends or you quit Codex, it stops too.** One last check may still run within about 6 minutes.
- **To turn it off for a while**, say "pause IQ watch". Say "resume IQ watch" to turn it back on.

## Do I need to install anything for fingerprinting?

**No, nothing by hand.** The fingerprint tool, `lmfpd` from Ikaleio/dubias, is downloaded automatically, and only when all three rounds miss or you ask for a fingerprint check.

- **Space:** about 38 MB to download the first time and about 60 MB in the npm cache. After that it is reused.
- **Sign-in:** it uses the Codex you are already signed in to. No other account or API key is needed.
- **Where it runs:** on your own computer. It asks the model a few fixed test questions through your Codex, then compares the answers with a sample library locally.
- **Uploads:** your chats, files and logs are not uploaded. Only the test questions are sent, over the same route Codex normally uses, and results are not sent to us or to the tool's author.

## Install

You need Codex (the ChatGPT desktop app), [Node.js](https://nodejs.org) 22 or later, and git. macOS and Windows are supported.

Send this to Codex:

```text
Install this skill and turn it on: https://github.com/nature3868-create/gpt-iq-watch . Follow "Manual install" in README.en.md.
```

Allow the commands when Codex asks. Then **start a new session** and say "check if GPT is degraded". If you get a result, it works.

<details>
<summary>Manual install</summary>

macOS:

```bash
src="$(mktemp -d)" &&
  git clone --depth 1 https://github.com/nature3868-create/gpt-iq-watch "$src/repo" &&
  mkdir -p ~/.codex/skills &&
  cp -R "$src/repo/skills/gpt-iq-watch" ~/.codex/skills/ &&
  node ~/.codex/skills/gpt-iq-watch/scripts/iqwatch.mjs install --lang en
```

Windows (PowerShell):

```powershell
& {
  $ErrorActionPreference = "Stop"
  $src = Join-Path $env:TEMP ([guid]::NewGuid())
  git clone --depth 1 https://github.com/nature3868-create/gpt-iq-watch $src
  if ($LASTEXITCODE) { throw "Download failed" }
  New-Item -ItemType Directory -Force "$HOME\.codex\skills" | Out-Null
  Copy-Item -Recurse -Force "$src\skills\gpt-iq-watch" "$HOME\.codex\skills\"
  node "$HOME\.codex\skills\gpt-iq-watch\scripts\iqwatch.mjs" install --lang en
  if ($LASTEXITCODE) { throw "Installation did not finish; see the message above" }
}
```

</details>

<details>
<summary>Want alerts inside the Codex chat too? Use the plugin version with a hook</summary>

The checks are identical. The plugin adds a hook that also shows alerts in your Codex chat. Install **either this or the skill above, not both**.

```bash
codex plugin marketplace add nature3868-create/gpt-iq-watch
codex plugin add gpt-iq-watch@gpt-iq-watch
```

The second command prints the install path. Use it to turn checks on:

```bash
node "<path>/skills/gpt-iq-watch/scripts/iqwatch.mjs" install --lang en
```

Finally, trust `gpt-iq-watch` in Codex **Settings → Hooks**. You may need to do this again after plugin updates. If macOS cannot find `codex`, it is at `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`.

</details>

## Use

Just tell Codex:

| You say | It does |
|---|---|
| Check if GPT is degraded | Checks now |
| IQ watch status | Shows whether it is on, and recent results |
| Pause IQ watch for 2 hours / resume IQ watch | Pauses, resumes |
| Make IQ watch check every 10 minutes | Changes the interval |
| Check the fingerprint directly | Skips the quick screen |
| Update IQ watch / uninstall IQ watch | Updates, uninstalls |

It uses your Codex sign-in by default and needs no API key. To check your own OpenAI, OpenRouter or compatible endpoint, tell Codex "check with an API key". Enter the key only in your own terminal, never in a chat.

## Security

- It never uploads your chats, files or logs, and does not change your Codex configuration.
- All the logic is in [one script](skills/gpt-iq-watch/scripts/iqwatch.mjs) with no dependencies, so you can read it yourself.
- The fingerprint tool is pinned to one version, runs only when needed, and is not given keys for your other services.
- Updates happen only when you ask, are verified after download, and roll back on failure.

See [SECURITY.en.md](SECURITY.en.md) for exactly what it does and its known limits.

## Before you rely on it

- **Results are for reference only.** This is a small open-source project. The quick screen is a rule of thumb and the fingerprint is a statistical comparison. Both can be wrong or miss things, and neither proves which model answered.
- **It uses quota.** Each round is about 7.7k tokens, mostly cached. At the default interval, an hour of continuous use costs roughly 90k to 180k tokens. Use a longer interval to spend less.
- **It tests your account, not the chat in front of you.** It opens its own session with the model in your Codex configuration, which may differ from one you picked by hand in a chat.
- **What has been tested:** the main flow on macOS; install, scheduling and uninstall on Windows, but not yet a full check with the current version; the API key channel only against a simulated server. How the plugin version's alerts look inside a chat has not been verified.

## Credits

Fingerprinting is by [Ikaleio/dubias](https://github.com/Ikaleio/dubias) (MIT), which also has a [web version](https://lm.ikale.io). This project is not affiliated with OpenAI or dubias.

Problems? [Open an issue](https://github.com/nature3868-create/gpt-iq-watch/issues). Licensed under [MIT](LICENSE).
