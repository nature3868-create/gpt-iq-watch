<h1 align="center">
  <img src="docs/images/zh/hero-dragon-pixel.webp" width="820" alt="GPT 实时降智监测">
</h1>

<p align="center"><b>简体中文</b> · <a href="README.en.md">English</a></p>

最近很多人应该都遇到了：GPT 频繁降智，明明选的是 GPT-6.3 Astra，实际回答你的却像 GPT-5.6 Luna。

最麻烦的是，**降智的那一刻你用肉眼根本看不出来**。任务照常在跑，等发现结果不对，后面的活可能已经做歪了，还很难查是从哪一步开始出的问题。

所以我们做了这个**实时降智监测的 Codex skill**：你跑任务的时候，它在后台**每 5 分钟测一次**，发现降智马上提醒你。

这是我们自己的中转站 [ABC API](https://abcapi.net) 正在用的一套检测，在我们中转站上实测，**成功拦截率 99% 以上**。现在开源出来，装在你自己的电脑上，测你自己的账号。

> 也欢迎来体验我们的 GPT + Claude 双自建号池：**[abcapi.net](https://abcapi.net)**

它有两个用法：

- **测一次**：想知道现在有没有降智，说一句话，马上出结果。
- **陪跑长任务（主要用途）**：你在一个窗口跑任务，另开一个窗口打开监测，它就每 5 分钟测一次，一直陪到任务结束。

## 先选一个版本

| | 普通版 | 钩子版 |
|---|---|---|
| 每 5 分钟自动检测 | 有 | 有 |
| 降智了弹桌面通知 | 有 | 有 |
| 降智了在 Codex 对话里提醒 | 没有 | 有 |
| 降智了自动停下正在跑的任务 | 停不了别的窗口 | 能，要先打开这个功能 |
| 装完要不要设置 | 不用 | 要去 Codex 设置里点一次信任 |

**只想收到提醒，装普通版。想让任务自动停下，装钩子版。** 两个选一个，不要都装。

## 第一次用：装好，先测一次

**先准备好：** 登录好的 Codex（ChatGPT 桌面版）、[Git](https://git-scm.com)、[Node.js](https://nodejs.org) 22 以上。Mac 和 Windows 都能用，不需要 API Key。

**1. 安装。** 把下面这段话发给 Codex，问你要不要允许运行命令，点允许。

普通版：

```text
请按 README 里「手动安装普通版」的步骤，帮我安装这个 skill。只安装，先不用开启定时检测。
https://github.com/nature3868-create/gpt-iq-watch
```

钩子版：

```text
请按 README 里「手动安装钩子版」的步骤，帮我安装这个插件。只安装，先不用开启定时检测。
https://github.com/nature3868-create/gpt-iq-watch
```

钩子版装完，还要你自己打开 Codex **设置 → Hooks**，信任 `gpt-iq-watch`。

**2. 测一次。** **新开一个对话**，发送：

```text
现在测一下降智
```

等十几秒到两分钟，它会告诉你现在有没有降智。有结果，就是装好了。

<img src="docs/images/check.png" width="480" alt="现在测一下降智：没有降智">

到这里只测了这一次，它不会自己在后台一直测。

## 跑长任务时：开一个监控窗口陪跑

**这才是它最主要的用途。** 任务一跑几个小时，你不可能一直盯着，就让它替你盯。

**1.** 在原来的窗口，照常开始你的长任务。

**2.** **另外新开一个对话当监控窗口**，选和任务**一样的模型**，发送：

```text
我要开始跑长任务了，帮我打开降智监测，每 5 分钟测一次
```

它会先测一次，再每 5 分钟在后台测一次。正常就不出声，降智了才弹通知。想改成几分钟都行，把数字换掉就好。

<img src="docs/images/start.png" width="560" alt="在 Codex 里打开降智监测">

*截图里多说了一句「降智了就自动暂停任务」，这个功能在[下面](#能让任务自动停下来吗)讲。*

**3.** 任务跑完或退出 Codex，检测会跟着停，最后可能还会多测一次。下次再用 Codex，它会自动接着测。不想让它测了，就说「暂停降智监测」。

**测的是哪个模型？** 它会自动测你正在跑的任务所用的模型。同时跑几个不同模型的任务时，每次测最近有动静的那个。想确认，就问一句「降智监测状态，测的是哪个模型、哪个账号？」。

## 收到降智提醒，先看哪儿？

<img src="docs/images/notice.png" width="420" alt="桌面通知：gpt-6.3-astra 已降智">

*内容来自一次真实检测。*

1. **先停下任务。** 回到正在跑任务的窗口，点停止，免得继续做歪。
2. **找出要检查哪一段。** 问 Codex「降智监测上次正常是几点？」。比如 14:00 那次正常，14:05 提醒降智，就重点检查 14:00 之后做的内容。
3. **再测一次。** 过几分钟说「现在测一下降智」，看看恢复没有。
4. **还是降智，就先别跑重要任务。** 按我们的经验，大概要冷却 **24 小时以上**才有可能恢复。恢复后也会弹通知告诉你。

## 能让任务自动停下来吗？

**能，装钩子版。** 默认只提醒，不会动你的任务。想让它自动停，对 Codex 说：

```text
降智了就自动暂停任务
```

之后一旦确认降智，正在跑、用同一个模型的任务，会在执行下一步之前停下。正在执行的那条命令会先跑完，已经做好的内容不会丢。检查完想接着做，在那个对话里说「继续」。

不想自动停了，就说「只提醒，不要暂停」。

<img src="docs/images/zh/hook-pause.png" width="560" alt="示意图：钩子版在下一步之前停下任务">

*示意图。*

**普通版呢？** 它停不了别的窗口里的任务，收到通知后要你自己去点停止。

## 检测原理

1. **先对暗号。** 在后台给 GPT 发「叮咚鸡」，接上「大狗叫」就是正常，一般十几秒出结果。最多问三轮。
2. **三轮都接不上，马上测指纹。** 让 GPT 回答一组固定的题，看回答它的到底是哪个模型。
3. **指纹对不上，立刻提醒你「已降智」。** 比如你选的是 6.3 Astra，指纹测出来却是 5.6 Luna。

**为什么拦得住？**

- **一直在测。** 每 5 分钟一次，任务中途降智也能发现，不是开工前测一次就完。
- **两道关一起把。** 暗号快，适合反复测；指纹细，能看出换成了哪个模型。

这就是我们自己的中转站在用的办法，在我们中转站上实测，成功拦截率 99% 以上。

**为什么不每次都测指纹？** 费额度，还可能因为请求太多触发账号风控。**为什么不用画鹈鹕来测？** 每次都要等它画完一张图，太慢，没法每 5 分钟测一次。

## 查指纹要下载一个开源工具

指纹检测用的是开源项目 **[Ikaleio/dubias](https://github.com/Ikaleio/dubias)** 里的 `lmfpd`。

- **什么时候下载：** 第一次需要查指纹时**自动下载**，不用你动手。平时对暗号用不到它。
- **多大：** 下载约 38MB，装好后在 npm 缓存里占约 60MB，以后直接用。
- **在哪里运行：** 在你自己的电脑上，用你已经登录的 Codex，不用另外注册。
- **会不会上传我的东西：** 发出去的只有测试题，走你平时用 Codex 的线路。你的对话、文件和日志不会上传。

## 能做什么

都是在 Codex 里直接说：

| 你说 | 它做什么 |
|---|---|
| 现在测一下降智 | 只测这一次 |
| 我要开始跑长任务了，帮我打开降智监测 | 马上测一次，然后每 5 分钟测一次 |
| 降智监测状态 | 看有没有开、多久测一次、最近的结果 |
| 降智监测改成 5 分钟一次 | 改检测间隔，数字随便换 |
| 暂停降智监测 2 小时 / 恢复降智监测 | 暂停、恢复检测 |
| 降智了就自动暂停任务 / 只提醒，不要暂停 | 打开、关闭自动停任务 |
| 直接查指纹 | 跳过暗号，直接看更像哪个模型 |
| 更新降智监测 | 更新到新版 |
| 打开降智监测自动更新 / 关闭降智监测自动更新 | 以后有新版自己装好（默认关） |
| 卸载降智监测 | 停止检测并删掉它 |

<details>
<summary>看看实际界面</summary>

查状态：

<img src="docs/images/status.png" width="480" alt="降智监测状态">

暂停和恢复：

<img src="docs/images/pause-resume.png" width="480" alt="暂停 2 小时，再恢复">

</details>

## 支持自动更新

我们在 GitHub 发了新版，你的也能跟着更新。

- **普通版：** 说一句「**打开降智监测自动更新**」，以后有新版，它会自己下载、校验、装好，再弹通知告诉你。没装成就继续用旧版，你的设置都保留。
- **钩子版：** 有新版会提醒你，说一句「更新降智监测」就能更新。它不自动更新，因为更新后可能要你重新信任一次钩子。

**自动更新默认是关的**，要不要开由你决定。不开的话，有新版也会提醒你一次。它每天查一次新版，开着监测、在用 Codex 时才查。

## 常见问题

**会花多少额度？** 用的是你自己的 Codex 额度，每问一轮约 7,700 token，大部分是缓存。正常情况一次检测只问一两轮。嫌多就把间隔调长。

**提示「没测成」是降智了吗？** 不是，是检测消息没发出去。它会直接告诉你原因，比如额度到上限、没登录、网络不通，并附上原始报错。提示额度到上限，但你觉得还有很多，就看看结果里的账号（邮箱已打码）是不是你以为的那个。

**安全吗？** 不上传你的对话、文件和日志。全部逻辑就是[一个脚本](skills/gpt-iq-watch/scripts/iqwatch.mjs)，可以自己看。详细说明见 [SECURITY.md](SECURITY.md)。

<details>
<summary>没有 ChatGPT 订阅，想测自己买的 API，可以吗？</summary>

可以，对 Codex 说「用 API Key 检测」。API Key 是你在 OpenAI、OpenRouter 这类服务商那里申请的密钥，按用量付费。只在自己的终端里输入，不要发在对话里。**用 Codex 登录检测的人不需要它，可以跳过这一条。**

</details>

<details>
<summary>哪些还没完整测过？</summary>

- Windows 上测过安装、定时和卸载，当前版本的完整检测还没测。
- 钩子版自动停任务，用真实的 Codex 和 GPT 测过，能停下；降智结果是模拟的，还没等到一次真降智。
- API Key 检测只用模拟接口测过。

</details>

## 手动安装

上面把话发给 Codex 就能装。想自己动手，再看这里。装完新开一个对话，说「现在测一下降智」。

<details>
<summary><b>手动安装普通版</b></summary>

**macOS 终端**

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
  if ($LASTEXITCODE) { throw "下载失败" }
  New-Item -ItemType Directory -Force "$HOME\.codex\skills" | Out-Null
  Copy-Item -Recurse -Force "$src\skills\gpt-iq-watch" "$HOME\.codex\skills\"
}
```

</details>

<details>
<summary><b>手动安装钩子版</b></summary>

已经装了普通版的，先说「卸载降智监测」，再装这个。

```bash
codex plugin marketplace add nature3868-create/gpt-iq-watch
codex plugin add gpt-iq-watch@gpt-iq-watch
```

最后打开 Codex **设置 → Hooks**，信任 `gpt-iq-watch`。这一步只能你自己点，更新后可能要再点一次。

找不到 `codex` 命令时，Mac 上它在 `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`。

</details>

## 致谢

指纹检测来自 [Ikaleio/dubias](https://github.com/Ikaleio/dubias)（MIT 许可），也有[网页版](https://lm.ikale.io)，感谢作者。本项目与 OpenAI、dubias 均无隶属关系。这是一个开源小项目，结果仅供参考。

[反馈问题](https://github.com/nature3868-create/gpt-iq-watch/issues) · [安全说明](SECURITY.md) · [MIT 许可](LICENSE)
