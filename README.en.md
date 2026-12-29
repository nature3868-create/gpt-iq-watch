<h1 align="center">
  <img src="docs/images/en/hero-dragon-pixel.webp" width="820" alt="GPT Live IQ Watch">
</h1>

<p align="center"><a href="README.md">简体中文</a> · <b>English</b></p>

You ask Codex to change one file, check the diff, and let it handle the rest. If GPT starts slipping halfway through, you might come back to a dozen files that need a second look.

We turned the checks we use at [ABC API](https://abcapi.net), our API relay, into an open-source Codex skill. **By default, it checks every five minutes while you use Codex and sends a desktop notification if something looks off.** Your task keeps running unless you choose to pause it.

You’re welcome to try our self-managed GPT and Claude account pools at [abcapi.net](https://abcapi.net).

## Getting started

Sign in to Codex on macOS or Windows. You'll need [Node.js](https://nodejs.org) 22 or later and Git. Your Codex login is enough. No API key required.

**Paste both lines into Codex once.**

```text
Install and turn on this skill using “Manual install” in README.en.md.
https://github.com/nature3868-create/gpt-iq-watch
```

Then **open a new chat** and ask for “IQ watch status”. Check that scheduled monitoring is on and hasn't been paused.

For a quick check before you start, say “Check if GPT is degraded”. Once monitoring is on, you don't have to ask again for each new task.

Checks count toward your Codex quota. We've seen roughly 7,700 tokens per round, and one check can take several rounds. To use less, say “Check every 10 minutes”.

## What to look at after an alert

<img src="docs/images/notice.png" width="420" alt="A desktop notification that GPT may have degraded">

*We triggered this notification by hand for the screenshot, using the text from a real check. The screenshots are in Chinese. The skill also supports English.*

**Open a separate chat** and ask Codex when the last check passed. If it's editing code, start by reviewing the changes made since then. A little later, say “Check if GPT is degraded” to run another check.

**False alarms are possible.** The skill opens a separate session with the model in your Codex configuration. You may have picked a different model in your current chat.

<details>
<summary>See how to start, check, and pause monitoring</summary>

Try “I'm starting a long task, turn on IQ watch”. You can ask for auto-pause in the same message.

<img src="docs/images/start.png" width="560" alt="Turning on monitoring with auto-pause">

<img src="docs/images/check.png" width="480" alt="A successful manual check">

<img src="docs/images/status.png" width="480" alt="Schedule and latest result">

<img src="docs/images/pause-resume.png" width="480" alt="Pausing checks for two hours and resuming them">

</details>

## Can it pause my work automatically?

Yes. Say “**Pause my tasks if degraded**”. To turn it off, say “Alert only”.

- **With the skill installed as above**, Codex checks between stages in the current chat. It can miss a pause and can't stop work in other chats.
- **With the plugin installed and its hook enabled**, alerts also appear in chat. With auto-pause on, tasks already running on the same model stop before their next tool call. Commands in progress finish first.

Say “Continue” to resume. Sending any new message in that chat clears the plugin's block for that alert.

<details>
<summary>See an example and install the plugin</summary>

<img src="docs/images/en/hook-pause.png" width="560" alt="Illustration of the hook pausing a task before a tool call">

This illustration follows the tested flow. Choose either the plugin or the standalone skill.

```bash
codex plugin marketplace add nature3868-create/gpt-iq-watch
codex plugin add gpt-iq-watch@gpt-iq-watch
```

Replace `<path>` below with the installation path printed by the second command, then run it.

```bash
node "<path>/skills/gpt-iq-watch/scripts/iqwatch.mjs" install --lang en
```

Finally, trust `gpt-iq-watch` in Codex **Settings → Hooks**. You may need to do this again after plugin updates. If macOS cannot find `codex`, it is at `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`.

</details>

## How does it tell?

The first test is a Chinese call and response. The skill sends “叮咚鸡” and gives GPT up to three tries to reply with “大狗叫”. One match is enough to pass.

After three misses, the skill asks a few fixed questions and compares the answers with samples from different models. That's the fingerprint check. It reports “degraded” only when another model is a clearly better match. If the fingerprint check fails to run, you may see a “possibly degraded” alert instead.

<details>
<summary>An example that passed after three misses</summary>

<img src="docs/images/fingerprint.png" width="480" alt="The fingerprint still matches the configured model after three misses">

Here the closest match was still the configured model. Either test can be wrong. These results can't prove that the model changed.

</details>

## Other things you can say

| Ask Codex | What happens |
| --- | --- |
| Pause IQ watch for 2 hours | Checks stop temporarily. Your task keeps running. |
| Resume IQ watch | Scheduled checks resume. |
| Check the fingerprint directly | Skip the call and response. |
| Update IQ watch | Install an update or get the command for your installation. |
| Uninstall IQ watch | Stop scheduled checks. Settings, logs, and any saved API key stay on disk. |

To remove that data too, ask Codex to delete the settings, logs, and API key when uninstalling.

## Installation details and FAQ

<details>
<summary>Manual install</summary>

**macOS Terminal**

```bash
src="$(mktemp -d)" &&
  git clone --depth 1 https://github.com/nature3868-create/gpt-iq-watch "$src/repo" &&
  mkdir -p ~/.codex/skills &&
  cp -R "$src/repo/skills/gpt-iq-watch" ~/.codex/skills/ &&
  node ~/.codex/skills/gpt-iq-watch/scripts/iqwatch.mjs install --lang en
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
  node "$HOME\.codex\skills\gpt-iq-watch\scripts\iqwatch.mjs" install --lang en
  if ($LASTEXITCODE) { throw "Installation did not finish; see the message above" }
}
```

</details>

<details>
<summary>What happens when I quit Codex?</summary>

The scheduler stays installed. It looks for recent session activity before sending any test prompts. With the default interval, one last check may run within about six minutes of quitting. Checks then wait for new activity.

</details>

<details>
<summary>What gets sent or downloaded?</summary>

Test prompts go to your configured model provider. The skill doesn't send us your chats, project files, or logs. The first fingerprint check downloads `lmfpd`, a third-party tool (about 38 MB). It compares the responses locally and runs with your user permissions.

To test OpenAI, OpenRouter, or a compatible endpoint, say “Check with an API key”. Enter the key only in your terminal. Keep it out of chat. A custom endpoint receives that key. API checks can alert you but can't pause Codex tasks.

See the [script](skills/gpt-iq-watch/scripts/iqwatch.mjs) and [security notes](SECURITY.en.md).

</details>

<details>
<summary>What's been tested?</summary>

We've run the main flow on macOS. On Windows we've tested installation, scheduling, and removal on a real machine. A full check on the current version is still pending. API key tests used a mock server.

We verified that auto-pause blocks a tool call using real Codex with a simulated model. We haven't seen a real degradation trigger a pause or an in-chat alert in the desktop app yet.

</details>

Fingerprinting uses [Ikaleio/dubias](https://github.com/Ikaleio/dubias) ([web version](https://lm.ikale.io)). This project is independent of OpenAI and dubias.

[Report an issue](https://github.com/nature3868-create/gpt-iq-watch/issues) · [Security](SECURITY.en.md) · [MIT license](LICENSE)
