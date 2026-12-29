#!/usr/bin/env node
// 生成 / 校验 latest.json（更新清单）。用法：node tools/release.mjs        生成
//                                         node tools/release.mjs --check 校验（CI 用）
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
const FILES = ["SKILL.md", "scripts/iqwatch.mjs"];
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(`skills/gpt-iq-watch/${f}`)).digest("hex");
const version = fs.readFileSync("skills/gpt-iq-watch/scripts/iqwatch.mjs", "utf8").match(/^const VERSION = "(\d+\.\d+\.\d+)";/m)[1];
const plugin = JSON.parse(fs.readFileSync(".codex-plugin/plugin.json", "utf8")).version;
const want = { version, tag: `v${version}`, sha256: Object.fromEntries(FILES.map((f) => [f, sha(f)])) };
if (process.argv.includes("--check")) {
  const have = JSON.parse(fs.readFileSync("latest.json", "utf8"));
  const bad = [];
  if (plugin !== version) bad.push(`插件清单版本 ${plugin} ≠ 脚本版本 ${version}`);
  if (JSON.stringify(have) !== JSON.stringify(want)) bad.push("latest.json 与当前文件不一致，请运行 node tools/release.mjs");
  // 用户更新时是从标签取文件的：这个版本已经发过，内容就不能再变，要改必须升版本号
  for (const f of FILES) {
    const r = spawnSync("git", ["show", `${want.tag}:skills/gpt-iq-watch/${f}`], { maxBuffer: 1e7 });
    if (r.status !== 0 && spawnSync("git", ["rev-parse", "-q", "--verify", `refs/tags/${want.tag}`]).status === 0) bad.push(`标签 ${want.tag} 存在，但读不出里面的 ${f}`);
    if (r.status === 0 && crypto.createHash("sha256").update(r.stdout).digest("hex") !== want.sha256[f]) bad.push(`${f} 和已发布的 ${want.tag} 不同，请升版本号`);
  }
  if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
  console.log(`latest.json 正确（${version}）`);
} else {
  fs.writeFileSync("latest.json", JSON.stringify(want, null, 2) + "\n");
  console.log(`已写入 latest.json（${version}）。发布时记得打标签 ${want.tag}`);
}
