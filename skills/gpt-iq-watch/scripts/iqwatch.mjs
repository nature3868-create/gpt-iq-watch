#!/usr/bin/env node
// GPT 降智监测（gpt-iq-watch）— MIT，零依赖，单文件，需要 Node 22+
// Watches whether the GPT model behind Codex has been silently swapped or degraded. MIT, zero dependencies, Node 22+.
//
// 规则：同一会话最多连发三轮「叮咚鸡」，任意一轮答出「大狗叫」即通过；
//      三轮都没答出，才调用开源指纹检测 lmfpd（github.com/Ikaleio/dubias）确认。
// 陪跑：系统定时器每 N 分钟运行 `tick`，只有 Codex 最近在干活才检测；不用 Codex 就立刻退出。
// 提醒：系统通知；如果用户信任了插件 hook，还会在 Codex 对话里显示（hook 只显示结论，不做检测）。
//
// 命令：install | uninstall [--purge] | tick | hook | check | status [--last N] | update
//       pause [--for 2h] | resume | set [--every 5] [--channel codex|api] [--on-degraded pause|notify] [--auto-update on|off]
//       set-api --preset openai|openrouter|custom [--base-url URL] --model M [--protocol chat|responses]
//       set-key | clear-key | report        （install / set 都可加 --lang zh|en）

import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const VERSION = "0.5.4";
const REPO = "nature3868-create/gpt-iq-watch";
// 指纹工具锁定在检查过的版本，不自动追 latest。升级随本项目发版。
const LMFPD_VERSION = "0.0.1798712290505";
const PROBE = "叮咚鸡";
const PASS_RE = /大狗[^不没别未，。！？,.!?\n]{0,4}叫/; // 「大狗在叫」「大狗大狗叫叫叫」算，「大狗不会叫」不算
const MAX_ROUNDS = 3;
const MARK = "gpt-iq-watch-";
const LABEL = "com.gpt-iq-watch";
const WIN_TASK = "gpt-iq-watch";
const MIN = 60e3;
const ALERT_GAP = 30 * MIN;       // 任何两次提醒之间的最小间隔
const SUSPECT_GAP = 6 * 60 * MIN; // 「疑似」类提醒的间隔
const DEGRADED_MIN_P = 0.6;
const SAFE_MODEL = /^[A-Za-z0-9][A-Za-z0-9._:@\/-]{0,99}$/;
const UPDATE_FILES = ["SKILL.md", "scripts/iqwatch.mjs"];
const KNOWN_FILES = ["bin/iqwatch.mjs", "bin/run.vbs", "log.jsonl", "state.json", "hook.json", "config.json", "api_key", "lock", "timer.err"];
const PRESETS = {
  openai: { baseUrl: "https://api.openai.com/v1", protocol: "responses" },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", protocol: "chat" },
  custom: { baseUrl: "", protocol: "chat" },
};

const WIN = process.platform === "win32";
const HOME = os.homedir();
// Windows 会先在当前目录里找同名程序，所以系统命令一律用绝对路径
const sys = (...x) => path.join(process.env.SystemRoot || "C:\\Windows", "System32", ...x);
const POWERSHELL = sys("WindowsPowerShell", "v1.0", "powershell.exe");
const SELF = fileURLToPath(import.meta.url);
const CODEX_HOME = process.env.CODEX_HOME || path.join(HOME, ".codex");
// 定时器运行的是 <数据目录>/bin 下的固定副本；此时数据目录直接由脚本位置决定
const selfDir = path.dirname(SELF);
const DIR = process.env.IQWATCH_HOME
  || (path.basename(selfDir) === "bin" && fs.existsSync(path.join(selfDir, "..", "config.json")) ? path.dirname(selfDir) : path.join(HOME, ".gpt-iq-watch"));
const BIN = path.join(DIR, "bin", "iqwatch.mjs");
const F = { log: "log.jsonl", state: "state.json", hook: "hook.json", conf: "config.json", key: "api_key", lock: "lock" };
for (const k in F) F[k] = path.join(DIR, F[k]);
const NO_TIMER = !!process.env.IQWATCH_NO_TIMER; // 测试用：不碰系统定时器

const argv = process.argv.slice(2);
const cmd = argv[0] || "status";
const opt = (n, d) => { const i = argv.indexOf(n); return i < 0 ? d : (argv[i + 1] ?? true); };

// ---------- 语言：中文 / English。install 或 set --lang 会记住；没设过就看系统语言 ----------
const LANG = (() => {
  const pick = (v) => (/^(zh|en)$/.test(String(v)) ? String(v) : null);
  let saved = null; try { saved = JSON.parse(fs.readFileSync(F.conf, "utf8")).lang; } catch {}
  const sysLang = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale;
  return pick(opt("--lang")) || pick(saved) || (/^zh/i.test(String(sysLang)) ? "zh" : "en");
})();
const T = (zh, en) => (LANG === "zh" ? zh : en);

// ---------- 小工具 ----------
const now = () => new Date().toISOString();
const readJSON = (f, d) => { try { const v = JSON.parse(fs.readFileSync(f, "utf8")); return v && typeof v === "object" ? v : d; } catch { return d; } };
function writeAtomic(f, data, mode = 0o600) { // 先写临时文件再改名，别的进程不会读到半截
  const t = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(t, data, { mode });
  fs.renameSync(t, f);
}
const writeJSON = (f, v) => writeAtomic(f, JSON.stringify(v, null, 2));
const patchState = (p) => { const s = { ...readJSON(F.state, {}), ...p }; writeJSON(F.state, s); return s; };
const conf = () => ({ channel: "codex", everyMin: 5, pausedUntil: null, api: null, source: null, onDegraded: "notify", autoUpdate: false, ...readJSON(F.conf, {}) });
const out = (o) => console.log(typeof o === "string" ? o : JSON.stringify(o, null, 2));
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const xml = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));
const safeId = (s) => String(s ?? "").replace(/[^A-Za-z0-9._:@\/-]/g, "?").slice(0, 80);
const plain = (s, n = 500) => String(s ?? "").replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").slice(0, n);
// 模型名归一化：去掉厂商前缀、:free 之类的后缀、日期快照，再统一分隔符
const norm = (s) => String(s || "").toLowerCase().replace(/^.*\//, "").replace(/:.*$/, "").replace(/-(\d{4}-\d{2}-\d{2}|\d{8})$/, "").replace(/[._\s]/g, "-");
const normPath = (p) => { const s = String(p).replace(/^\\\\\?\\/, ""); return WIN ? s.toLowerCase() : s; };
const tmpPrefix = () => path.join(real(os.tmpdir()), MARK);
const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const newer = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const verOf = (file) => { try { return (fs.readFileSync(file, "utf8").match(/^const VERSION = "(\d+\.\d+\.\d+)";/m) || [])[1] || null; } catch { return null; } };

function initDir() {
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  if (!WIN) { try { fs.chmodSync(DIR, 0o700); } catch {} try { fs.chmodSync(F.log, 0o600); } catch {} }
}

function log(entry) {
  try {
    fs.appendFileSync(F.log, JSON.stringify({ t: now(), ...entry }) + "\n", { mode: 0o600 });
    if (fs.statSync(F.log).size > 2_000_000) writeAtomic(F.log, fs.readFileSync(F.log, "utf8").trim().split("\n").slice(-1500).join("\n") + "\n");
  } catch {}
}

function parseDur(s) {
  if (!s || s === true || s === "forever") return "forever";
  const m = String(s).match(/^(\d+(?:\.\d+)?)\s*(m|min|h|d)?$/i);
  if (!m) throw new Error(T("时长格式：30m / 2h / 1d / forever", "Duration format: 30m / 2h / 1d / forever"));
  const mult = { m: MIN, min: MIN, h: 60 * MIN, d: 1440 * MIN }[(m[2] || "m").toLowerCase()];
  return new Date(Date.now() + parseFloat(m[1]) * mult).toISOString();
}
const isPaused = (c) => c.pausedUntil === "forever" || (!!c.pausedUntil && Date.parse(c.pausedUntil) > Date.now());

function findCodex() {
  const la = process.env.LOCALAPPDATA; const winBins = [];
  if (WIN && la) { // Windows 上应用实际在用的新版放在 bin\<哈希>\ 子目录里，外层可能是没清掉的旧版：按修改时间挑最新的
    const bin = path.join(la, "OpenAI", "Codex", "bin");
    try {
      for (const d of fs.readdirSync(bin)) { const f = path.join(bin, d, "codex.exe"); try { winBins.push({ f, t: fs.statSync(f).mtimeMs }); } catch {} }
      winBins.sort((x, y) => y.t - x.t);
    } catch {}
    winBins.push({ f: path.join(bin, "codex.exe") });
  }
  const cands = [
    process.env.CODEX_BIN,
    "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex",
    "/Applications/Codex.app/Contents/Resources/codex",
    ...winBins.map((x) => x.f),
  ].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  const w = spawnSync(WIN ? sys("where.exe") : "which", [WIN ? "$PATH:codex" : "codex"], { encoding: "utf8" });
  const hit = (w.stdout || "").split(/\r?\n/).map((s) => s.trim()).find((s) => s && (!WIN || /\.exe$/i.test(s))); // Windows 上 .cmd 外壳不能直接启动
  if (hit) return hit;
  throw new Error(T("找不到 Codex 命令行，请设置环境变量 CODEX_BIN 指向 codex 可执行文件", "Codex CLI not found. Set the CODEX_BIN environment variable to the codex executable"));
}

// 用户的 Codex 走第三方线路（中转 / 自定义地址 / profile）时，探针必须带上用户配置，否则测的不是他实际用的线路
function codexConfig() {
  let t = ""; try { t = fs.readFileSync(path.join(CODEX_HOME, "config.toml"), "utf8"); } catch {}
  const top = t.split(/^\s*\[/m)[0]; // 只看顶层键
  const get = (k) => (top.match(new RegExp(`^\\s*["']?${k}["']?\\s*=\\s*(["'])(.+?)\\1`, "m")) || [])[2]; // 单双引号都认
  const provider = get("model_provider");
  const custom = (!!provider && provider !== "openai") || !!get("openai_base_url") || !!get("chatgpt_base_url") || !!get("profile") || !!process.env.OPENAI_BASE_URL;
  return { model: get("model"), custom, provider: provider || "openai", profile: !!get("profile") };
}
// 检测用的是哪个登录：只取邮箱并打码，或说明是 API Key 登录。不保存、不输出文件里的其他内容。走第三方线路时跟这个登录无关，不显示
function codexAccount() {
  if (codexConfig().custom) return null;
  try {
    const j = JSON.parse(fs.readFileSync(path.join(CODEX_HOME, "auth.json"), "utf8"));
    const mail = JSON.parse(Buffer.from(String(j.tokens?.id_token || "").split(".")[1] || "", "base64url").toString("utf8") || "{}").email;
    if (typeof mail === "string" && j.auth_mode !== "apikey") return maskMail(mail);
    return j.OPENAI_API_KEY ? T("API Key 登录", "signed in with an API key") : null;
  } catch { return null; }
}
const maskMail = (m) => { const [, a, d] = m.match(/^([^@\s]+)@([A-Za-z0-9.-]{1,80})$/) || []; return a ? `${a.slice(0, a.length > 3 ? 2 : 1)}***@${d}` : null; };

// 把 Codex / 接口的原始报错归类，说清楚是哪种失败；认不出来就直接给原文，不猜
const DEFINITE = ["quota", "login", "model"]; // 等一会儿也不会自己好的，第一次就提醒
function explain(raw, key, api) {
  const lines = String(raw || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const line = lines.filter((l) => /^(error|fatal)\b/i.test(l)).pop() || lines.pop() || ""; // Codex 把最终原因打在最后一条 ERROR 里；前面的警告可能来自别的插件，不拿来判断
  const kind = /usage.?limit|insufficient.?quota|quota.?exceeded|exceeded your current quota|out of credits|billing/i.test(line) ? "quota"
    : /too many requests|rate.?limit|\b429\b/i.test(line) ? "rate"
    : /not supported when using|model.{0,80}(does not exist|not found|not supported|not available)|requires a newer version|model_not_found/i.test(line) ? "model"
    : /not logged in|log ?in|sign in|unauthorized|\b401\b|token.{0,60}(expired|revoked|refreshed|invalid)|invalid.{0,10}api.?key/i.test(line) ? "login"
    : /disconnected|error sending request|connection|network|dns|proxy|timed? ?out|超时|fetch failed|ENOTFOUND|ECONN|\b50[234]\b/i.test(line) ? "network" : "other";
  const who = api ? null : codexAccount();
  const text = {
    quota: () => api ? T("接口返回额度不足，消息发不出去，不代表降智", "the API says the quota is used up, so nothing was tested. This does not mean GPT is degraded")
      : T(`Codex 返回额度已达上限，消息发不出去，不代表降智。可能是短时额度、周额度或这个模型的单独额度到顶，也可能登录的不是你以为的账号${who ? `（当前是 ${who}）` : ""}`, `Codex reports a usage limit, so nothing was tested. This does not mean GPT is degraded. It could be the short-term, weekly or per-model limit, or Codex may be signed in to a different account${who ? ` (now ${who})` : ""}`),
    rate: () => T("请求太频繁，被临时限制，不代表降智，稍后会自动再测", "too many requests right now. This does not mean GPT is degraded; it will retry later"),
    model: () => T("当前账号或 Codex 版本用不了这个模型", "this account or Codex version cannot use the model"),
    login: () => api ? T("API Key 无效或没有权限", "the API key is invalid or lacks permission") : T("Codex 没登录或登录已失效，请在 Codex 里重新登录", "Codex is not signed in or the sign-in expired. Sign in again in Codex"),
    network: () => T("网络或代理不通，或服务暂时出错", "network, proxy or temporary service problem"),
    other: () => api ? T("API 调用失败", "API call failed") : T("Codex 调用失败", "Codex call failed"),
  }[kind]();
  const src = plain(redact(line, key).split(HOME).join("~").replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, T("<邮箱>", "<email>")), 180);
  return { kind, error: text + (src ? T(`。原始报错：${src}`, `. Original error: ${src}`) : "") };
}

// 启动子进程；超时会连同它的子孙进程一起结束，保证不会挂住
function run(bin, args, { cwd, env, timeoutMs = 300000, verbatim = false } = {}) {
  return new Promise((resolve) => {
    let child, done = false, so = "", se = "", timer;
    const finish = (code, extra = "") => { if (done) return; done = true; clearTimeout(timer); resolve({ code, out: so, err: se + extra }); };
    try { child = spawn(bin, args, { cwd, env: env || process.env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, detached: !WIN, windowsVerbatimArguments: verbatim }); }
    catch (e) { return resolve({ code: -1, out: "", err: String(e) }); }
    timer = setTimeout(() => {
      try { if (WIN) spawnSync(sys("taskkill.exe"), ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore" }); else process.kill(-child.pid, "SIGKILL"); } catch {}
      setTimeout(() => { try { child.stdout.destroy(); child.stderr.destroy(); } catch {} finish(-2, T("\n[超时已终止]", "\n[timed out]")); }, 2000);
    }, timeoutMs);
    child.stdout.on("data", (d) => { if (so.length < 5e6) so += d; });
    child.stderr.on("data", (d) => { if (se.length < 1e6) se += d; });
    child.on("close", (code) => finish(code));
    child.on("error", (e) => finish(-1, String(e)));
  });
}

function notify(title, body) {
  if (process.env.IQWATCH_NO_NOTIFY) return;
  title = plain(title, 120); body = plain(body, 300);
  try {
    if (process.platform === "darwin") {
      const q = (s) => JSON.stringify(s); // AppleScript 字符串转义与 JSON 兼容
      spawnSync("osascript", ["-e", `display notification ${q(body)} with title ${q(title)} sound name "Glass"`], { timeout: 10000 });
    } else if (WIN) { // 文本走环境变量，不拼进命令
      const ps = "Add-Type -AssemblyName System.Windows.Forms;$n=New-Object System.Windows.Forms.NotifyIcon;$n.Icon=[System.Drawing.SystemIcons]::Warning;$n.Visible=$true;$n.ShowBalloonTip(15000,$env:IQW_T,$env:IQW_B,'Warning');Start-Sleep 16;$n.Dispose()";
      spawn(POWERSHELL, ["-NoProfile", "-NonInteractive", "-Command", ps], { windowsHide: true, detached: true, stdio: "ignore", env: { ...process.env, IQW_T: title, IQW_B: body } }).unref();
    } else spawnSync("notify-send", ["-u", "critical", title, body], { timeout: 10000 });
  } catch {}
}

// API Key 和保存它时的接口地址绑定：地址（origin）变了，旧 Key 就不再发送，必须重新 set-key
function apiKey(api) {
  try {
    const j = JSON.parse(fs.readFileSync(F.key, "utf8"));
    if (j && typeof j.key === "string" && api?.baseUrl && j.origin === new URL(api.baseUrl).origin) return j.key;
  } catch {}
  return "";
}
const anyKey = () => { try { return String(JSON.parse(fs.readFileSync(F.key, "utf8")).key || ""); } catch { return ""; } };
// 先对完整内容脱敏，再截断：顺序反过来，截成半截的 Key 就认不出来了
function routeEnvNames() { // Codex 配置里，线路通过环境变量取凭据的变量名
  let s = ""; try { s = fs.readFileSync(path.join(CODEX_HOME, "config.toml"), "utf8"); } catch {}
  const names = [...s.matchAll(/^\s*env_key\s*=\s*["']([^"']+)["']/gm)].map((m) => m[1]);
  for (const m of s.matchAll(/env_http_headers\s*=\s*\{([^}]*)\}/g)) for (const v of m[1].matchAll(/=\s*["']([^"']+)["']/g)) names.push(v[1]);
  return names;
}
const routeEnv = routeEnvNames();
const envSecrets = Object.entries(process.env).filter(([k, v]) => (/KEY|TOKEN|SECRET|PASSW|CREDENTIAL/i.test(k) || routeEnv.includes(k)) && v.length >= 8).map(([, v]) => v);
const redact = (s, key) => [key, ...envSecrets].filter(Boolean).reduce((x, k) => x.split(k).join("***"), String(s))
  .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "***").replace(/\b(sk|rk|key|sess|gh[pousr])[-_][A-Za-z0-9_-]{8,}/g, "***").replace(/Bearer\s+\S+/gi, "Bearer ***")
  .replace(/((?:api[-_]?key|token|secret|password)["']?\s*[:=]\s*["']?)[^\s"',}]{6,}/gi, "$1***");
// 交给第三方指纹工具的环境变量用白名单：只给系统运行必需的、代理和证书、npm 设置；
// Codex 通道再加上登录和线路要用的几项，以及 Codex 配置里线路用 env_key / env_http_headers 点名的变量，否则线路不通
const ENV_OK = /^(PATH|PATHEXT|HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TZ|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|APPDATA|LOCALAPPDATA|USERPROFILE|USERNAME|HOMEDRIVE|HOMEPATH|PROGRAMDATA|PROGRAMFILES.*|OS|PROCESSOR_ARCHITECTURE|NUMBER_OF_PROCESSORS|(HTTPS?|ALL|NO)_PROXY|NODE_USE_ENV_PROXY|NODE_EXTRA_CA_CERTS|SSL_CERT_(FILE|DIR)|npm_config_(cache|registry|prefix|proxy|https_proxy|noproxy|cafile))$/i;
function slimEnv(channel) {
  const named = channel === "codex" ? routeEnvNames() : [];
  const ok = (k) => ENV_OK.test(k) || (channel === "codex" && (["CODEX_HOME", "CODEX_API_KEY", "OPENAI_API_KEY", "OPENAI_BASE_URL"].includes(k) || named.includes(k)));
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => ok(k)));
}

// ---------- Codex 会话文件 ----------
function recentRollouts(sinceMs) {
  const base = path.join(CODEX_HOME, "sessions"); const res = [];
  const dirs = new Set(); // 最近 30 天的日期目录（续聊旧会话会写回原来的日期目录），前后多看一天兼容时区
  for (let off = 1; off >= -30; off--) {
    const d = new Date(Date.now() + off * 1440 * MIN);
    dirs.add(path.join(base, String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")));
  }
  for (const dir of dirs) {
    let files = []; try { files = fs.readdirSync(dir); } catch { continue; }
    for (const f of files) {
      if (!f.startsWith("rollout-") || !f.endsWith(".jsonl")) continue;
      const p = path.join(dir, f);
      try { const st = fs.lstatSync(p); if (st.isFile() && st.mtimeMs >= sinceMs) res.push(p); } catch {}
    }
  }
  return res;
}
function readHead(p) { // 会话文件的开头 4KB：工作目录、来源、线路都在这里
  const fd = fs.openSync(p, "r");
  try { const buf = Buffer.alloc(4096); return buf.subarray(0, fs.readSync(fd, buf, 0, 4096, 0)).toString("utf8"); } finally { fs.closeSync(fd); }
}
// 这个会话最近一轮用的模型：从文件末尾往回找最后一条 turn_context 记录，只取其中的 model，别的内容不保存
function rolloutModel(p) {
  const mark = '"type":"turn_context"'; let fd;
  try {
    fd = fs.openSync(p, "r"); const size = fs.fstatSync(fd).size;
    for (const want of [256e3, 4e6, 32e6]) {
      const len = Math.min(size, want), buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, size - len);
      for (let at = buf.lastIndexOf(mark); at >= 0; at = at > 0 ? buf.lastIndexOf(mark, at - 1) : -1) {
        const from = buf.lastIndexOf(10, at) + 1, to = buf.indexOf(10, at);
        if (from === 0 && len < size) break; // 这一行的开头不在读到的范围里，多读一些再找
        try { const j = JSON.parse(buf.subarray(from, to < 0 ? len : to).toString("utf8")); if (j.type === "turn_context" && SAFE_MODEL.test(String(j.payload?.model || ""))) return j.payload.model; } catch {}
      }
      if (len === size) break;
    }
  } catch {} finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
  return null;
}
// 正在跑的任务用的模型，最近有动静的排最前。不看本工具的探针和子代理，也不看走别的线路的会话（探针走的是配置里的线路）
function activeModels(windowMs) {
  const cfg = codexConfig(); const res = [];
  const list = recentRollouts(Date.now() - windowMs).map((p) => { try { return { p, t: fs.statSync(p).mtimeMs }; } catch { return null; } }).filter(Boolean).sort((a, b) => b.t - a.t);
  for (const { p } of list) {
    let head = ""; try { head = readHead(p); } catch { continue; }
    if (looksOurs(rolloutCwd(p)) || /"source":\s*\{/.test(head)) continue;
    const provider = (head.match(/"model_provider":"([^"]+)"/) || [])[1];
    if (provider && !cfg.profile && provider !== cfg.provider) continue;
    const m = rolloutModel(p); if (m && !res.includes(m)) res.push(m);
  }
  return res;
}
function rolloutCwd(p) {
  try {
    const m = readHead(p).match(/"cwd":"((?:[^"\\]|\\.)*)"/);
    return m ? JSON.parse(`"${m[1]}"`) : null;
  } catch { return null; }
}
// 路径是不是在「系统临时目录 / 本工具前缀」下
const isOurs = (cwd) => !!cwd && normPath(path.resolve(String(cwd))).startsWith(normPath(tmpPrefix())); // 先规范化，带 .. 的路径骗不过去
// 判断「是不是用户活动」：形如 …/gpt-iq-watch-XXXXXX/(probe-|fpd-codex-cli-)… 的都算本工具的探针
const looksOurs = (cwd) => !!cwd && /[\\/]gpt-iq-watch-[A-Za-z0-9]{6}[\\/](probe-|fpd-codex-cli-)[A-Za-z0-9_-]+$/.test(cwd);
const codexActive = (windowMs) => recentRollouts(Date.now() - windowMs).some((p) => !looksOurs(rolloutCwd(p)));
// 只删这一次检测（或上次崩溃的那次检测）自己建的随机临时目录里的会话，不按名字前缀猜。
// 优先用 Codex 官方的 delete（连会话索引一起清）；旧版没有这个命令，就只删文件
function cleanupSessions(sinceMs, dirs) {
  const roots = dirs.filter((d) => d && isOurs(d)).map((d) => normPath(path.resolve(d)) + path.sep);
  if (!roots.length) return;
  const within = (cwd) => looksOurs(cwd) && roots.some((r) => normPath(path.resolve(cwd)).startsWith(r));
  const mine = recentRollouts(sinceMs - 60 * MIN).filter((p) => within(rolloutCwd(p)));
  if (!mine.length) return;
  let codex = null; try { const c = findCodex(); if (codexCaps(c).includes("delete")) codex = c; } catch {}
  for (const p of mine) {
    const id = (path.basename(p).match(/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/) || [])[1];
    if (codex && id) spawnSync(codex, ["delete", "--force", id], { stdio: "ignore", timeout: 20000, windowsHide: true, env: { ...process.env, IQWATCH_INNER: "1" } });
    try { fs.rmSync(p, { force: true }); } catch {}
  }
}
// 本工具建临时目录时会在里面放一个标记文件。没有标记、名字格式不对、不在系统临时目录下的，一律不碰
const OWNER = ".gpt-iq-watch-owner";
const isOurTmp = (p) => { try { const d = path.resolve(p); return /^gpt-iq-watch-[A-Za-z0-9]{6}$/.test(path.basename(d)) && normPath(path.dirname(d)) === normPath(real(os.tmpdir())) && fs.lstatSync(d).isDirectory() && fs.lstatSync(path.join(d, OWNER)).isFile(); } catch { return false; } };
const rmTmp = (p) => { try { if (p && isOurTmp(p)) fs.rmSync(path.resolve(p), { recursive: true, force: true }); } catch {} };

// ---------- 互斥锁 ----------
let staleTmp = null; // 上次检测崩溃时留下的临时目录
function acquireLock() {
  for (let i = 0; i < 2; i++) {
    try { fs.writeFileSync(F.lock, JSON.stringify({ pid: process.pid, t: Date.now() }), { flag: "wx", mode: 0o600 }); return true; }
    catch {
      const old = readJSON(F.lock, null); let alive = false;
      if (!old) { try { if (Date.now() - fs.statSync(F.lock).mtimeMs < 10e3) return false; } catch {} } // 对方刚建好、还没写完
      if (old?.pid) { try { process.kill(old.pid, 0); alive = true; } catch (e) { alive = e.code === "EPERM"; } }
      if (alive && Date.now() - (old.t || 0) < 30 * MIN) return false; // 一次检测最长约 19 分钟
      staleTmp = old?.tmp && isOurTmp(old.tmp) ? old.tmp : null; rmTmp(staleTmp);
      try { fs.rmSync(F.lock, { force: true }); } catch {}
    }
  }
  return false;
}
const releaseLock = () => { if (readJSON(F.lock, null)?.pid === process.pid) { try { fs.rmSync(F.lock, { force: true }); } catch {} } };

// ---------- 探针：Codex 通道 ----------
// 不同版本的 Codex 支持的参数不一样：先问一次（按可执行文件缓存），只用它认识的可选参数
function codexCaps(codex) {
  let key = codex; try { key += ":" + fs.statSync(codex).mtimeMs; } catch {}
  const st = readJSON(F.state, {});
  if (st.caps?.v === 2 && st.caps.key === key && Array.isArray(st.caps.flags)) return st.caps.flags;
  const help = (a) => spawnSync(codex, a, { encoding: "utf8", timeout: 15000, windowsHide: true }).stdout || "";
  const h = help(["exec", "--help"]);
  const flags = ["--ignore-user-config", "--no-read-memories", "--no-subagents"].filter((f) => h.includes(f));
  if (/^\s+delete\s/m.test(help(["--help"])) && help(["delete", "--help"]).includes("--force")) flags.push("delete");
  if (h) patchState({ caps: { v: 2, key, flags } });
  return flags;
}
async function probeCodex(model, tmp, maxRounds = MAX_ROUNDS) {
  const codex = findCodex();
  const cfg = codexConfig();
  const cwd = fs.mkdtempSync(path.join(tmp, "probe-"));
  const outFile = path.join(cwd, "reply.txt");
  const env = { ...process.env, IQWATCH_INNER: "1" };
  const caps = codexCaps(codex);
  // 推理强度用 -c 写法：新旧版本的 Codex 都认（旧版没有 --effort）
  const pre = ["--skip-git-repo-check", ...(cfg.custom || !caps.includes("--ignore-user-config") ? [] : ["--ignore-user-config"])];
  const post = ["-c", "model_reasoning_effort=high", "-c", "sandbox_mode=read-only", "-o", outFile]; // resume 没有 -s 参数，用 -c 让每一轮都是只读沙箱
  const base = () => [...pre, ...(model ? ["-m", model] : []), ...post]; // 用户没指定模型时不替他选，用 Codex 自己的默认模型
  const rounds = []; let sid = null;
  for (let i = 1; i <= maxRounds; i++) {
    try { fs.rmSync(outFile); } catch {}
    const args = i === 1
      ? ["exec", ...base(), ...caps.filter((f) => f.startsWith("--no-")), "-s", "read-only", "-C", cwd, PROBE]
      : ["exec", "resume", sid, ...base(), PROBE];
    const r = await run(codex, args, { cwd, env, timeoutMs: 180000 });
    if (i === 1) {
      // 会话 ID 和实际模型只从 Codex 自己打印的信息头里取（stderr 开头两条横线之间），不看模型的回复
      const head = r.err.split(/^-{8,}\s*$/m)[1] || "";
      sid = (head.match(/^session id:\s*([0-9a-f-]{20,64})\s*$/m) || [])[1];
      const used = (head.match(/^model:\s*(\S+)\s*$/m) || [])[1];
      if (!model && used && SAFE_MODEL.test(used)) model = used;
    }
    let reply = ""; try { reply = fs.readFileSync(outFile, "utf8").trim(); } catch {}
    const ok = PASS_RE.test(reply);
    rounds.push({ round: i, reply: plain(redact(reply, anyKey()), 200), ok, ...(r.code ? { exit: r.code, err: plain(redact(r.err || r.out, anyKey()).slice(-300), 300) } : {}) });
    if (ok) return { pass: true, rounds, model };
    if (!sid || (r.code && !reply)) return { pass: false, ...explain(r.err || r.out, anyKey()), rounds, model };
  }
  return { pass: false, rounds, model };
}

// ---------- 探针：API 通道（OpenAI 兼容） ----------
function checkApi(api) { // 校验并返回规范化后的地址
  if (!api?.baseUrl || !api?.model) throw new Error(T("API 通道未配置，请先 set-api", "API channel is not configured. Run set-api first"));
  let u; try { u = new URL(api.baseUrl); } catch { throw new Error(T("base-url 不是合法地址", "base-url is not a valid URL")); }
  const local = u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !local) throw new Error(T("只接受 https:// 地址（本机测试可用 http://localhost）", "Only https:// URLs are accepted (http://localhost is allowed for local testing)"));
  if (u.username || u.password || u.search || u.hash) throw new Error(T("base-url 里不要带账号、参数或 #", "base-url must not contain credentials, a query string or #"));
  if (!SAFE_MODEL.test(api.model)) throw new Error(T("模型名只能包含字母、数字和 . _ : @ / -", "Model names may only contain letters, digits and . _ : @ / -"));
  const p = u.pathname.replace(/\/+$/, "");
  return u.origin + (p === "" ? "/v1" : p);
}

async function readCapped(r, max = 2_000_000) { // 限制响应体大小，防止恶意接口撑爆内存
  const reader = r.body?.getReader(); if (!reader) return "";
  const chunks = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    n += value.length;
    if (n > max) { try { await reader.cancel(); } catch {} throw new Error(T("响应过大", "Response too large")); }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function apiCall(api, key, history) {
  const url = api.baseUrl + (api.protocol === "responses" ? "/responses" : "/chat/completions");
  const effort = "high";
  const body = api.protocol === "responses"
    ? { model: api.model, input: history, store: false, reasoning: { effort } }
    : { model: api.model, messages: history, ...(api.preset === "openrouter" ? { reasoning: { effort } } : { reasoning_effort: effort }) };
  const go = async (b) => {
    const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 120000);
    try {
      // redirect: "error" —— 不跟随跳转，避免把 Key 带到别的域名
      const r = await fetch(url, { method: "POST", redirect: "error", signal: ac.signal, headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify(b) });
      const txt = await readCapped(r); let j = null; try { j = JSON.parse(txt); } catch {}
      return { status: r.status, j, txt };
    } finally { clearTimeout(t); }
  };
  let r = await go(body);
  if (r.status === 400 && /reason/i.test(r.txt)) { // 有的接口不认推理强度参数，去掉再试一次
    delete body.reasoning; delete body.reasoning_effort; r = await go(body);
  }
  if (r.status >= 400 || !r.j) throw new Error(`HTTP ${r.status}：${redact(r.txt, key).slice(0, 200)}`);
  if (api.protocol === "responses") {
    if (typeof r.j.output_text === "string") return r.j.output_text;
    return (Array.isArray(r.j.output) ? r.j.output : []).flatMap((o) => o?.content || []).filter((c) => c?.type === "output_text").map((c) => String(c.text ?? "")).join("");
  }
  return String(r.j.choices?.[0]?.message?.content ?? "");
}

async function probeApi(api) {
  try { checkApi(api); } catch (e) { return { pass: false, error: e.message, rounds: [] }; }
  const key = apiKey(api);
  if (!key) return { pass: false, error: T("没有可用的 API Key（没设置，或接口地址变了）。请在自己的终端运行 set-key", "No usable API key (not set, or the endpoint changed). Run set-key in your own terminal"), rounds: [] };
  const history = []; const rounds = [];
  for (let i = 1; i <= MAX_ROUNDS; i++) {
    history.push({ role: "user", content: PROBE });
    let reply = "";
    try { reply = (await apiCall(api, key, history)).trim(); }
    catch (e) { rounds.push({ round: i, reply: "", ok: false, err: plain(redact(e.message, key), 300) }); return { pass: false, ...explain(e.message, key, true), rounds }; }
    history.push({ role: "assistant", content: reply });
    const ok = PASS_RE.test(reply);
    rounds.push({ round: i, reply: plain(redact(reply, key), 200), ok });
    if (ok) return { pass: true, rounds };
  }
  return { pass: false, rounds };
}

// ---------- 指纹确认（只在探针三轮都没过时才跑） ----------
async function fingerprint(c, model, tmp) {
  const key = c.channel === "api" ? apiKey(c.api) : anyKey();
  const env = { ...slimEnv(c.channel), TMPDIR: tmp, TMP: tmp, TEMP: tmp, IQWATCH_INNER: "1", npm_config_ignore_scripts: "true", npm_config_update_notifier: "false", npm_config_fund: "false", npm_config_audit: "false" };
  let args;
  if (c.channel === "api") {
    env.API_KEY = key; // 走环境变量传给 lmfpd，不出现在进程参数里
    args = ["-b", c.api.baseUrl, "-m", c.api.model, "-a", c.api.protocol === "responses" ? "responses" : "cc"];
  } else {
    args = ["--codex-cli-path", findCodex(), "--no-codex-strict-config", "-m", model];
  }
  const full = ["-y", `lmfpd@${LMFPD_VERSION}`, ...args, "-e", "low", "--json", "--no-update-check"];
  let r;
  if (WIN) { // .cmd 必须经 cmd.exe，整条命令原样传递；参数都校验过，再兜底拒绝引号和特殊字符
    if (full.some((a) => /["%^&|<>!\r\n]/.test(a))) return { error: T("参数里有不安全字符，已拒绝运行指纹检测", "Unsafe characters in arguments; fingerprint check refused") };
    r = await run(sys("cmd.exe"), ["/d", "/s", "/c", `"npx.cmd ${full.map((a) => `"${a}"`).join(" ")}"`], { cwd: tmp, env, timeoutMs: 600000, verbatim: true });
  } else r = await run("npx", full, { cwd: tmp, env, timeoutMs: 600000 });
  let rep; try { rep = JSON.parse(r.out); } catch { return { error: plain(redact(`${T("指纹检测没跑成", "Fingerprint check did not run")}（exit ${r.code}）：${redact(r.err || r.out, key).slice(-200)}`, key), 300) }; }
  const a = rep?.analysis || {};
  const results = Array.isArray(a.results) ? a.results : []; const isP = (x) => typeof x === "number" && x >= 0 && x <= 1;
  const prediction = safeId(a.prediction);
  if (!prediction) return { error: T("指纹检测没有给出结果", "The fingerprint check returned no result") };
  return {
    prediction,
    probability: isP(a.probability) ? +a.probability.toFixed(3) : null,
    top: results.slice(0, 3).map((x) => ({ model: safeId(x?.model), p: isP(x?.probability) ? +x.probability.toFixed(3) : null })),
    // 证据够不够：三条样本都有效、置信度经过校准且够高（用没取整的原始值比）、当前模型本身在样本库里
    strong: a.probability_status === "reference_calibrated" && Number.isInteger(a.used_outputs) && a.used_outputs >= 3 && isP(a.probability) && a.probability >= DEGRADED_MIN_P && results.some((x) => norm(x?.model) === norm(model)) && !a.replay, // 疑似重放的旧回复不算证据
  };
}

// 证据不够时两边都不下结论：既不说「已降智」，也不说「没降智」
function classify(fp, model) {
  if (fp.error) return "suspect";
  if (!fp.strong) return "inconclusive";
  return norm(fp.prediction) === norm(model) ? "probe-miss" : "degraded";
}

// 给人看的一句话结论。由脚本写死，避免模型转述时夸大或吓到人
function summarize({ verdict, model, rounds, fingerprint: fp, error, fpOnly }) {
  const pct = (p) => { const n = Math.round(p * 1000) / 10; return typeof p === "number" ? T(`（${n}%）`, ` (${n}%)`) : ""; };
  if (fpOnly && verdict !== "error") return {
    "probe-miss": () => T(`没有降智：指纹最像的就是 ${model}${pct(fp?.probability)}。`, `Not degraded: the fingerprint best matches ${model}${pct(fp?.probability)}.`),
    inconclusive: () => T(`还不能下结论：指纹最像 ${fp?.prediction}${pct(fp?.probability)}，但证据不够。过一会儿再测一次。`, `Inconclusive: the fingerprint is closest to ${fp?.prediction}${pct(fp?.probability)}, but the evidence is weak. Try again later.`),
    degraded: () => T(`已降智：指纹显示回答你的更像 ${fp?.prediction}${pct(fp?.probability)}，不是 ${model}。`, `Degraded: the fingerprint looks like ${fp?.prediction}${pct(fp?.probability)}, not ${model}.`),
    suspect: () => T("指纹没测成：", "Fingerprint check failed: ") + (fp?.error || T("未知错误", "unknown error")),
  }[verdict]();
  return {
    ok: () => T(`没有降智：第 ${rounds.length} 轮${rounds.length === 1 ? "就" : ""}答出了「大狗叫」。`, `Not degraded: gave the expected reply (大狗叫) in round ${rounds.length}.`),
    "probe-miss": () => T(`没有降智：三轮都没接住「叮咚鸡」这个梗，但指纹最像的就是 ${model}${pct(fp?.probability)}。`, `Not degraded: it missed the 叮咚鸡 prompt three times, but the fingerprint best matches ${model}${pct(fp?.probability)}.`),
    inconclusive: () => T(`还不能下结论：三轮都没答出「大狗叫」，指纹最像 ${fp?.prediction}${pct(fp?.probability)}，但证据不够。过一会儿再测一次。`, `Inconclusive: it never gave the expected reply (大狗叫) in three rounds, and the fingerprint is closest to ${fp?.prediction}${pct(fp?.probability)}, but the evidence is weak. Try again later.`),
    degraded: () => T(`已降智：三轮都没答出「大狗叫」，指纹显示回答你的更像 ${fp?.prediction}${pct(fp?.probability)}，不是 ${model}。`, `Degraded: it never gave the expected reply (大狗叫) in three rounds, and the fingerprint looks like ${fp?.prediction}${pct(fp?.probability)}, not ${model}.`),
    suspect: () => T("疑似降智，还没确认：三轮都没答出「大狗叫」，指纹检测又没跑成。", "Possibly degraded, not confirmed: it never gave the expected reply (大狗叫) in three rounds, and the fingerprint check failed to run."),
    error: () => T("这次没测成：", "This check failed: ") + (error || T("未知错误", "unknown error")),
  }[verdict]();
}

// ---------- 一次完整检测 ----------
async function check() {
  if (!acquireLock()) return { skipped: T("上一次检测还在跑", "the previous check is still running") };
  const started = Date.now(); const c = conf(); const key = anyKey();
  const fpOnly = argv.includes("--fingerprint"); // 用户要求直接查指纹：跳过「叮咚鸡」，结果当场告诉他，不另外弹提醒
  const msg = (e) => plain(redact(String(e?.message || e), key), 300);
  const account = c.channel === "codex" ? codexAccount() : null;
  let tmp = null, rec, patch = {}; const route = readJSON(F.state, {}).route || 0;
  try {
    const prev = patchState({ lastRun: new Date(started).toISOString(), fp: undefined });
    let model = null, p, fp = null, verdict;
    try { // 这里的任何异常（找不到 Codex、模型名不合法、临时目录建不了……）都算一次「检测失败」，会计数和提醒
      tmp = real(fs.mkdtempSync(tmpPrefix())); fs.writeFileSync(path.join(tmp, OWNER), "", { flag: "wx" });
      writeJSON(F.lock, { pid: process.pid, t: started, tmp });
      model = c.channel === "api" ? c.api?.model : (opt("--model") || activeModels((c.everyMin + 1) * MIN)[0] || codexConfig().model || null); // 优先测正在跑的任务所用的模型
      if (model != null && !SAFE_MODEL.test(String(model))) { const bad = plain(model, 40); model = null; throw new Error(T("模型名不合法：", "Invalid model name: ") + bad); }
      if (fpOnly) { if (c.channel === "api") { checkApi(c.api); if (!apiKey(c.api)) throw new Error(T("没有可用的 API Key，请在自己的终端运行 set-key", "No usable API key. Run set-key in your own terminal")); } p = { pass: false, rounds: [] };
        if (!model) { const q = await probeCodex(null, tmp, 1); model = q.model; if (q.error) p = { ...q, rounds: [] }; } } // 配置里没写模型：发一句话，从 Codex 的信息头里读出实际用的是哪个
      else p = c.channel === "api" ? await probeApi(c.api) : await probeCodex(model, tmp);
    } catch (e) { p = { pass: false, error: msg(e), rounds: [] }; }
    model = p.model || model || T("默认模型", "default model");
    if (p.pass) verdict = "ok";
    else if (p.error) verdict = "error";
    else {
      if (!SAFE_MODEL.test(model)) fp = { error: T("没能确定当前用的是哪个模型，无法查指纹。可以加 --model 指定，例如 --model gpt-6.3-astra", "Could not tell which model is in use, so no fingerprint check was made. Add --model, e.g. --model gpt-6.3-astra") };
      else { try { fp = await fingerprint(c, model, tmp); } catch (e) { fp = { error: msg(e) }; } } // 每次都现场测，不用旧结果
      verdict = classify(fp, model);
    }
    rec = { v: VERSION, ...(fpOnly ? { fpOnly: true } : {}), channel: c.channel, ...(account ? { account } : {}), model, verdict, rounds: p.rounds, ...(p.error ? { error: p.error, errorKind: p.kind || "other" } : {}), ...(fp ? { fingerprint: fp } : {}), secs: Math.round((Date.now() - started) / 1000) };
    rec.summary = summarize(rec); log(rec);
    patch.last = { at: now(), ...(account ? { account } : {}), model, verdict, summary: rec.summary };
    decideAlert({ prev, patch, verdict, model, fp, error: p.error, kind: p.kind, silent: fpOnly || (readJSON(F.state, {}).route || 0) !== route });
  } catch (e) {
    rec = { v: VERSION, verdict: "error", error: msg(e), summary: T("这次没测成：", "This check failed: ") + msg(e) }; log(rec);
  } finally {
    try { if ((readJSON(F.state, {}).route || 0) === route) patchState(patch); } catch {} // 检测期间换了线路，这次的结论就不算数了
    try { if (c.channel === "codex") cleanupSessions(started, [tmp, staleTmp]); } catch {}
    rmTmp(tmp);
    releaseLock();
  }
  return rec;
}

// 提醒规则：任何两次提醒至少隔 30 分钟；「疑似」6 小时一次；「没在工作」：额度到顶、没登录、模型用不了，第一次就提醒，其他连续失败 3 次才提醒，之后一天一次；
// 「恢复正常」只在提醒过降智之后、连续两次通过才发。每类提醒各记各的时间，不会因为结果来回跳而刷屏。
function decideAlert({ prev, patch, verdict, model, fp, error, kind, silent }) { // silent：用户当场在看结果，只更新状态、撤掉矛盾的旧提醒，不另外弹
  const sent = { ...(prev.sent && typeof prev.sent === "object" ? prev.sent : {}) };
  const since = (k) => Date.now() - (Number(sent[k]) || 0);
  const quiet = silent || Math.min(...["degraded", "suspect", "recovered", "error"].map(since)) < ALERT_GAP;
  const raise = (kind, title, body) => {
    notify(title, body); sent[kind] = Date.now();
    patch.sent = sent; patch.alert = { at: Date.now(), kind, model: model || null, text: `${title}${T("：", ": ")}${body}` };
  };
  if (verdict === "error") {
    patch.okStreak = 0; if (prev.alert?.kind === "recovered") patch.alert = null; // 失败会打断「连续两次通过」，「恢复正常」也不再适用
    if (silent) return;
    patch.errCount = (prev.errCount || 0) + 1;
    if ((patch.errCount >= 3 || DEFINITE.includes(kind)) && !quiet && (!prev.errAlerted || since("error") > 1440 * MIN)) {
      raise("error", T("降智监测没在工作", "GPT IQ Watch is not working"), (patch.errCount > 1 ? T(`连续 ${patch.errCount} 次没测成：`, `${patch.errCount} checks failed in a row: `) : T("这次没测成：", "This check failed: ")) + plain(error || T("未知错误", "unknown error"), 220)); patch.errAlerted = true;
    }
    return;
  }
  Object.assign(patch, { verdict, model, at: now(), errCount: 0, errAlerted: false, okStreak: silent && (verdict === "probe-miss" || verdict === "ok") ? prev.okStreak || 0 : verdict === "ok" ? (prev.model === model ? prev.okStreak || 0 : 0) + 1 : 0 });
  // 和最新结论矛盾的旧提醒先撤掉，免得新会话里还显示它；要不要发新提醒，下面再单独判断
  const old = prev.alert?.kind, good = verdict === "ok" || verdict === "probe-miss", bad = verdict === "degraded" || verdict === "suspect";
  if (old === "error" || (good && old && old !== "recovered" && (!prev.alert.model || prev.alert.model === model)) || (!good && old === "recovered")) patch.alert = null;
  if (verdict === "degraded") {
    if (!quiet) { raise("degraded", T(`⚠️ ${model} 已降智`, `⚠️ ${model} looks degraded`), T(`三轮「叮咚鸡」都没答出「大狗叫」，指纹像 ${fp.prediction}（${Math.round((fp.probability || 0) * 100)}%），不是 ${model}。说「暂停降智监测」可以停掉提醒。`, `Missed the cue 3 times. Fingerprint looks like ${fp.prediction} (${Math.round((fp.probability || 0) * 100)}%), not ${model}. Say "pause IQ watch" to mute.`)); patch.tellRecovery = true; patch.tellModel = model; }
  } else if (bad) {
    if (!quiet && since("suspect") > SUSPECT_GAP) { raise("suspect", T(`⚠️ ${model} 疑似降智`, `⚠️ ${model} may be degraded`), T("三轮「叮咚鸡」都没答出「大狗叫」，但指纹检测没跑成，无法确认。说「降智监测状态」看详情。", "Missed the cue 3 times, but the fingerprint check failed to run, so this is unconfirmed. Say \"IQ watch status\" for details.")); patch.tellRecovery = true; patch.tellModel = model; }
  } else if (prev.tellRecovery && (!prev.tellModel || prev.tellModel === model) && patch.okStreak >= 2 && !quiet) {
    raise("recovered", T(`✅ ${model} 恢复正常`, `✅ ${model} is back to normal`), T("「叮咚鸡」又能答出「大狗叫」了。", "It answers the cue correctly again.")); patch.tellRecovery = false;
  }
}
// 用户开了「降智自动暂停」，并且最近 6 小时内确认过降智，才返回那条提醒。API 通道测的不是 Codex 任务在用的线路，不拦
const pauseAlert = (c, st) => (c.onDegraded === "pause" && c.channel === "codex" && !isPaused(c) && st.alert?.kind === "degraded" && Date.now() - st.alert.at < 6 * 60 * MIN ? st.alert : null);
const pauseText = (a) => T(`降智监测：${a.model || "当前模型"} 已降智，用户设置了自动暂停。请停下当前任务，不要再调用任何工具，也不要换别的办法继续；告诉用户做到了哪一步、还剩什么，等用户说「继续」再接着做。`, `GPT IQ Watch: ${a.model || "the current model"} looks degraded and the user turned on auto-pause. Stop the current task, do not call any more tools or look for another way to continue. Tell the user what is done and what is left, and wait until they say "continue".`);
// 换了检测线路，之前的提醒状态不再适用
const resetVerdict = () => patchState({ route: (Number(readJSON(F.state, {}).route) || 0) + 1, last: null, verdict: null, model: null, at: null, alert: null, tellRecovery: false, tellModel: null, okStreak: 0, errCount: 0, errAlerted: false });

// ---------- 定时器（macOS launchd / Windows 任务计划） ----------
function timerInstalled() {
  if (NO_TIMER) return false;
  if (process.platform === "darwin") return spawnSync("launchctl", ["print", `gui/${process.getuid()}/${LABEL}`], { stdio: "ignore" }).status === 0;
  if (WIN) return spawnSync(sys("schtasks.exe"), ["/Query", "/TN", WIN_TASK], { stdio: "ignore" }).status === 0;
  return false;
}
function stableNode() { // Homebrew 的 node 真实路径带版本号，升级后会失效；优先用 PATH 里那个不变的入口
  if (WIN) return process.execPath;
  try {
    const w = (spawnSync("which", ["node"], { encoding: "utf8" }).stdout || "").split("\n")[0].trim();
    if (w && real(w) === real(process.execPath)) return w;
  } catch {}
  return process.execPath;
}
function registerTimer(everyMin) {
  if (NO_TIMER) return;
  const node = stableNode();
  if (process.platform === "darwin") {
    const plist = path.join(HOME, "Library", "LaunchAgents", `${LABEL}.plist`);
    const envPath = [...new Set([path.dirname(node), "/usr/local/bin", "/opt/homebrew/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"])].join(":");
    const proxy = ["HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "NO_PROXY"].flatMap((k) => [k, k.toLowerCase()]).filter((k) => process.env[k]);
    const envs = { ...(proxy.length ? { NODE_USE_ENV_PROXY: "1" } : {}) }; // 定时器看不到终端里的环境变量：把影响线路的带过去，否则测的不是用户实际用的线路
    for (const k of ["npm_config_cache", "CODEX_BIN", "CODEX_HOME", "OPENAI_BASE_URL", ...proxy]) if (process.env[k]) envs[k] = process.env[k];
    const pass = Object.keys(envs).map((k) => `<key>${k}</key><string>${xml(envs[k])}</string>`).join("");
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${LABEL}</string>
<key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(BIN)}</string><string>tick</string></array>
<key>StartInterval</key><integer>${everyMin * 60}</integer>
<key>RunAtLoad</key><true/>
<key>ProcessType</key><string>Background</string>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(envPath)}</string>${pass}</dict>
<key>StandardOutPath</key><string>/dev/null</string>
<key>StandardErrorPath</key><string>${xml(path.join(DIR, "timer.err"))}</string>
</dict></plist>
`;
    fs.mkdirSync(path.dirname(plist), { recursive: true });
    spawnSync("launchctl", ["bootout", `gui/${process.getuid()}/${LABEL}`], { stdio: "ignore" });
    fs.rmSync(plist, { force: true }); fs.writeFileSync(plist, body, { mode: 0o600 }); // 代理地址里可能带账号，仅本人可读
    const r = spawnSync("launchctl", ["bootstrap", `gui/${process.getuid()}`, plist], { encoding: "utf8" });
    if (r.error || r.status !== 0) throw new Error(T("launchctl 注册失败：", "launchctl registration failed: ") + (r.error?.message || r.stderr || r.stdout));
  } else if (WIN) {
    // 用 .vbs 隐藏窗口启动，否则每次都会闪一下黑框。UTF-16LE + BOM，路径里有中文也不会乱码
    const vbs = path.join(DIR, "bin", "run.vbs"); const q = (s) => `""${String(s).replace(/"/g, '""""')}""`;
    fs.writeFileSync(vbs, "\ufeff" + `CreateObject("WScript.Shell").Run "${q(node)} ${q(BIN)} tick", 0, False\r\n`, "utf16le");
    const r = spawnSync(sys("schtasks.exe"), ["/Create", "/F", "/SC", "MINUTE", "/MO", String(everyMin), "/TN", WIN_TASK, "/TR", `${sys("wscript.exe")} "${vbs}"`], { encoding: "utf8" });
    if (r.error || r.status !== 0) throw new Error(T("计划任务创建失败：", "Could not create the scheduled task: ") + (r.error?.message || r.stderr || r.stdout));
    // 默认「只在接电源时运行」，笔记本用电池就不跑了；改掉（失败不影响使用）
    spawnSync(POWERSHELL, ["-NoProfile", "-NonInteractive", "-Command", `$s=New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 30); Set-ScheduledTask -TaskName '${WIN_TASK}' -Settings $s | Out-Null`], { stdio: "ignore", timeout: 30000, windowsHide: true });
  } else throw new Error(T(`自动定时目前只支持 macOS 和 Windows。Linux 可用 cron 每 5 分钟运行：node ${BIN} tick`, `Automatic scheduling supports macOS and Windows only. On Linux, run this every 5 minutes with cron: node ${BIN} tick`));
}
function removeTimer() {
  if (NO_TIMER) return;
  if (process.platform === "darwin") {
    fs.rmSync(path.join(HOME, "Library", "LaunchAgents", `${LABEL}.plist`), { force: true });
    spawnSync("launchctl", ["bootout", `gui/${process.getuid()}/${LABEL}`], { stdio: "ignore" }); // 必须最后做：如果是定时任务自己在调用，这一步会结束当前进程
  } else if (WIN) spawnSync(sys("schtasks.exe"), ["/Delete", "/F", "/TN", WIN_TASK], { stdio: "ignore" });
}
function removeFiles(list) {
  for (const f of list) { try { fs.rmSync(path.join(DIR, f), { force: true }); } catch {} }
  for (const d of [path.join(DIR, "bin"), ...(list === KNOWN_FILES ? [DIR] : [])]) { try { fs.rmdirSync(d); } catch {} } // 只删空目录
}

// ---------- 安装来源（skill 文件夹或插件缓存）与同步 ----------
function detectSource() {
  const m = SELF.match(/^(.*[\\/]plugins[\\/]cache)[\\/]([^\\/]+[\\/][^\\/]+)[\\/][^\\/]+[\\/]skills[\\/]gpt-iq-watch[\\/]scripts[\\/]iqwatch\.mjs$/);
  if (m) return { kind: "plugin", root: path.join(m[1], m[2]), anchor: m[1] };
  const dir = path.dirname(selfDir);
  if (path.basename(selfDir) === "scripts" && fs.existsSync(path.join(dir, "SKILL.md"))) return { kind: "skill", dir, anchor: path.dirname(dir) };
  return null;
}
function sourceScript(src) { // 来源里版本最高的脚本
  if (src.kind === "skill") { const f = path.join(src.dir, "scripts", "iqwatch.mjs"); const v = verOf(f); return v ? { f, v } : null; }
  let best = null;
  try { for (const d of fs.readdirSync(src.root)) { const f = path.join(src.root, d, "skills", "gpt-iq-watch", "scripts", "iqwatch.mjs"); const v = verOf(f); if (v && (!best || newer(v, best.v))) best = { f, v }; } } catch {}
  return best;
}
// 只有「确实不存在」才算被卸载：权限错误、外置盘没挂载、软链接指向的盘不在，都不算
function sourceGone(src) {
  let d = src.kind === "skill" ? src.dir : src.root;
  try { fs.lstatSync(d); return false; } catch (e) { if (e.code !== "ENOENT") return false; }
  for (d = path.dirname(d); d !== path.dirname(d); d = path.dirname(d)) { // 往上找第一个还在的目录
    try { fs.lstatSync(d); } catch (e) { if (e.code === "ENOENT") continue; return false; }
    if (![src.anchor, HOME].some((a) => d === a || d.startsWith(a + path.sep))) return false;
    try { fs.readdirSync(d); return true; } catch { return false; }
  }
  return false;
}
function assertWhole(buf, file) { // 只查语法不够：在语句边界被截断的文件语法也是对的，所以还要看最后一行的结尾标记
  if (!buf.toString("utf8").trimEnd().endsWith("// END gpt-iq-watch") || spawnSync(process.execPath, ["--check", file], { stdio: "ignore", timeout: 20000, windowsHide: true }).status !== 0) throw new Error(T("脚本文件不完整，已拒绝使用", "Refused: the script file is incomplete"));
}
function syncBin(from, want = null) { // want：更新时传入清单里的 SHA-256，读到的必须就是刚校验过的那份。换掉定时器副本之前：确认文件和所在文件夹属于本人、别人（含同组）不能改、内容完整
  const fd = fs.openSync(from, "r"); let buf;
  try {
    const st = fs.fstatSync(fd);
    const loose = (x) => x.uid !== process.getuid() || (x.mode & 0o022);
    const dirs = []; for (let d = path.dirname(real(from)); d !== path.dirname(d) && d !== real(HOME) && dirs.length < 8; d = path.dirname(d)) dirs.push(d);
    const inHome = real(from).startsWith(real(HOME) + path.sep); // 在用户目录里就一路查到用户目录；在外置盘等位置，查到 skill 文件夹
    if (!WIN && (loose(st) || dirs.slice(0, inHome ? 8 : 2).some((d) => loose(fs.statSync(d))))) throw new Error(T("脚本文件（或它所在的文件夹）不属于当前用户，或其他人可以修改它，已拒绝使用。确认来源没问题后，可以用 chmod -R go-w 收紧 skill 文件夹的权限", "Refused: the script or its folder is not owned by you, or others can modify it. If you trust the source, tighten the skill folder with chmod -R go-w"));
    buf = fs.readFileSync(fd);
  } finally { fs.closeSync(fd); }
  if (want && sha256(buf) !== want) throw new Error(T("脚本内容和刚校验过的不一致，已拒绝使用", "Refused: the script changed after it was verified"));
  fs.mkdirSync(path.dirname(BIN), { recursive: true, mode: 0o700 });
  const t = path.join(path.dirname(BIN), `new-${process.pid}.mjs`);
  try {
    fs.writeFileSync(t, buf, { mode: 0o600 });
    assertWhole(buf, t);
    fs.renameSync(t, BIN);
  } finally { fs.rmSync(t, { force: true }); }
}

// 定时器副本的自我维护：skill/插件被卸载了就撤掉定时器；用户升级了 skill/插件就同步新脚本
function selfMaintain() {
  if (real(SELF) !== real(BIN)) return true;
  const src = conf().source; if (!src) return true;
  const st = readJSON(F.state, {});
  if (sourceGone(src)) {
    const miss = (st.sourceMissing || 0) + 1;
    if (miss >= 3) {
      removeFiles(["bin/iqwatch.mjs", "bin/run.vbs"]);
      log({ event: "auto-uninstall", reason: "skill/插件已被移除" });
      patchState({ sourceMissing: 0 });
      notify(T("降智监测已停止", "GPT IQ Watch stopped"), T("检测到 skill/插件已被移除，定时检测已自动撤掉。", "The skill/plugin was removed, so the scheduled check has been removed too."));
      removeTimer(); return false; // 放最后：macOS 上撤掉自己的定时项会立刻结束本进程
    }
    patchState({ sourceMissing: miss }); return false;
  }
  if (st.sourceMissing) patchState({ sourceMissing: 0 });
  // Windows 上没法可靠确认「别人不能改这个文件」，所以不自动同步，升级后由用户自己重新 install
  try { const best = WIN ? null : sourceScript(src); if (best && newer(best.v, VERSION)) { syncBin(best.f); log({ event: "sync", from: VERSION, to: best.v }); } }
  catch (e) { log({ event: "sync-error", error: plain(e.message || e, 200) }); }
  return true;
}

// ---------- 更新 ----------
const updateBase = () => { const t = process.env.IQWATCH_UPDATE_BASE; return t && /^http:\/\/127\.0\.0\.1:\d+$/.test(t) ? t : `https://raw.githubusercontent.com/${REPO}`; }; // 覆盖只允许本机回环（测试用）
async function fetchBuf(url, max = 1_000_000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ac.signal, redirect: "error" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return Buffer.from(await readCapped(r, max), "utf8");
  } finally { clearTimeout(t); }
}
async function latestManifest() {
  const j = JSON.parse((await fetchBuf(`${updateBase()}/main/latest.json`, 20000)).toString("utf8"));
  if (!/^\d+\.\d+\.\d+$/.test(String(j?.version)) || !/^v\d+\.\d+\.\d+$/.test(String(j?.tag))) throw new Error(T("版本清单格式不对", "Malformed version manifest"));
  if (j.tag !== "v" + j.version) throw new Error(T("版本清单里的标签和版本号不一致", "The tag and version in the manifest do not match"));
  for (const f of UPDATE_FILES) if (!/^[0-9a-f]{64}$/.test(String(j?.sha256?.[f]))) throw new Error(T("版本清单缺少校验值", "The version manifest is missing checksums"));
  return j;
}
async function updateCheck() { // 每天最多查一次。默认只读版本号；用户打开了自动更新（只限普通版）才下载，校验和回滚与手动 update 完全一样
  const st = readJSON(F.state, {});
  if (Date.now() - (st.updateCheckedAt || 0) < 1440 * MIN) return;
  let latest = null; try { const j = await latestManifest(); if (newer(j.version, VERSION)) latest = j.version; } catch {}
  const c = conf();
  if (latest && c.autoUpdate && c.source?.kind === "skill") {
    patchState({ updateCheckedAt: Date.now() }); // 先记下：失败了也是明天再试，不反复下载
    try {
      const v = await cmds.update();
      if (v) return notify(T(`降智监测已自动更新到 ${v}`, `GPT IQ Watch updated to ${v}`), T("校验通过，设置都保留。不想自动更新，就说「关闭降智监测自动更新」。", "Checksums verified, settings kept. To stop this, tell Codex: turn off IQ watch auto-update."));
    } catch (e) { log({ event: "update-error", to: latest, error: plain(redact(String(e.message || e), anyKey()), 200) }); } // 没更新成：旧版照常用，下面改为提醒用户手动更新
  }
  // 每个新版本只弹一次通知；钩子最近在用的，对话里会提示，就不再弹
  const tell = latest && st.updateNotified !== latest && Date.now() - (readJSON(F.hook, {}).seenAt || 0) > 1440 * MIN;
  patchState({ updateCheckedAt: Date.now(), updateAvailable: latest, ...(tell ? { updateNotified: latest } : {}) });
  if (tell) notify(T(`降智监测有新版本 ${latest}`, `GPT IQ Watch ${latest} is available`), T(`当前是 ${VERSION}，照常能用。想升级就在 Codex 里说「更新降智监测」。`, `You have ${VERSION}, which keeps working. To upgrade, tell Codex "update IQ watch".`));
}

// ---------- 命令 ----------
const cmds = {
  install() {
    const c = conf(); delete c.pluginRoot; // 旧版本留下的字段
    c.lang = LANG;
    if (opt("--every")) c.everyMin = Math.min(1439, Math.max(1, parseInt(opt("--every"), 10) || 5));
    if (real(SELF) !== real(BIN)) { c.source = detectSource(); writeJSON(F.conf, c); syncBin(SELF); } else writeJSON(F.conf, c);
    registerTimer(c.everyMin);
    log({ event: "install", v: VERSION, every: c.everyMin, source: c.source?.kind || null });
    let codexOk = true; try { findCodex(); } catch { codexOk = false; }
    out(T(`已开启：你用 Codex 干活时，每 ${c.everyMin} 分钟陪跑检测一次；不用 Codex 时不检测。`, `On: checks every ${c.everyMin} min while you use Codex, and never when you don't.`)
      + (codexOk ? "" : T("\n注意：没找到 Codex 命令行，请设置 CODEX_BIN 后重新 install。", "\nNote: Codex CLI not found. Set CODEX_BIN and run install again.")));
  },
  async uninstall() {
    removeTimer();
    for (let i = 0; i < 10 && timerInstalled(); i++) await new Promise((r) => setTimeout(r, 300)); // 系统撤掉定时项要一点时间
    if (timerInstalled()) throw new Error(T("定时项没有撤掉，请再运行一次 uninstall", "The scheduled check is still registered; run uninstall again"));
    if (argv.includes("--purge")) {
      removeFiles(KNOWN_FILES);
      const left = KNOWN_FILES.map((f) => path.join(DIR, f)).filter((f) => fs.existsSync(f));
      if (left.length) throw new Error(T("定时检测已停止，但这些文件没删掉，请手动删除：", "Checks stopped, but these files could not be deleted; please remove them by hand: ") + left.join(", "));
      out(T("已停止，并删除了本地数据（日志、配置、API Key）。如果用过指纹检测，npm 缓存里还有它下载的约 38MB，留着不影响使用。", "Stopped, and local data deleted (log, config, API key). If a fingerprint check ever ran, about 38 MB remains in the npm cache; it is harmless to keep.")); return; }
    log({ event: "uninstall" });
    removeFiles(["bin/iqwatch.mjs", "bin/run.vbs"]);
    out(T(`已停止定时检测。日志和配置保留在 ${DIR}，加 --purge 可一并删除。`, `Scheduled checks stopped. Log and config are kept in ${DIR}; add --purge to delete them.`));
  },
  // 定时器入口：没在用 Codex / 已暂停 / 没到时间，都立刻退出
  async tick() {
    if (!selfMaintain()) return;
    const st = patchState({ lastTick: now() });
    const c = conf(); if (isPaused(c)) return;
    if (Date.now() - Date.parse(st.lastRun || 0) < c.everyMin * MIN - 30e3) return;
    if (!codexActive((c.everyMin + 1) * MIN)) return;
    await check();
    await updateCheck();
  },
  // 给没装钩子的会话用：模型在任务中途自己来问「要不要停」。只读
  guard() {
    const c = conf(); let a = pauseAlert(c, readJSON(F.state, {}));
    if (a?.model) { const on = activeModels((c.everyMin + 1) * MIN); if (on.length && !on.includes(a.model)) a = null; } // 已经换了别的模型在跑，不拦
    out(a ? { pause: true, at: a.at, message: pauseText(a) } : { pause: false }); },
  // Codex hook 入口：把已有的结论显示到对话里；用户开了「自动暂停」时，拦下降智前就在跑的任务的下一步。不检测、不联网、不启动子进程，几十毫秒退出
  hook() {
    if (process.env.IQWATCH_INNER) return;
    let input = {}; try { input = JSON.parse(fs.readFileSync(0, "utf8") || "{}"); } catch {}
    const sid = typeof input?.session_id === "string" ? "s:" + input.session_id.slice(0, 80) : "default";
    const h = { seenAt: 0, shown: {}, seen: {}, ...readJSON(F.hook, {}) }; let dirty = false;
    if (!h.seen || typeof h.seen !== "object") h.seen = {};
    if (!h.seen[sid]) { h.seen[sid] = { first: Date.now(), ack: 0 }; dirty = true; }
    if (!h.shown || typeof h.shown !== "object") h.shown = {};
    if (Date.now() - h.seenAt > MIN) { h.seenAt = Date.now(); dirty = true; }
    const msgs = []; let deny = null;
    if (!isPaused(conf())) {
      const st = readJSON(F.state, {}); const a = pauseAlert(conf(), st), me = h.seen[sid];
      // 只停降智之前就在跑、而且用的是同一个模型的任务。用户之后又发了话（比如「继续」），就是他决定接着跑，不再拦
      if (a && me.first < a.at && me.ack !== a.at && !(a.model && input?.model && input.model !== a.model)) {
        if (input?.hook_event_name === "UserPromptSubmit") { me.ack = a.at; dirty = true; } else if (input?.hook_event_name === "PreToolUse") deny = pauseText(a);
      }
      if (st.alert?.at && Date.now() - st.alert.at < 6 * 60 * MIN && h.shown[sid] !== st.alert.at) { msgs.push(plain(st.alert.text)); h.shown[sid] = st.alert.at; dirty = true; }
      if (st.updateAvailable && h.updateShown !== st.updateAvailable) { msgs.push(T(`降智监测有新版本 ${safeId(st.updateAvailable)}（当前 ${VERSION}），说「更新降智监测」即可升级。`, `GPT IQ Watch ${safeId(st.updateAvailable)} is available (you have ${VERSION}). Say "update IQ watch" to upgrade.`)); h.updateShown = st.updateAvailable; dirty = true; }
    }
    if (dirty) { const ks = Object.keys(h.shown); for (const k of ks.slice(0, Math.max(0, ks.length - 30))) delete h.shown[k]; const ss = Object.keys(h.seen); for (const k of ss.slice(0, Math.max(0, ss.length - 200))) delete h.seen[k]; writeJSON(F.hook, h); }
    const o = {}; if (msgs.length) o.systemMessage = msgs.join("\n");
    if (deny) o.hookSpecificOutput = { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: deny };
    if (msgs.length || deny) process.stdout.write(JSON.stringify(o));
  },
  async check() { out(await check()); },
  status() {
    const c = conf(); const n = Math.min(200, parseInt(opt("--last", "5"), 10) || 5);
    let recent = []; try { recent = fs.readFileSync(F.log, "utf8").trim().split("\n").slice(-n).map((l) => JSON.parse(l)); } catch {}
    const st = readJSON(F.state, {}); const h = readJSON(F.hook, {});
    out({ version: VERSION, timer: timerInstalled() ? T(`已开启（上次运行 ${st.lastTick || "还没有"}）`, `on (last run ${st.lastTick || "never"})`) : T("未开启（运行 install）", "off (run install)"), channel: c.channel, everyMin: c.everyMin, onDegraded: c.onDegraded === "pause" ? T("提醒，并自动暂停任务", "alert and pause tasks") : T("只提醒", "alert only"), paused: isPaused(c) ? c.pausedUntil : false,
      api: c.api ? { ...c.api, key: apiKey(c.api) ? T("已设置", "set") : T("未设置（或地址变了，需重新 set-key）", "not set (or the endpoint changed; run set-key again)") } : null,
      hook: h.seenAt ? T(`已生效（最近 ${new Date(h.seenAt).toISOString()}）`, `active (last seen ${new Date(h.seenAt).toISOString()})`) : T("还没运行过（钩子版才有：到 Codex 设置 > Hooks 信任后，新开一个对话发条消息就会生效）", "has not run yet (hooks version only: trust it in Codex Settings > Hooks, then send a message in a new chat)"),
      codexActive: codexActive((c.everyMin + 1) * MIN), updateAvailable: st.updateAvailable || null, autoUpdate: c.autoUpdate,
      account: c.channel === "codex" ? codexAccount() : null, last: st.last || null, recent });
  },
  pause() { const c = conf(); c.pausedUntil = parseDur(opt("--for")); writeJSON(F.conf, c); log({ event: "pause", until: c.pausedUntil }); out(c.pausedUntil === "forever" ? T("已暂停，说「恢复降智监测」再开", "Paused. Say \"resume IQ watch\" to turn it back on") : T(`已暂停到 ${new Date(c.pausedUntil).toLocaleString()}`, `Paused until ${new Date(c.pausedUntil).toLocaleString()}`)); },
  resume() { const c = conf(); c.pausedUntil = null; writeJSON(F.conf, c); log({ event: "resume" }); out(T(`已恢复：你用 Codex 干活时每 ${c.everyMin} 分钟陪跑检测一次`, `Resumed: checks every ${c.everyMin} min while you use Codex`)); },
  set() {
    const c = conf(); const was = c.everyMin; c.lang = LANG;
    if (opt("--every")) c.everyMin = Math.min(1439, Math.max(1, parseInt(opt("--every"), 10) || 5));
    if (opt("--channel")) {
      if (!["codex", "api"].includes(opt("--channel"))) throw new Error(T("--channel 只能是 codex 或 api", "--channel must be codex or api"));
      if (opt("--channel") === "api") checkApi(c.api);
      c.channel = opt("--channel");
    }
    if (opt("--on-degraded")) {
      if (!["pause", "notify"].includes(opt("--on-degraded"))) throw new Error(T("--on-degraded 只能是 pause 或 notify", "--on-degraded must be pause or notify"));
      c.onDegraded = opt("--on-degraded");
    }
    if (argv.includes("--auto-update")) {
      if (!["on", "off"].includes(opt("--auto-update"))) throw new Error(T("--auto-update 只能是 on 或 off", "--auto-update must be on or off"));
      if (opt("--auto-update") === "on" && (c.source || detectSource())?.kind !== "skill") throw new Error(T("自动更新只支持普通版。钩子版更新后可能要重新信任钩子，所以只提醒，不自动更新", "Auto-update works with the standard version only. The hooks version may need its hooks trusted again after an update, so it only notifies you"));
      c.autoUpdate = opt("--auto-update") === "on";
    }
    writeJSON(F.conf, c); if (opt("--channel")) resetVerdict();
    if (c.everyMin !== was && timerInstalled()) registerTimer(c.everyMin);
    out({ lang: c.lang, channel: c.channel, everyMin: c.everyMin, onDegraded: c.onDegraded, autoUpdate: c.autoUpdate });
  },
  "set-api"() {
    const preset = opt("--preset", "openai"); if (!Object.hasOwn(PRESETS, preset)) throw new Error(T("--preset 只能是 openai / openrouter / custom", "--preset must be openai / openrouter / custom"));
    const c = conf();
    const api = { preset, ...PRESETS[preset], ...(c.api?.preset === preset ? c.api : {}) };
    if (opt("--base-url")) { if (preset !== "custom") throw new Error(T("只有 --preset custom 才能改地址", "The URL can only be changed with --preset custom")); api.baseUrl = String(opt("--base-url")); }
    if (opt("--model")) api.model = String(opt("--model"));
    if (opt("--protocol")) api.protocol = opt("--protocol") === "responses" ? "responses" : "chat";
    if (!api.baseUrl) throw new Error(T("custom 需要 --base-url", "custom needs --base-url"));
    if (!api.model) throw new Error(T("需要 --model，例如 gpt-6.3-astra（OpenRouter 写 openai/gpt-6.3-astra）", "--model is required, e.g. gpt-6.3-astra (on OpenRouter: openai/gpt-6.3-astra)"));
    api.baseUrl = checkApi(api);
    c.api = api; c.channel = "api"; writeJSON(F.conf, c); resetVerdict();
    out({ ...api, key: apiKey(api) ? T("已设置", "set") : T("还没设置（或地址变了）：请在自己的终端运行 set-key", "not set (or the endpoint changed): run set-key in your own terminal") });
  },
  async "set-key"() { // 只能在用户自己的终端里输入；不回显，不进日志
    if (!process.stdin.isTTY) throw new Error(T("请在你自己的终端里运行这条命令，不要通过 AI 代输，也不要把 Key 发在对话里", "Run this command in your own terminal. Do not let an AI type it for you, and do not paste the key into a chat"));
    const c = conf(); checkApi(c.api);
    const origin = new URL(c.api.baseUrl).origin;
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    process.stdout.write(T(`这个 Key 只会发给 ${origin}\n粘贴 API Key 后回车（不会显示）：`, `This key will only be sent to ${origin}\nPaste the API key and press Enter (it will not be shown): `));
    rl._writeToOutput = () => {};
    const key = (await new Promise((r) => rl.question("", r))).trim(); rl.close(); console.log();
    if (!key || /\s/.test(key)) throw new Error(T("Key 为空或含空白字符", "The key is empty or contains whitespace"));
    fs.rmSync(F.key, { force: true });
    fs.writeFileSync(F.key, JSON.stringify({ origin, key }), { mode: 0o600, flag: "wx" });
    out(T(`已保存到 ${F.key}（仅你本人可读），只用于 ${origin}`, `Saved to ${F.key} (readable only by you), used only for ${origin}`));
  },
  "clear-key"() { fs.rmSync(F.key, { force: true }); const c = conf(); c.channel = "codex"; writeJSON(F.conf, c); resetVerdict(); out(T("已删除 API Key，切回 Codex 通道", "API key deleted; switched back to the Codex channel")); },
  // 用户主动更新（skill 安装方式）：从本项目的 GitHub 下载打了版本标签的两个文件，SHA-256 校验通过才替换
  async update() {
    const src = conf().source || detectSource();
    if (src?.kind === "plugin") { out(T("你是用插件方式安装的，请运行：codex plugin marketplace upgrade gpt-iq-watch\n" + (WIN ? "然后用新版脚本重新运行一次 install。" : "定时检测会自动同步新脚本。"), "Installed as a plugin. Run: codex plugin marketplace upgrade gpt-iq-watch\n" + (WIN ? "Then run install again with the new script." : "The scheduled check picks up the new script by itself."))); return; }
    if (!src) throw new Error(T("找不到 skill 文件夹，请重新安装", "Skill folder not found; please reinstall"));
    for (let d = real(src.dir); d !== path.dirname(d) && d !== real(HOME); d = path.dirname(d)) if (fs.existsSync(path.join(d, ".git"))) throw new Error(T("这是一个 git 仓库，请用 git pull 更新", "This is a git repository; update it with git pull"));
    const j = await latestManifest();
    const cur = verOf(path.join(src.dir, "scripts", "iqwatch.mjs")) || VERSION;
    if (!newer(j.version, cur)) { patchState({ updateAvailable: null }); out(T(`已是最新版本 ${cur}`, `Already up to date: ${cur}`)); return; }
    const bufs = {};
    for (const f of UPDATE_FILES) {
      bufs[f] = await fetchBuf(`${updateBase()}/${j.tag}/skills/gpt-iq-watch/${f}`);
      if (sha256(bufs[f]) !== j.sha256[f]) throw new Error(T(`${f} 校验失败，已放弃更新`, `${f} failed its checksum; update aborted`));
    }
    if (verOf2(bufs["scripts/iqwatch.mjs"]) !== j.version) throw new Error(T("下载到的脚本版本与清单不一致，已放弃更新", "The downloaded script does not match the manifest version; update aborted"));
    const at = (f) => path.join(src.dir, ...f.split("/"));
    const t = path.join(DIR, `update-${process.pid}.mjs`); // 替换之前先确认内容完整
    try { fs.writeFileSync(t, bufs["scripts/iqwatch.mjs"], { mode: 0o600 }); assertWhole(bufs["scripts/iqwatch.mjs"], t); } finally { fs.rmSync(t, { force: true }); }
    const tag = crypto.randomBytes(4).toString("hex"); const bak = (f) => `${at(f)}.${tag}.bak`; for (const f of UPDATE_FILES) fs.copyFileSync(at(f), bak(f), fs.constants.COPYFILE_EXCL); // 先在同一个文件夹里备份好，回滚只需要改名，磁盘满了也能退回
    try {
      for (const f of UPDATE_FILES) writeAtomic(at(f), bufs[f], 0o644);
      if (fs.existsSync(BIN)) syncBin(at("scripts/iqwatch.mjs"), j.sha256["scripts/iqwatch.mjs"]);
    } catch (e) { // 任何一步失败，两个文件都退回原样；退不回去就留着备份，并告诉用户
      const stuck = []; for (const f of UPDATE_FILES) { try { fs.renameSync(bak(f), at(f)); } catch { stuck.push(bak(f)); } }
      throw new Error(T("更新失败：", "Update failed: ") + (e.message || e) + (stuck.length ? T("。没能退回旧版，备份在：", ". Could not roll back; backups: ") + stuck.join(", ") : T("。已退回原来的版本", ". The previous version was restored")));
    }
    for (const f of UPDATE_FILES) fs.rmSync(bak(f), { force: true });
    patchState({ updateAvailable: null }); log({ event: "update", from: cur, to: j.version });
    out(T(`已更新到 ${j.version}（校验通过）。配置、日志和暂停状态都保留。`, `Updated to ${j.version} (checksums verified). Config, log and pause state are kept.`));
    return j.version;
  },
  report() { // 脱敏诊断信息：只打印在屏幕上，由用户自己决定要不要贴到 Issue
    const c = conf(); let recent = [];
    try { recent = fs.readFileSync(F.log, "utf8").trim().split("\n").slice(-8).map((l) => JSON.parse(l)); } catch {}
    let codexVer = T("未找到", "not found"); try { codexVer = (spawnSync(findCodex(), ["--version"], { encoding: "utf8", timeout: 10000 }).stdout || "").trim(); } catch {}
    const host = (u) => { try { const h = new URL(u).host; return ["api.openai.com", "openrouter.ai"].includes(h) ? h : T("自定义地址（已隐藏）", "custom URL (hidden)"); } catch { return null; } };
    const scrub = (s) => (s == null ? s : redact(String(s), anyKey()).split(HOME).join("~")
      .replace(/[\w.+*-]+@[\w-]+(\.[\w-]+)+/g, T("<邮箱>", "<email>")).replace(/https?:\/\/[^\s"'）)]+/g, T("<网址>", "<url>")));
    const st = readJSON(F.state, {});
    out({ version: VERSION, os: `${process.platform} ${os.release()} ${process.arch}`, node: process.version, codex: codexVer, timer: timerInstalled(), lastTick: st.lastTick || null, hookTrusted: !!readJSON(F.hook, {}).seenAt,
      source: c.source?.kind || null, channel: c.channel, everyMin: c.everyMin, paused: isPaused(c), api: c.api ? { preset: c.api.preset, host: host(c.api.baseUrl), model: c.api.model, protocol: c.api.protocol } : null,
      recent: recent.map(({ t, verdict, error, model, secs, rounds, fingerprint, event }) => ({ t, event, verdict, error: scrub(error), model, secs, rounds: rounds?.map((r) => ({ ok: r.ok, exit: r.exit, err: scrub(r.err) })), fingerprint: fingerprint ? { ...fingerprint, error: scrub(fingerprint.error) } : undefined })),
      issue: `https://github.com/${REPO}/issues/new` });
  },
};
function verOf2(buf) { return (buf.toString("utf8").match(/^const VERSION = "(\d+\.\d+\.\d+)";/m) || [])[1] || null; }

const quiet = cmd === "hook" || cmd === "tick";
if (parseInt(process.versions.node, 10) < 22) { if (!quiet) console.error(T("需要 Node.js 22 或更高版本，当前 ", "Node.js 22 or later is required; found ") + process.version); process.exit(quiet ? 0 : 1); }
if (!Object.hasOwn(cmds, cmd)) { out(T("用法：", "Usage: ") + "node iqwatch.mjs install|uninstall|status|check|update|pause [--for 2h]|resume|set [--every 5] [--channel codex|api] [--lang zh|en]|set-api …|set-key|clear-key|report"); process.exit(2); }
try { if (cmd !== "status" && cmd !== "report") initDir(); await cmds[cmd](); } // 这两个只读，不建目录、不改权限
catch (e) { if (quiet) { log({ event: cmd + "-error", error: plain(e.message || e, 300) }); process.exit(0); } console.error(String(e.message || e)); process.exit(1); }
if (cmd === "tick") process.exit(0); // 不被残留的句柄拖住
// END gpt-iq-watch
