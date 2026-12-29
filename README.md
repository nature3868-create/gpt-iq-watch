<p align="center"><img src="docs/images/zh/hero.png" width="820" alt="GPT 实时降智监测：降智不可怕，可怕的是你不知道"></p>

<p align="center"><b>简体中文</b> · <a href="README.en.md">English</a></p>

# GPT 实时降智监测（gpt-iq-watch）

**跑任务的时候，在后台一直盯着 GPT 有没有降智。** 不是开工前测一次就完，而是任务跑多久，它就跟着测多久：默认每 5 分钟一次，接近实时，降智了尽早提醒你，减少损失。

这是一个开源的 Codex skill，装在你自己的电脑上，测你自己的账号。

## 解决什么问题

长任务一跑就是几个小时，最怕的不是降智，是**中途降智了，自己根本不知道**，等发现结果不对，活已经干歪了。

- **只测一次不够**：开工前是好的，不代表半小时后还是好的。
- **手动测不现实**：没人能边干活边每隔几分钟发一次暗号，更不可能一直做题库测试。

所以让它在任务过程中持续地测：没问题不出声，有问题弹系统通知。

## 怎么测

1. **先快筛**：在后台开一个临时会话，发「叮咚鸡」，接得上「大狗叫」就算通过。最多问三轮。
2. **没过再测指纹**：三轮都接不上，才用开源项目 [Ikaleio/dubias](https://github.com/Ikaleio/dubias) 测模型指纹，看回答你的更像哪个模型。
3. **指纹也明确像别的模型，才提醒你「已降智」。**

为什么先用这个梗？因为快，一般十几秒就有结果。让它画鹈鹕太慢；每次都测指纹，又有可能触发账号风控。

这套方法来自我们自己中转站在用的降智检测，按我们自己的使用经验，有效率接近 100%。这是我们自己用下来的感受，不是公开评测数据，换个环境可能会有出入。

<img src="docs/images/zh/degraded.png" width="680" alt="三轮「叮咚鸡」都没接上，指纹更像 gpt-5.6-luna，判定已降智">

## 什么时候测，什么时候停

- **装好就是开着的，不用每次手动开。** 你开始跑任务，它就跟着测。
- **任务结束或退出 Codex，它也跟着停。** 停下后 6 分钟左右内可能还会测最后一次，之后就不测了。
- **不想测就说「暂停降智监测」**，想测再说「恢复降智监测」。

## 指纹检测要另外装东西吗

**不用你动手。** 只有「叮咚鸡」三轮都没接上，或者你说「直接查指纹」时，才会自动下载指纹工具 `lmfpd`（来自 Ikaleio/dubias）。

- **占多少空间**：第一次下载约 38MB，在 npm 缓存里占约 60MB，之后直接用，不再重复下载。
- **要不要另外登录**：不用。直接用你已经登录的 Codex，不需要别的账号或 API Key。
- **在哪里测**：在你自己的电脑上。它通过你的 Codex 问模型几道固定的测试题，再在本机把回答和样本库比对。
- **会不会上传数据**：不会上传你的对话、文件和日志。发出去的只有测试题，走的就是你平时用 Codex 的线路；结果也不交给我们或指纹工具的作者。

## 安装

需要 Codex（ChatGPT 桌面版）、[Node.js](https://nodejs.org) 22 以上和 git。支持 macOS 和 Windows。

在 Codex 里发这句话：

```text
帮我安装这个 skill 并开启：https://github.com/nature3868-create/gpt-iq-watch ，按 README 里「手动安装」的步骤做。
```

Codex 问你是否允许运行命令时，点允许。装完**新开一个会话**，说「现在测一下降智」，有结果就能用了。

<details>
<summary>手动安装</summary>

macOS：

```bash
src="$(mktemp -d)" &&
  git clone --depth 1 https://github.com/nature3868-create/gpt-iq-watch "$src/repo" &&
  mkdir -p ~/.codex/skills &&
  cp -R "$src/repo/skills/gpt-iq-watch" ~/.codex/skills/ &&
  node ~/.codex/skills/gpt-iq-watch/scripts/iqwatch.mjs install --lang zh
```

Windows（PowerShell）：

```powershell
& {
  $ErrorActionPreference = "Stop"
  $src = Join-Path $env:TEMP ([guid]::NewGuid())
  git clone --depth 1 https://github.com/nature3868-create/gpt-iq-watch $src
  if ($LASTEXITCODE) { throw "下载失败" }
  New-Item -ItemType Directory -Force "$HOME\.codex\skills" | Out-Null
  Copy-Item -Recurse -Force "$src\skills\gpt-iq-watch" "$HOME\.codex\skills\"
  node "$HOME\.codex\skills\gpt-iq-watch\scripts\iqwatch.mjs" install --lang zh
  if ($LASTEXITCODE) { throw "安装没有完成，请看上面的提示" }
}
```

</details>

<details>
<summary>想在 Codex 对话里也看到提醒？装带钩子的插件版</summary>

检测完全一样，只是多一个钩子（hook），会把提醒同时显示在 Codex 对话里。和上面的 skill 版**选一个装，不要都装**。

```bash
codex plugin marketplace add nature3868-create/gpt-iq-watch
codex plugin add gpt-iq-watch@gpt-iq-watch
```

第二条命令会打印安装路径，用它开启检测：

```bash
node "<路径>/skills/gpt-iq-watch/scripts/iqwatch.mjs" install --lang zh
```

最后到 Codex **设置 → Hooks** 信任 `gpt-iq-watch`，插件更新后可能要再点一次。找不到 `codex` 命令时，macOS 上它在 `/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex`。

</details>

## 使用

在 Codex 里直接说：

| 你说 | 作用 |
|---|---|
| 现在测一下降智 | 立刻测一次 |
| 降智监测状态 | 看是否开着、最近的结果 |
| 暂停降智监测 2 小时 / 恢复降智监测 | 暂停、恢复 |
| 降智监测改成 10 分钟一次 | 改间隔 |
| 直接查指纹 | 跳过快筛，直接测指纹 |
| 更新降智监测 / 卸载降智监测 | 更新、卸载 |

默认用你的 Codex 登录，不需要 API Key。想测自己的 OpenAI、OpenRouter 或其他兼容接口，对 Codex 说「用 API Key 检测」；Key 只在你自己的终端里输入，不要发在对话里。

## 安全

- 不上传你的对话、文件和日志，不改你的 Codex 配置。
- 全部逻辑就是[一个脚本](skills/gpt-iq-watch/scripts/iqwatch.mjs)，零依赖，可以自己看。
- 指纹工具锁定版本，只在需要时运行，拿不到你其他服务的密钥。
- 更新由你主动触发，下载后校验，失败会退回旧版。

它具体会做什么、有哪些限制，见 [SECURITY.md](SECURITY.md)。

## 使用前请知道

- **结果仅供参考。** 这只是一个开源小项目，快筛是经验方法，指纹是统计比对，都可能误判或漏判，不能当作模型真伪的证据。
- **会花额度。** 每问一轮约 7.7k token，大部分是缓存。默认间隔下连续用一小时，大约 9 万到 18 万。嫌多就调大间隔。
- **测的是你的账号，不是眼前这段对话。** 它用 Codex 配置里的模型另开会话来测，和你在对话里手动选的模型不一定相同。
- **测试情况：** macOS 真机上主要流程跑通；Windows 真机上安装、定时和卸载跑通，当前版本的完整检测还没实测；API Key 通道只用模拟接口测过；带钩子的插件版，对话里提醒的实际样子还没验证过。

## 致谢

指纹检测来自 [Ikaleio/dubias](https://github.com/Ikaleio/dubias)（MIT），也有[网页版](https://lm.ikale.io)。本项目与 OpenAI、dubias 均无隶属关系。

有问题欢迎[提 Issue](https://github.com/nature3868-create/gpt-iq-watch/issues)。[MIT](LICENSE) 许可。
