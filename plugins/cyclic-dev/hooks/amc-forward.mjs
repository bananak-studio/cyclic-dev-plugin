#!/usr/bin/env node
// Agent Mission Control 전달 hook (cyclic-dev 플러그인)
//
// Claude Code의 command hook으로 등록한다. hook 입력(JSON, stdin)을 받아
//   1) 순환형 워크플로가 진행 중인 프로젝트에서만
//   2) 파일 내용·명령 결과 같은 큰 값은 잘라 낸 뒤
//   3) 이 PC의 Mission Control 브리지(127.0.0.1:4700)로 보낸다.
// 어떤 경우에도 아무것도 출력하지 않고 종료 코드 0으로 끝난다
// (Claude Code의 동작을 막거나 바꾸지 않음. 브리지가 꺼져 있어도 조용히 넘어감).
//
// 진행 중 판단 규칙 (아래 중 하나):
//   - 환경변수 AMC_ALWAYS=1 → 모든 세션 전달 (시험용)
//   - 환경변수 AMC_DISABLE=1 → 전달 안 함
//   - cwd부터 위로 올라가며 찾은 .claude/workflow-state/STATE.json 이
//     {"active": true} 이거나 status 가 ACTIVE_STATUSES 중 하나일 때
//
// 설정(환경변수): AMC_BRIDGE_URL (기본 http://127.0.0.1:4700), AMC_MAX_FIELD (기본 300)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BRIDGE = (process.env.AMC_BRIDGE_URL || 'http://127.0.0.1:4700') + '/api/collect/claude-code';
const MAX_FIELD = parseInt(process.env.AMC_MAX_FIELD || '300', 10);
const ACTIVE_STATUSES = new Set(['active', 'running', 'in_progress', 'paused', 'blocked', 'awaiting_user']);
// 내용이 길거나 민감할 수 있어 잘라 내는 키
const BULKY_KEYS = new Set(['content', 'new_string', 'old_string', 'edits', 'new_source', 'body', 'stdout', 'stderr', 'output', 'file', 'text']);

function readStdin() {
  return new Promise((resolve) => {
    let s = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (d) => (s += d));
    process.stdin.on('end', () => resolve(s));
    process.stdin.on('error', () => resolve(''));
  });
}

export function findStateFile(startDir) {
  let dir = startDir;
  for (let i = 0; i < 40 && dir; i++) {
    const f = path.join(dir, '.claude', 'workflow-state', 'STATE.json');
    if (fs.existsSync(f)) return f;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

export function isWorkflowActive(cwd, env = process.env) {
  if (env.AMC_DISABLE === '1') return false;
  if (env.AMC_ALWAYS === '1') return true;
  if (!cwd) return false;
  const f = findStateFile(cwd);
  if (!f) return false;
  try {
    const st = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (st.active === true) return true;
    const status = String(st.status ?? st.workflow_status ?? '').toLowerCase();
    return ACTIVE_STATUSES.has(status);
  } catch {
    return false;
  }
}

function clip(v, max) {
  if (typeof v === 'string') return v.length > max ? v.slice(0, max) + `…(${v.length}자 중 ${max}자)` : v;
  const s = JSON.stringify(v);
  if (s === undefined) return v;
  return s.length > max ? s.slice(0, max) + `…(${s.length}자 중 ${max}자)` : v;
}

export function sanitize(payload, max = MAX_FIELD) {
  const out = { ...payload };
  if (out.tool_input && typeof out.tool_input === 'object') {
    const ti = { ...out.tool_input };
    for (const k of Object.keys(ti)) {
      if (BULKY_KEYS.has(k)) ti[k] = clip(ti[k], Math.min(max, 120));
      else ti[k] = clip(ti[k], max);
    }
    out.tool_input = ti;
  }
  if (out.tool_response !== undefined) {
    // 브리지는 객체를 기대하므로 요약 문자열을 객체로 감싼다
    const s = typeof out.tool_response === 'string' ? out.tool_response : JSON.stringify(out.tool_response) ?? '';
    out.tool_response = { summary: s.length > max ? s.slice(0, max) + `…(${s.length}자 중 ${max}자)` : s };
  }
  for (const k of ['prompt', 'last_assistant_message', 'message', 'error']) {
    if (typeof out[k] === 'string') out[k] = clip(out[k], max);
  }
  return out;
}

async function main() {
  const raw = await readStdin();
  let payload;
  try { payload = JSON.parse(raw); } catch { return; }
  if (!payload || !payload.session_id) return;
  if (!isWorkflowActive(payload.cwd)) return;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1500);
  try {
    await fetch(BRIDGE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitize(payload)),
      signal: ctrl.signal,
    });
  } catch { /* 브리지가 꺼져 있으면 무시 */ }
  finally { clearTimeout(timer); }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main().catch(() => {}).finally(() => process.exit(0));
}
