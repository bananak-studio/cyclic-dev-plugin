#!/usr/bin/env node
// Agent Mission Control (dashboard) manager for the cyclic-dev plugin.
//   node amc.mjs install [--title "팀 이름"]   copy dashboard to ~/.cyclic-dev/amc, npm install, build
//   node amc.mjs start [--no-browser] [--dev]  start bridge (127.0.0.1:4700) + dashboard (127.0.0.1:3700)
//                                              (production build, rebuilt when sources change; --dev = next dev)
//   node amc.mjs stop                          stop both
//   node amc.mjs status                        show install / port state
// The plugin cache is replaced on every plugin update, so the dashboard lives in ~/.cyclic-dev/amc
// (its data/ and apps/web/.env.local are kept when you re-install).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..', 'amc');
const HOME_DIR = process.env.CYCLIC_DEV_HOME || path.join(os.homedir(), '.cyclic-dev');
const DEST = path.join(HOME_DIR, 'amc');
const DATA = path.join(DEST, 'data');
const LOGS = path.join(DATA, 'logs');
const PIDS = path.join(DATA, 'pids.json');
const WIN = process.platform === 'win32';
const BRIDGE_PORT = 4700, WEB_PORT = 3700;

const argv = process.argv.slice(2);
const cmd = argv[0] || 'status';
const opt = (name) => { const i = argv.indexOf(name); return i < 0 ? undefined : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };

function run(command, cwd) {
  console.log(`> ${command}`);
  // shell:true → on Windows cmd.exe resolves npm/npx to npm.cmd/npx.cmd (avoids the npm.ps1 "Unknown command: pm" bug)
  const r = spawnSync(command, { cwd, stdio: 'inherit', shell: true, env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });
  if (r.status !== 0) { console.error(`실패: ${command} (종료 코드 ${r.status})`); process.exit(r.status || 1); }
}

function copyTree(src, dst, skip) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip(e.name)) continue;
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d, skip); else fs.copyFileSync(s, d);
  }
}

function portOpen(port) {
  return new Promise(res => {
    const s = net.connect({ host: '127.0.0.1', port });
    s.once('connect', () => { s.destroy(); res(true); });
    s.once('error', () => res(false));
    s.setTimeout(800, () => { s.destroy(); res(false); });
  });
}

function install() {
  if (!fs.existsSync(path.join(SRC, 'package.json'))) { console.error(`대시보드 원본이 없습니다: ${SRC}`); process.exit(1); }
  const major = parseInt(process.versions.node.split('.')[0], 10);
  if (major < 20) { console.error(`Node.js 20 이상이 필요합니다 (현재 ${process.versions.node}).`); process.exit(1); }
  console.log(`복사: ${SRC} → ${DEST}`);
  copyTree(SRC, DEST, n => ['node_modules', '.next', 'dist', 'data', '.turbo', '.env.local'].includes(n) || n.endsWith('.tsbuildinfo'));
  const title = opt('--title');
  if (typeof title === 'string' && title.trim()) {
    const env = path.join(DEST, 'apps', 'web', '.env.local');
    let txt = fs.existsSync(env) ? fs.readFileSync(env, 'utf8').split(/\r?\n/).filter(l => l && !l.startsWith('NEXT_PUBLIC_TEAM_TITLE=')).join('\n') : '';
    fs.writeFileSync(env, (txt ? txt + '\n' : '') + `NEXT_PUBLIC_TEAM_TITLE=${title.trim()}\n`);
    console.log(`대시보드 제목: ${title.trim()}`);
  }
  run('npm install --no-audit --no-fund', DEST);
  run('npx turbo build --filter=@amc/shared --filter=@amc/simulation-engine --filter=@amc/telemetry-bridge', DEST);
  console.log(`\n설치 완료: ${DEST}\n시작: /cyclic-dev:amc start  (또는 node "${path.join(HERE, 'amc.mjs')}" start)`);
}

function spawnLogged(command, cwd, logName, extraEnv) {
  fs.mkdirSync(LOGS, { recursive: true });
  const out = fs.openSync(path.join(LOGS, logName), 'a');
  const child = spawn(command, { cwd, shell: true, detached: true, windowsHide: true, stdio: ['ignore', out, out], env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', ...extraEnv } });
  child.unref();
  return child.pid;
}

function newestMtime(p) {
  if (!fs.existsSync(p)) return 0;
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.mtimeMs;
  let m = 0;
  for (const e of fs.readdirSync(p)) m = Math.max(m, newestMtime(path.join(p, e)));
  return m;
}

function webBuildStale(web) {
  const id = path.join(web, '.next', 'BUILD_ID');
  if (!fs.existsSync(id)) return true;
  const built = fs.statSync(id).mtimeMs;
  return ['src', 'public', 'package.json', 'next.config.js', '.env.local'].some(n => newestMtime(path.join(web, n)) > built);
}

async function start() {
  if (!fs.existsSync(path.join(DEST, 'packages', 'telemetry-bridge', 'dist', 'index.js'))) {
    console.error('대시보드가 아직 설치되지 않았습니다. 먼저 /cyclic-dev:setup (또는 amc.mjs install)을 실행하세요.'); process.exit(1);
  }
  const pids = fs.existsSync(PIDS) ? JSON.parse(fs.readFileSync(PIDS, 'utf8')) : {};
  if (await portOpen(BRIDGE_PORT)) console.log(`브리지: 이미 실행 중 (${BRIDGE_PORT})`);
  else { pids.bridge = spawnLogged('node dist/index.js', path.join(DEST, 'packages', 'telemetry-bridge'), 'bridge.log', { DB_PATH: path.join(DATA, 'amc.db') }); console.log(`브리지: 시작함 (${BRIDGE_PORT})`); }
  const web = path.join(DEST, 'apps', 'web');
  if (await portOpen(WEB_PORT)) console.log(`대시보드: 이미 실행 중 (${WEB_PORT})`);
  else if (opt('--dev')) { pids.web = spawnLogged('npm run dev', web, 'web.log'); console.log(`대시보드: 개발 모드로 시작함 (${WEB_PORT}, 첫 화면까지 15초 정도)`); }
  else {
    // 빌드한 결과로 띄움 (개발 모드보다 훨씬 가벼움). 빌드가 없거나 소스보다 오래됐으면 먼저 빌드
    if (webBuildStale(web)) { console.log('대시보드: 빌드합니다 (1~2분)...'); run('npm run build', web); }
    pids.web = spawnLogged(`npx next start --port ${WEB_PORT} --hostname 127.0.0.1`, web, 'web.log');
    console.log(`대시보드: 시작함 (${WEB_PORT})`);
  }
  fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(PIDS, JSON.stringify(pids));
  console.log(`열기: http://127.0.0.1:${WEB_PORT}   로그: ${LOGS}`);
  if (!opt('--no-browser')) {
    const url = `http://127.0.0.1:${WEB_PORT}`;
    setTimeout(() => {
      const o = WIN ? spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true })
        : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' });
      o.on('error', () => {}); o.unref();
    }, 3000);
  }
}

function killTree(pid) {
  if (!pid) return false;
  try {
    if (WIN) return spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }).status === 0;
    process.kill(-pid, 'SIGTERM'); return true;
  } catch { try { process.kill(pid, 'SIGTERM'); return true; } catch { return false; } }
}

function pidOnPort(port) {
  if (WIN) {
    const r = spawnSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' });
    const line = (r.stdout || '').split(/\r?\n/).find(l => /LISTENING/i.test(l) && new RegExp(`:${port}\\s`).test(l));
    return line ? parseInt(line.trim().split(/\s+/).pop(), 10) : 0;
  }
  const r = spawnSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
  return parseInt((r.stdout || '').trim().split(/\s+/)[0], 10) || 0;
}

async function stop() {
  const pids = fs.existsSync(PIDS) ? JSON.parse(fs.readFileSync(PIDS, 'utf8')) : {};
  for (const [name, port] of [['bridge', BRIDGE_PORT], ['web', WEB_PORT]]) {
    killTree(pids[name]);
    if (await portOpen(port)) killTree(pidOnPort(port)); // started some other way (only node listens on these ports)
    console.log(`${port}: ${(await portOpen(port)) ? '아직 실행 중 — 직접 확인 필요' : '종료됨'}`);
  }
  if (fs.existsSync(PIDS)) fs.unlinkSync(PIDS);
}

async function status() {
  const installed = fs.existsSync(path.join(DEST, 'packages', 'telemetry-bridge', 'dist', 'index.js'));
  console.log(`설치: ${installed ? DEST : '안 됨 (/cyclic-dev:setup)'}`);
  console.log(`브리지 ${BRIDGE_PORT}: ${(await portOpen(BRIDGE_PORT)) ? '실행 중' : '꺼짐'}`);
  console.log(`대시보드 ${WEB_PORT}: ${(await portOpen(WEB_PORT)) ? '실행 중 → http://127.0.0.1:' + WEB_PORT : '꺼짐'}`);
}

const table = { install, start, stop, status };
if (!table[cmd]) { console.error('사용: amc.mjs install [--title "이름"] | start [--no-browser] | stop | status'); process.exit(2); }
await table[cmd]();
