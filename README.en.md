<h1 align="center">
  <img src="docs/images/en/hero-dragon-pixel.webp" width="820" alt="GPT Live IQ Watch">
</h1>

<p align="center"><a href="README.md">简体中文</a> · <b>English</b></p>

A lot of people have run into this lately: you pick GPT-6.3 Astra, but the answers look like they come from GPT-5.6 Luna.

The worst part is that **you can't see it happen**. Your task keeps running. By the time the result looks wrong, the later work may already be off track, and it's hard to tell where the trouble began.

So we built a **Codex skill that watches for degradation in near real time**. While your task runs, it checks in the background **every 5 minutes** and alerts you when it finds a problem.

These are the checks we run on our own API relay, [ABC API](https://abcapi.net), where we've measured a **catch rate above 99%**. Now they're open source. The skill runs on your computer and tests your own account.

> You're also welcome to try our self-managed GPT and Claude account pools: **[abcapi.net](https://abcapi.net)**

There are two ways to use it:

- **Check once.** Want to know if GPT is degraded right now? Ask, and get an answer.
- **Watch a long task (the main use).** Run your task in one window and turn on monitoring in another. It checks every 5 minutes until the task ends.

## Pick a version first

| | Standard | With hooks |
|---|---|---|
| Automatic check every 5 minutes | Yes | Yes |
| Desktop notification | Yes | Yes |
| Alert inside your Codex chat | No | Yes |
| Stops running tasks automatically | Can't stop other windows | Yes, once you turn it on |
| Setup after installing | None | Trust it once in Codex settings |

**Choose Standard if alerts are enough. Choose the hooks version if you want tasks to stop on their own.** Install only one.

## First time: install it and check once

**You need** Codex (the ChatGPT desktop app, signed in), [Git](https://git-scm.com), and [Node.js](https://nodejs.org) 22 or later. It works on Mac and Windows. No API key needed.

**1. Install.** Send one of these to Codex, and allow the commands when it asks.

Standard version:

```text
Follow "Manual install: standard" in README.en.md to install this skill. Just install it; don't turn on scheduled checks yet.
https://github.com/nature3868-create/gpt-iq-watch
```

Hooks version:

```text
Follow "Manual install: with hooks" in README.en.md to install this plugin. Just install it; don't turn on scheduled checks yet.
https://github.com/nature3868-create/gpt-iq-watch
```

For the hooks version, you also need to open Codex **Settings → Hooks** and trust `gpt-iq-watch` yourself.

**2. Check once.** **Open a new chat** and send:

```text
Check if GPT is degraded
```

Within about two minutes it tells you whether GPT is degraded right now. If you get a result, it's installed.

<img src="docs/images/en/check.png" width="480" alt="A manual check that passed">

*Write in English and it replies in English. Only the test phrase itself stays in Chinese. The images on this page are English versions of real screenshots.*

That was a single check. Nothing keeps running in the background yet.

## During a long task: open a monitoring window

**This is what it's really for.** A task can run for hours and you can't watch it the whole time, so let this do it.

**1.** Start your long task in its own window, as usual.

**2.** **Open another new chat as your monitoring window**, pick the **same model** as the task, and send:

```text
I'm starting a long task, turn on IQ watch and check every 5 minutes
```

It checks once, then every 5 minutes in the background. It stays quiet while things are normal and notifies you if GPT degrades. Change the number to check more or less often.

<img src="docs/images/en/start.png" width="560" alt="Turning on IQ watch in Codex">

*This one also asks for tasks to pause automatically, [covered below](#can-it-stop-my-task-automatically).*

**3.** When the task finishes or you quit Codex, checks stop too, though one last check may still run. They pick up again the next time you use Codex. To stop them, say "Pause IQ watch".

**Which model does it test?** The one your running task is using. If you run tasks on different models at once, each check covers the most recently active one. To confirm, ask "IQ watch status, which model and account are you testing?"

## Got an alert? Where to look first

<img src="docs/images/en/notice.png" width="420" alt="Desktop notification: gpt-6.3-astra looks degraded">

*Text from a real check.*

1. **Stop the task.** Go to the window running it and press stop, so it doesn't drift further.
2. **Find the part to review.** Ask Codex "When did IQ watch last pass?" If it passed at 14:00 and alerted at 14:05, focus on the work done after 14:00.
3. **Check again.** A few minutes later, say "Check if GPT is degraded" to see whether it has recovered.
4. **If it's still degraded, hold off on important work.** In our experience, recovery takes **at least 24 hours**. You'll get a notification when it's back to normal.

## Can it stop my task automatically?

**Yes, with the hooks version.** By default it only alerts you and leaves your tasks alone. To have tasks stop, tell Codex:

```text
Pause my tasks if degraded
```

Once degradation is confirmed, running tasks on the same model stop before their next step. A command already in progress finishes first, and completed work is kept. When you've reviewed it, say "Continue" in that chat.

To go back, say "Alert only".

<img src="docs/images/en/hook-pause.png" width="560" alt="Illustration: the hook stops a task before its next step">

*Illustration.*

**What about the standard version?** It can't stop tasks in other windows. When you get the notification, press stop yourself.

## How detection works

1. **A quick call and response.** It sends GPT "叮咚鸡" in the background. If GPT answers with "大狗叫", all is well, usually within 10 to 20 seconds. It asks up to three times.
2. **Three misses, and it checks the fingerprint right away.** GPT answers a fixed set of questions that show which model is really responding.
3. **If the fingerprint doesn't match, you get a "looks degraded" alert.** For example, you picked 6.3 Astra but the fingerprint says 5.6 Luna.

<img src="docs/images/en/degraded.png" width="520" alt="Three missed rounds, then the fingerprint points to GPT-5.6 Luna">

*Laid out from the data of a real check.*

**Why it catches degradation**

- **It keeps checking.** Every 5 minutes, so it can catch a drop in the middle of a task, not just before you start.
- **Two checks work together.** The quick one is fast enough to repeat. The fingerprint shows which model you were switched to.

This is what we run on our own relay, where we've measured a catch rate above 99%.

**Why not check the fingerprint every time?** It uses more quota, and that many requests could trigger a security flag on your account. **Why not the pelican drawing test?** Waiting for a full drawing is too slow to repeat every 5 minutes.

## Fingerprinting downloads an open-source tool

Fingerprint checks use `lmfpd` from the open-source project **[Ikaleio/dubias](https://github.com/Ikaleio/dubias)**.

- **When:** it downloads **automatically** the first time a fingerprint check is needed. The quick check doesn't use it.
- **Size:** about 38 MB to download and about 60 MB in your npm cache. After that it's reused.
- **Where it runs:** on your computer, with your existing Codex sign-in. No extra account.
- **What gets sent:** only the test questions, over your usual Codex connection. Your chats, files and logs are not uploaded.

## What you can say

Just tell Codex:

| You say | What it does |
|---|---|
| Check if GPT is degraded | Checks just this once |
| I'm starting a long task, turn on IQ watch | Checks now, then every 5 minutes |
| IQ watch status | Shows whether it's on, how often it checks, and recent results |
| Make IQ watch check every 5 minutes | Changes the interval to any number you like |
| Pause IQ watch for 2 hours / resume IQ watch | Pauses or resumes checks |
| Pause my tasks if degraded / alert only | Turns automatic stopping on or off |
| Check the fingerprint directly | Skips the quick check |
| Update IQ watch | Updates to the latest version |
| Turn on IQ watch auto-update / turn off IQ watch auto-update | Installs future releases by itself (off by default) |
| Uninstall IQ watch | Stops checks and removes it |

<details>
<summary>See it in Codex</summary>

Status:

<img src="docs/images/en/status.png" width="480" alt="IQ watch status">

Pause and resume:

<img src="docs/images/en/pause-resume.png" width="480" alt="Pausing for two hours, then resuming">

</details>

## Automatic updates

When we publish a new release on GitHub, your copy can follow.

- **Standard version:** say "**Turn on IQ watch auto-update**". From then on it downloads, verifies and installs new releases by itself, then notifies you. If an update fails, the old version keeps working. Your settings are kept.
- **Hooks version:** you get a notice, and "Update IQ watch" installs it. It doesn't update itself, because you may need to trust the hooks again afterwards.

**Auto-update is off by default**, and it's your choice. With it off, you still get one notice per release. It looks for a new release once a day, while monitoring is on and you're using Codex.

## FAQ

**How much quota does it use?** It uses your own Codex quota, about 7,700 tokens per round, mostly cached. A normal check takes one or two rounds. To use less, make the interval longer.

**Does "check failed" mean GPT is degraded?** No, it means the test message never got through. You'll see why, such as a usage limit, a missing sign-in or a network problem, along with the original error. If it reports a usage limit but you think you have plenty left, check that the account shown (email masked) is the one you expect.

**Is it safe?** It doesn't upload your chats, files or logs. All the logic is in [one script](skills/gpt-iq-watch/scripts/iqwatch.mjs) you can read. See [SECURITY.en.md](SECURITY.en.md) for details.

<details>
<summary>I don't have a ChatGPT subscription. Can I test an API I pay for?</summary>

Yes, tell Codex "check with an API key". An API key is a secret you get from a provider such as OpenAI or OpenRouter, billed by usage. Enter it only in your own terminal, never in a chat. **If you check with your Codex sign-in, you don't need one.**

</details>

<details>
<summary>What hasn't been fully tested?</summary>

- On Windows, installing, scheduling and uninstalling were tested. A full check on the current version has not been.
- Automatic stopping was tested with real Codex and GPT, and it works. The degradation itself was simulated; we haven't caught a real one with it yet.
- API key checks were only tested against a mock server.

</details>

## Manual install

Sending the message above to Codex is enough. Use these steps only if you'd rather do it yourself. Then open a new chat and say "Check if GPT is degraded".

<details>
<summary><b>Manual install: standard</b></summary>

**macOS Terminal**

```bash
src="$(mktemp -d)" &&
  git clone --depth 1 https://github.com/nature3868-create/gpt-iq-watch "$src/repo" &&
  mkdir -p ~/.codex/skills &&
  cp -R "$src/repo/skills/gpt-iq-watch" ~/.codex/skills/
```

**Windows PowerShell**

```powershell
& {
  $ErrorActionPreference = "Stop"
  $src = Join-Path $env:TEMP ([guid]::NewGuid())
  git clone --depth 1 https://github.com/nature3868-create/gpt-iq-watch $src
  if ($LASTEXITCODE) { throw "Download failed" }
  New-Item -ItemType Directory -Force "$HOME\.codex\skills" | Out-Null
  Copy-Item -Recurse -Force "$src\skills\gpt-iq-watch" "$HOME\.codex\skills\"
}
```

</details>

<details>
<summary><b>Manual install: with hooks</b></summary>

If you already have the standard version, say "Uninstall IQ watch" first.

```bash
codex plugin marketplace add nature3868-create/gpt-iq-watch
codex plugin add gpt-iq-watch@gpt-iq-watch
```

Finally, open Codex **Settings → Hooks** and trust `gpt-iq-watch`. Only you can do this, and you may need to do it again after an update.

If the `codex` command isn't found, on a Mac it's at `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`.

</details>

## Credits

Fingerprinting comes from [Ikaleio/dubias](https://github.com/Ikaleio/dubias) (MIT), which also has a [web version](https://lm.ikale.io). Thanks to its author. This project is not affiliated with OpenAI or dubias. It is a small open-source project; treat results as a reference.

[Report an issue](https://github.com/nature3868-create/gpt-iq-watch/issues) · [Security](SECURITY.en.md) · [MIT license](LICENSE)
