<h1 align="center">
  <img src="docs/images/zh/hero-dragon-pixel.webp" width="820" alt="GPT 实时降智监测">
</h1>

<p align="center"><b>简体中文</b> · <a href="README.en.md">English</a></p>

让 Codex 改一批文件，头两个改得挺好，后面却开始漏改。要是等它全跑完才发现，就有点晚了。

我们把 [ABC API](https://abcapi.net) 中转站用的那套降智检测做成了一个开源的 Codex Skill。按下面的步骤装好后，只要你在用 Codex，它就会在后台**每 15 分钟测一次**。

跑几个小时的长任务，也能接近实时地发现异常。收到桌面通知后，任务照常跑，停不停由你决定。

欢迎有需要的朋友来体验 GPT + Claude 双自建号池（[abcapi.net](https://abcapi.net)）。

## 怎么用

Mac 和 Windows 都能用。先登录 Codex，装好 Git 和 [Node.js](https://nodejs.org)（22 或更高版本）。不用填 API Key。

**第一次用，把这两行一起发给 Codex。**

```text
请按 README 里的「手动安装」步骤帮我安装并开启降智监测，每 15 分钟测一次。
https://github.com/nature3868-create/gpt-iq-watch
```

装好后，**新开一个对话**，问一句「降智监测状态」，确认监测已开启、没有暂停，间隔是 15 分钟。

已经装过的朋友不用重装，直接说「降智监测改成每 15 分钟一次」就行。想马上测一次，就说「现在测一下降智」。

**检测会占用 Codex 额度。** 我们测下来，每轮大约用 7,700 个 token，一次检测可能要跑好几轮。想省点额度，可以把检测间隔调长些。

## 收到提醒，先看哪儿？

<img src="docs/images/notice.png" width="420" alt="系统通知示例，提示模型可能已降智">

*这条通知是为了截图手动弹出的，内容来自一次真实检测。*

**另开一个对话**，问 Codex「上次检测正常是几点？」如果它正在改代码，可以先看看从那时起改了哪些文件。过一会儿再说「现在测一下降智」，复查一次。

也可能是误报。检测用的是独立的临时对话，测的是 Codex 配置里的模型，和你在当前对话里手动选的可能不一样。

<details>
<summary>看看开启监测、手动检测和暂停的实际界面</summary>

跑长任务前，可以直接说「我要开始跑长任务了，帮我开启降智监测」。想让它自动暂停，就像图里这样多说一句。

<img src="docs/images/start.png" width="560" alt="开工前要求开启监测和自动暂停">

<img src="docs/images/check.png" width="480" alt="手动检测通过">

<img src="docs/images/status.png" width="480" alt="查看定时检测和最近一次结果">

<img src="docs/images/pause-resume.png" width="480" alt="暂停监测两小时，再恢复">

</details>

## 能让任务自己停下来吗？

可以。对 Codex 说「**降智了就自动暂停任务**」。想改回来就说「只提醒，不要暂停」。

- **普通版**只管当前对话。得靠 Codex 在任务间隙主动检查，有时来不及停。
- **插件版**需要你在设置里信任钩子（Hooks）。开启自动暂停后，正在用同一模型的任务会在下次调用工具前停下，对话里也会有提醒。已经开始的命令会跑完。

想接着做就说「继续」。如果用的是插件版，**在暂停的对话里发任何新消息，都会解除这次拦截**。

<details>
<summary>查看插件暂停示意图和安装方法</summary>

<img src="docs/images/zh/hook-pause.png" width="560" alt="按测试流程绘制的示意图，插件在下一次工具调用前暂停任务">

这张图是按测试流程画的。插件和普通 skill 选一种安装就好。

```bash
codex plugin marketplace add nature3868-create/gpt-iq-watch
codex plugin add gpt-iq-watch@gpt-iq-watch
```

把下面的 `<路径>` 换成第二条命令输出的安装路径，再运行这条命令。

```bash
node "<路径>/skills/gpt-iq-watch/scripts/iqwatch.mjs" install --lang zh --every 15
```

最后到 Codex **设置 → Hooks** 信任 `gpt-iq-watch`，插件更新后可能要再点一次。找不到 `codex` 命令时，macOS 上它在 `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`。

</details>

## 检测原理

**为什么先对暗号？** 因为快。我们给 GPT 发一句「叮咚鸡」，它要是接上「大狗叫」，这次检测就过了。顺利的话，十几秒就有结果。第一遍没接上，还会再给它两次机会。

**为什么不直接查指纹？** 偶尔想查一次，跟 Codex 说「直接查指纹」就行。可每查一次，GPT 都得答一组固定的题。如果为了追求实时，一遍遍地发题，既费额度，也可能因为[请求量突然增加](https://help.openai.com/zh-hans-cn/articles/10471992-why-am-i-receiving-a-suspicious-activity-alert)触发账号风控。至于 GPT 会不会「越测越笨」，我们有这个顾虑，但还没证实。

**为什么不用鹈鹕测试？** 让 GPT 用 SVG 画一只[骑自行车的鹈鹕](https://simonwillison.net/2024/oct/25/pelicans-on-a-bicycle/)，画得怎么样，一眼就能看出来。可每次都得等它写完整张图的代码，拿来反复测就太慢了。

所以，**连续三轮没接上暗号，才自动查指纹**。它会把 GPT 的答案和不同模型的样本做对比。只有答案明显更像另一个模型，才会报「已降智」。如果指纹检测没跑完，你可能会收到「疑似降智」的提醒。

<details>
<summary>看个例子，三轮都没接上，最后还是通过了</summary>

<img src="docs/images/fingerprint.png" width="480" alt="三轮没接上暗号，指纹仍最像配置里的模型">

这次指纹最像的还是原来的模型。接暗号和查指纹都有可能出错，光凭结果没法证明模型被换了。

</details>

## 平时能跟 Codex 说什么？

| 直接说 | 会发生什么 |
| --- | --- |
| 暂停降智监测 2 小时 | 暂时不测，手头的任务继续跑 |
| 恢复降智监测 | 重新打开定时检测 |
| 直接查指纹 | 跳过暗号，直接比对回答 |
| 更新降智监测 | 按安装方式更新或给出更新命令 |
| 卸载降智监测 | 停掉定时检测，默认保留配置、日志和 API Key |

卸载时想一起清掉本地数据，记得说「连配置、日志和 API Key 一起删掉」。

## 安装细节和常见问题

<details>
<summary>手动安装</summary>

下面的命令用 `--every 15` 把间隔设为 15 分钟。首次安装时如果省略这个参数，默认是 5 分钟。

**macOS 终端**

```bash
src="$(mktemp -d)" &&
  git clone --depth 1 https://github.com/nature3868-create/gpt-iq-watch "$src/repo" &&
  mkdir -p ~/.codex/skills &&
  cp -R "$src/repo/skills/gpt-iq-watch" ~/.codex/skills/ &&
  node ~/.codex/skills/gpt-iq-watch/scripts/iqwatch.mjs install --lang zh --every 15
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
  node "$HOME\.codex\skills\gpt-iq-watch\scripts\iqwatch.mjs" install --lang zh --every 15
  if ($LASTEXITCODE) { throw "安装没有完成，请看上面的提示" }
}
```

</details>

<details>
<summary>关了 Codex 还会继续测吗？</summary>

定时任务还在，但只有最近用过 Codex 才会发测试题。如果设成每 15 分钟测一次，退出后的 16 分钟内还可能再测一次。再用 Codex 时，监测会自动接着跑。

</details>

<details>
<summary>检测会发出去什么？需要另外下载东西吗？</summary>

测试题会发给你配置的模型服务。监测脚本不会把你的对话、项目文件或日志发给我们。第一次查指纹时，会自动下载第三方工具 `lmfpd`（约 38 MB），在本机比对回答。它以你的用户权限运行。

想测自己的 OpenAI、OpenRouter 或兼容接口，可以说「用 API Key 检测」。只在自己的终端里输入 Key，别贴进对话。自定义接口会收到这个 Key。用 API Key 检测时只提醒，不会暂停 Codex 任务。

可以直接看[检测脚本](skills/gpt-iq-watch/scripts/iqwatch.mjs)和[安全说明](SECURITY.md)。

</details>

<details>
<summary>在哪些环境下测过？</summary>

macOS 真机跑过主要流程。Windows 真机跑过安装、定时和卸载，当前版本还没在 Windows 上跑完一次完整检测。API Key 只测过模拟接口。

自动暂停用真实 Codex 和模拟模型测过，能拦住下一次工具调用。还没在桌面版遇到一次真实降智来验证暂停和对话内提醒。

</details>

指纹检测用的是 [Ikaleio/dubias](https://github.com/Ikaleio/dubias)（[网页版](https://lm.ikale.io)）。本项目与 OpenAI、dubias 均无隶属关系。

[反馈问题](https://github.com/nature3868-create/gpt-iq-watch/issues) · [安全说明](SECURITY.md) · [MIT 许可](LICENSE)
