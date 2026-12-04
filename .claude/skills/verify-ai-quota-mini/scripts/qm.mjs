#!/usr/bin/env node
// Verification driver for AI Quota Mini (Tauri v2 / WebView2) over the Chrome DevTools Protocol.
// Zero dependencies: Node 22+ (global WebSocket + fetch). Run from the repo root:
//   node .claude/skills/verify-ai-quota-mini/scripts/qm.mjs <command> [args]
// Commands: launch | doctor | eval | click | type | wait | snapshot | screenshot | proof | cleanup
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REPO = process.cwd();
const EXE = path.join(REPO, "src-tauri", "target", "release", "ai-quota-mini.exe");
const APPDATA_DIR = path.join(process.env.APPDATA ?? "", "com.aiquotamini.widget");
const DATA_FILES = ["settings.json", "quota-history.json"];
const PORT = Number(process.env.QM_PORT ?? 9223);
const SCRATCH = path.join(os.tmpdir(), "ai-quota-mini-verify");
const STATE = path.join(SCRATCH, "current.json");
const BASELINE = {
  codexEnabled: true,
  antigravityEnabled: true,
  claudeCodeEnabled: true,
  pollingIntervalSeconds: 300,
  alwaysOnTop: false,
  displayMode: "bar",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const die = (msg) => { console.error(`ERROR: ${msg}`); process.exit(1); };
const readState = () => (fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : null);

function tasklist(image) {
  const out = execFileSync("tasklist", ["/FI", `IMAGENAME eq ${image}`, "/FO", "CSV", "/NH"], { encoding: "utf8" });
  return out.split(/\r?\n/).filter((l) => l.startsWith('"')).map((l) => Number(l.split('","')[1]));
}
function pidAlive(pid) {
  return tasklist("ai-quota-mini.exe").includes(pid);
}
function portOwnerCommandLine(port) {
  const ps = `$c=Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if($c){(Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)").CommandLine}`;
  try { return execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8" }).trim(); } catch { return ""; }
}

async function target() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === "page" && /AI Quota Mini/.test(t.title));
  if (!page) throw new Error(`no "AI Quota Mini" page on CDP port ${PORT}`);
  return page;
}

async function cdp(fn) {
  const page = await target();
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("CDP websocket failed")); });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const n = ++id;
    pending.set(n, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  try { return await fn({ send, evaluate }); } finally { ws.close(); }
}

async function waitFor(evaluate, expression, timeoutMs) {
  const end = Date.now() + timeoutMs;
  let last;
  while (Date.now() < end) {
    try { last = await evaluate(`(()=>{ try { return ${expression}; } catch { return false; } })()`); if (last) return last; } catch {}
    await sleep(250);
  }
  throw new Error(`timed out after ${timeoutMs}ms waiting for: ${expression}`);
}

// Text outline of the UI: headings, buttons (with aria-label), checkbox/radio state, progressbars, status text.
const SNAPSHOT_JS = `(() => {
  const lines = [];
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  document.querySelectorAll('h1,h2,h3,button,input,[role=progressbar],[role=status],.status-pill,.provider-message,.empty-state,.reset-label,.sync-copy,.mini-stat,.gauge-legend-item,.history-empty,.history-latest,svg[aria-label]').forEach((el) => {
    if (!vis(el)) return;
    const tag = el.tagName.toLowerCase();
    const label = el.getAttribute('aria-label');
    const text = (el.innerText ?? '').replace(/\\s+/g, ' ').trim();
    if (tag === 'input') lines.push('input[' + (el.dataset.setting ?? el.name) + '] ' + el.type + '=' + (el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? 'checked' : 'unchecked') + ' value=' + el.value : el.value));
    else if (el.getAttribute('role') === 'progressbar') lines.push('progressbar "' + label + '" ' + el.getAttribute('aria-valuenow'));
    else if (tag === 'button') lines.push('button "' + (label ?? text) + '"' + (el.dataset.action ? ' action=' + el.dataset.action : '') + (el.disabled ? ' disabled' : '') + (el.getAttribute('aria-pressed') ? ' pressed=' + el.getAttribute('aria-pressed') : ''));
    else if (tag === 'svg') lines.push('svg "' + label + '"');
    else lines.push(tag + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') + ' ' + text);
  });
  return 'viewport ' + innerWidth + 'x' + innerHeight + '\\n' + lines.join('\\n');
})()`;

async function cmdLaunch() {
  if (readState()) die(`a run is already recorded in ${STATE}; run "cleanup" first`);
  const running = tasklist("ai-quota-mini.exe");
  if (running.length) die(`ai-quota-mini.exe already running (PID ${running.join(", ")}). It shares %APPDATA% data with this run; close it from its tray menu (退出) and retry. Never kill an instance you did not start.`);
  if (portOwnerCommandLine(PORT)) die(`port ${PORT} already in use; set QM_PORT to a free port`);
  if (!fs.existsSync(EXE)) die(`missing ${EXE}; build it with: npx tauri build --no-bundle`);

  const runId = new Date().toISOString().replace(/[:.]/g, "-");
  const runDir = path.join(SCRATCH, runId);
  const backupDir = path.join(runDir, "appdata-backup");
  const evidenceDir = path.join(REPO, "output", "verify", runId);
  fs.mkdirSync(backupDir, { recursive: true });
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.mkdirSync(APPDATA_DIR, { recursive: true });
  const backedUp = [];
  for (const f of DATA_FILES) {
    const src = path.join(APPDATA_DIR, f);
    if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(backupDir, f)); backedUp.push(f); }
  }
  // Record state BEFORE touching user data so cleanup can always restore.
  const state = { runId, runDir, backupDir, backedUp, evidenceDir, port: PORT, pid: null, exe: EXE };
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
  const settings = process.argv.includes("--keep-settings") ? null : { ...BASELINE, ...JSON.parse(process.env.QM_SETTINGS ?? "{}") };
  if (settings) fs.writeFileSync(path.join(APPDATA_DIR, "settings.json"), JSON.stringify(settings, null, 2));
  if (process.argv.includes("--empty-history")) fs.rmSync(path.join(APPDATA_DIR, "quota-history.json"), { force: true });

  const child = spawn(EXE, [], {
    detached: true,
    stdio: "ignore",
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}`,
      WEBVIEW2_USER_DATA_FOLDER: path.join(runDir, "webview2"),
    },
  });
  child.unref();
  state.pid = child.pid;
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));

  const end = Date.now() + 60000;
  while (Date.now() < end) {
    try {
      const ready = await cdp(({ evaluate }) => evaluate(`!!document.querySelector('.app-shell') && !!document.querySelector('[data-action=refresh]')`));
      if (ready) {
        console.log(`READY pid=${state.pid} port=${PORT} runId=${runId}`);
        console.log(`evidence: ${evidenceDir}`);
        console.log(`settings: ${settings ? JSON.stringify(settings) : "kept user settings"}`);
        return;
      }
    } catch {}
    if (!pidAlive(state.pid)) die(`app exited during startup (pid ${state.pid}); run cleanup`);
    await sleep(500);
  }
  die("app did not become ready within 60s; run doctor, then cleanup");
}

async function cmdDoctor() {
  const s = readState();
  let ok = true;
  const check = (name, pass, detail) => { console.log(`${pass ? "OK  " : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`); if (!pass) ok = false; };
  check("run recorded", !!s, s ? s.runId : `no ${STATE}`);
  if (!s) process.exit(1);
  check("app process is ours and alive", pidAlive(s.pid), `pid ${s.pid}`);
  const cmd = portOwnerCommandLine(s.port);
  check(`CDP port ${s.port} owned by our WebView2 profile`, cmd.includes(path.join(s.runDir, "webview2")), cmd ? cmd.slice(0, 160) : "nothing listening");
  const exeTime = fs.statSync(s.exe).mtimeMs;
  const newest = newestSource();
  check("release exe newer than src/ and src-tauri/src", exeTime >= newest.mtime, exeTime >= newest.mtime ? new Date(exeTime).toISOString() : `stale: ${newest.file} changed after build; rebuild with npx tauri build --no-bundle`);
  try {
    const info = await cdp(({ evaluate }) => evaluate(`({ title: document.title, shell: !!document.querySelector('.app-shell'), tauri: !!window.__TAURI_INTERNALS__, cards: document.querySelectorAll('.provider-card').length, sync: document.querySelector('.sync-copy')?.innerText })`));
    check("page is AI Quota Mini in Tauri", info.title === "AI Quota Mini" && info.shell && info.tauri, JSON.stringify(info));
  } catch (e) { check("page reachable over CDP", false, e.message); }
  process.exit(ok ? 0 : 1);
}

function newestSource() {
  let best = { file: "", mtime: 0 };
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (!/\.test\.ts$/.test(e.name)) { const m = fs.statSync(p).mtimeMs; if (m > best.mtime) best = { file: p, mtime: m }; }
    }
  };
  walk(path.join(REPO, "src"));
  walk(path.join(REPO, "src-tauri", "src"));
  return best;
}

function requireRun() {
  const s = readState();
  if (!s) die("no recorded run; launch first");
  if (!pidAlive(s.pid)) die(`recorded app pid ${s.pid} is not running; run cleanup`);
  return s;
}
function evidencePath(s, p) { return path.isAbsolute(p) ? p : path.join(s.evidenceDir, p); }

async function cmdClick(selector) {
  requireRun();
  // Real mouse events at the element's center (not el.click()), like a user.
  await cdp(async ({ send, evaluate }) => {
    const box = await waitFor(evaluate, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.scrollIntoView({block:'center'}); const r = el.getBoundingClientRect(); return r.width ? { x: r.x + r.width/2, y: r.y + r.height/2 } : false; })()`, 10000);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
      await send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: "left", clickCount: 1 });
    }
  });
  console.log(`clicked ${selector}`);
}

async function cmdType(selector, text) {
  requireRun();
  await cdp(async ({ send, evaluate }) => {
    await waitFor(evaluate, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.focus(); el.select?.(); return true; })()`, 10000);
    await send("Input.insertText", { text });
  });
  console.log(`typed into ${selector}`);
}

async function cmdWait(expression, timeout) {
  requireRun();
  const v = await cdp(({ evaluate }) => waitFor(evaluate, expression, Number(timeout ?? 30000)));
  console.log(typeof v === "string" ? v : JSON.stringify(v));
}

async function cmdEval(expression) {
  requireRun();
  const v = await cdp(({ evaluate }) => evaluate(expression));
  console.log(typeof v === "string" ? v : JSON.stringify(v, null, 2));
}

async function cmdSnapshot(out) {
  const s = requireRun();
  const text = await cdp(({ evaluate }) => evaluate(SNAPSHOT_JS));
  const p = evidencePath(s, out);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text, "utf8");
  console.log(`snapshot -> ${p}`);
}

async function cmdScreenshot(out) {
  const s = requireRun();
  const { data } = await cdp(({ send }) => send("Page.captureScreenshot", { format: "png" }));
  const p = evidencePath(s, out);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.from(data, "base64"));
  console.log(`screenshot -> ${p}`);
}

function cmdProof(name, ...files) {
  // Copy the stored on-disk state (settings.json / quota-history.json) into evidence as a second view of a mutation.
  const s = requireRun();
  const dir = path.join(s.evidenceDir, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files.length ? files : ["settings.json"]) {
    const src = path.join(APPDATA_DIR, f);
    if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(dir, `stored-${f}`)); console.log(`copied ${src} -> ${dir}`); }
    else console.log(`absent: ${src}`);
  }
}

async function cmdCleanup() {
  const s = readState();
  if (!s) { console.log("nothing to clean up"); return; }
  if (s.pid && pidAlive(s.pid)) {
    try { execFileSync("taskkill", ["/PID", String(s.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
    for (let i = 0; i < 20 && pidAlive(s.pid); i++) await sleep(250);
    console.log(`stopped pid ${s.pid} (and its WebView2 children)`);
  }
  for (const f of DATA_FILES) {
    const dst = path.join(APPDATA_DIR, f);
    if (s.backedUp.includes(f)) fs.copyFileSync(path.join(s.backupDir, f), dst);
    else fs.rmSync(dst, { force: true });
  }
  console.log(`restored ${APPDATA_DIR} (${s.backedUp.join(", ") || "no prior files; removed run-created ones"})`);
  for (let i = 0; i < 10; i++) {
    try { fs.rmSync(s.runDir, { recursive: true, force: true }); break; } catch { await sleep(500); }
  }
  fs.rmSync(STATE, { force: true });
  console.log(`evidence kept: ${s.evidenceDir}`);
}

const [cmd, ...args] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const commands = {
  launch: cmdLaunch, doctor: cmdDoctor, eval: cmdEval, click: cmdClick, type: cmdType,
  wait: cmdWait, snapshot: cmdSnapshot, screenshot: cmdScreenshot, proof: cmdProof, cleanup: cmdCleanup,
};
if (!commands[cmd]) die(`usage: qm.mjs <${Object.keys(commands).join("|")}> [args]`);
fs.mkdirSync(SCRATCH, { recursive: true });
Promise.resolve(commands[cmd](...args)).catch((e) => die(e.message));
