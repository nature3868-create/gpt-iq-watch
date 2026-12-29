<p align="center"><img src="docs/images/en/hero.png" width="820" alt="GPT Live IQ Watch: a dumber model is bad, not knowing is worse"></p>

<p align="center"><a href="README.md">简体中文</a> · <b>English</b></p>

# GPT Live IQ Watch (gpt-iq-watch)

> **Based on the degradation checks we run on our own API relay, [ABC API](https://abcapi.net)**, packaged as an open-source skill.
> Looking for API access? Have a look: **[abcapi.net](https://abcapi.net)**

**Keeps watching, in the background, for GPT being degraded while your tasks run.** This is not a one-off test before you start. It keeps checking for as long as the task runs: every 5 minutes by default, close to real time, so you hear about it early and lose less work.

It is an open-source Codex skill that runs on your own computer and tests your own account.

## The problem

Long tasks run for hours. The worst part of a degraded model is that **it can happen halfway through and you have no idea**. By the time the results look wrong, the work has already gone off course.

- **One check is not enough.** A good result before you start says nothing about half an hour later.
- **Checking by hand is not realistic.** Nobody can work and send a test prompt every few minutes, let alone keep running benchmark questions.

So this keeps testing during the task. It stays silent when all is well, sends a system notification when something is wrong, and can pause your tasks if you want.

> In our own experience, a degraded account needs **24 hours or more to cool down** before it may return to normal. The sooner you know, the less work is wasted.

## How to use it, step by step

**Before you start**, you need Codex (the ChatGPT desktop app, signed in), [Node.js](https://nodejs.org) 22 or later, and git. macOS and Windows both work.

**Step 1: Install (once)**

Open Codex, paste this whole line and send it:

```text
Install this skill and turn it on: https://github.com/nature3868-create/gpt-iq-watch . Follow "Manual install" in README.en.md.
```

When Codex asks whether to run the commands, allow it.

**Step 2: Make sure it works**

**Start a new session** (old ones will not see the new skill) and send:

```text
Check if GPT is degraded
```

Wait between 10 seconds and 2 minutes. If you get a result, such as "Not degraded", it is installed.

**Step 3: Run your task**

Before a long task, send:

```text
I'm starting a long task, turn on IQ watch
```

Then work as usual and forget about it. While you use Codex, it checks every 5 minutes in the background. When the task ends or you quit Codex, it stops too, though one last check may still run within about 6 minutes.

**Got a "looks degraded" notification?**

1. Stop the running task and look over its most recent work.
2. A little later, say "check if GPT is degraded" to confirm.
3. If it is confirmed, hold off on important work until it recovers. You will get a notification when it is back to normal.

**Done with it?** Say "pause IQ watch" to stop, "resume IQ watch" to turn it back on, or "uninstall IQ watch" to remove it.

## What it looks like

One sentence before you start. Screenshots are from the Chinese interface; it replies in English if you write in English.

<img src="docs/images/start.png" width="560" alt="Asking Codex to turn on monitoring and pause tasks if degraded">

If degradation is found during a task, a notification pops up (both versions):

<img src="docs/images/notice.png" width="420" alt="System notification: gpt-6.3-astra is degraded">

With the plugin version and auto-pause turned on, the task stops before its next step:

<img src="docs/images/en/hook-pause.png" width="560" alt="The hook blocks the next step and the task pauses">

<details>
<summary>More screenshots: a manual check, a fingerprint check, status, pause and resume</summary>

<img src="docs/images/check.png" width="480" alt="Manual check: not degraded">

Three misses, so the fingerprint was checked. It still matched the selected model, so this does not count as degraded:

<img src="docs/images/fingerprint.png" width="480" alt="Three misses; fingerprint looks most like GPT-6.3-Astra, 97.5%">

<img src="docs/images/status.png" width="480" alt="Status">

<img src="docs/images/pause-resume.png" width="480" alt="Pause for 2 hours, then resume">

</details>

*The notification was triggered by hand for the screenshot, with text from a real check. The hook image is an illustration based on the tested flow. The rest are real screenshots from Codex.*

## How it checks

1. **Quick screen first.** It opens a temporary session in the background and sends the Chinese meme line 叮咚鸡. If the model answers with the matching line, 大狗叫, it passes. It tries up to three rounds.
2. **Fingerprint only if that fails.** After three misses, it uses the open-source project [Ikaleio/dubias](https://github.com/Ikaleio/dubias) to see which model the answers most resemble.
3. **It reports "degraded" only if the fingerprint also clearly points to another model.**

Why a meme? It is fast, usually done in 10 to 20 seconds. Asking for a drawing, such as the well-known pelican test, is slow, and running a fingerprint test every time might trigger risk controls on your account.

The method comes from the degradation checks we run on our own API relay, [ABC API](https://abcapi.net), where in our experience it has been close to 100% effective. That is our own experience, not a published benchmark, and your results may differ.

## Pausing tasks automatically

**By default it only alerts you.** Tasks keep running and you decide what to do.

To have tasks stop by themselves, say "**pause my tasks if degraded**". To go back, say "alert only". To cover every task, install the plugin version below.

| | Skill | Plugin (with a hook) |
|---|---|---|
| System notification | Yes | Yes |
| Alert inside the Codex chat | No | Yes |
| Auto-pause | Only the session where you turned it on. Codex checks between stages by itself, so stopping is not guaranteed | Every running task that uses the same model, blocked before its next step |

Nothing is lost when a task pauses; say "continue" to carry on. A command that is already running finishes first.

## Do I need to install anything for fingerprinting?

**No, nothing by hand.** The fingerprint tool, `lmfpd` from Ikaleio/dubias, is downloaded automatically, and only when all three rounds miss or you ask for a fingerprint check.

- **Space:** about 38 MB to download the first time and about 60 MB in the npm cache. After that it is reused.
- **Sign-in:** it uses the Codex you are already signed in to. No other account or API key is needed.
- **Where it runs:** on your own computer. It asks the model a few fixed test questions through your Codex, then compares the answers with a sample library locally.
- **Uploads:** your chats, files and logs are not uploaded. Only the test questions are sent, over the same route Codex normally uses, and results are not sent to us or to the tool's author.

## Other ways to install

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
<summary>Want auto-pause for every task, and alerts inside the chat? Use the plugin version with a hook</summary>

The checks are identical. The plugin adds a hook: before each step, Codex looks for a degradation alert and shows it in the chat. If auto-pause is on, it blocks that step. Install **either this or the skill above, not both**.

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

## Things you can say

Just tell Codex:

| You say | It does |
|---|---|
| I'm starting a long task, turn on IQ watch | Turns it on and checks once |
| Pause my tasks if degraded / alert only | Turns auto-pause on or off (default: alert only) |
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
- **What has been tested:** the main flow on macOS; install, scheduling and uninstall on Windows, but not yet a full check with the current version; the API key channel only against a simulated server. Auto-pause was tested with the real Codex program and a simulated model, and it blocks as intended. It has not yet been seen acting on a real degradation in the desktop app, nor has the look of the in-chat alert.

## Credits

Fingerprinting is by [Ikaleio/dubias](https://github.com/Ikaleio/dubias) (MIT), which also has a [web version](https://lm.ikale.io). This project is not affiliated with OpenAI or dubias.

Problems? [Open an issue](https://github.com/nature3868-create/gpt-iq-watch/issues). Licensed under [MIT](LICENSE).
