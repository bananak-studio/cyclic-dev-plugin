'use strict';
// cyclic-development workflow state library (shared by wf.js CLI and hooks).
// No external dependencies. Node >= 18.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCHEMA = 'cyclic-dev/state@1';
const STATE_DIR_REL = path.join('.claude', 'workflow-state');
const PHASES = ['intake', 'policy', 'planning', 'design', 'development', 'review', 'qc', 'approval', 'done'];
const MODES = ['light', 'standard', 'full'];
const STATUSES = ['active', 'paused', 'escalated', 'aborted', 'completed'];
const SEVERITIES = ['critical', 'major', 'minor'];
// rejection target agent -> phase to return to
const TARGET_PHASE = {
  orchestrator: 'intake', policy: 'policy', planner: 'planning', architect: 'design',
  developer: 'development', specialist: 'development', reviewer: 'review', qc: 'qc',
};
const DEFAULT_LIMITS = { max_rework_per_cause: 3, max_cycles: { light: 4, standard: 8, full: 15 } };

function nowIso() { return new Date().toISOString(); }
function sleepMs(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function hash(s) { return crypto.createHash('sha256').update(String(s).trim().toLowerCase().replace(/\s+/g, ' ')).digest('hex').slice(0, 16); }

// Walk up from startDir looking for .claude/workflow-state/STATE.json.
// Stops after a directory containing .git (project root) or at filesystem root.
function findStateDir(startDir) {
  if (!startDir) return null;
  let dir = path.resolve(startDir);
  for (let i = 0; i < 12; i++) {
    const cand = path.join(dir, STATE_DIR_REL);
    if (fs.existsSync(path.join(cand, 'STATE.json'))) return cand;
    if (fs.existsSync(path.join(dir, '.git'))) return null;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

function readState(stateDir) {
  const p = path.join(stateDir, 'STATE.json');
  const raw = fs.readFileSync(p, 'utf8').replace(/^﻿/, '');
  return JSON.parse(raw);
}

// `active` is derived from status on every write. External tools (e.g. Agent Mission Control
// amc-forward.mjs) treat {"active": true} as "workflow in progress": true while the task is
// running or waiting on the user (active/paused/escalated), false once completed or aborted.
const LIVE_STATUSES = ['active', 'paused', 'escalated'];
function writeStateAtomic(stateDir, state) {
  state.active = LIVE_STATUSES.includes(state.status);
  state.updated_at = nowIso();
  if (Array.isArray(state.history) && state.history.length > 200) state.history = state.history.slice(-200);
  const p = path.join(stateDir, 'STATE.json');
  const tmp = p + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, p);
}

// Exclusive lock (single writer). Stale after 15s.
function withLock(stateDir, fn) {
  const lock = path.join(stateDir, 'STATE.lock');
  let fd = null;
  for (let i = 0; i < 80; i++) {
    try { fd = fs.openSync(lock, 'wx'); fs.writeSync(fd, String(process.pid)); break; }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try { const st = fs.statSync(lock); if (Date.now() - st.mtimeMs > 15000) { fs.unlinkSync(lock); continue; } } catch (_) {}
      sleepMs(100);
    }
  }
  if (fd === null) throw new Error('STATE.lock 획득 실패 (다른 에이전트가 상태를 갱신 중). 잠시 후 재시도하세요.');
  // Release exactly once. (A second unlink after `finally` would delete a lock that another
  // process acquired in the meantime and let two writers in — lost update.)
  let released = false;
  const release = () => {
    if (released) return; released = true;
    try { fs.closeSync(fd); } catch (_) {} try { fs.unlinkSync(lock); } catch (_) {}
  };
  process.once('exit', release); // process.exit() inside fn skips finally
  try { return fn(); }
  finally { release(); }
}

function appendMd(stateDir, file, text) {
  fs.appendFileSync(path.join(stateDir, file), text.endsWith('\n') ? text : text + '\n', 'utf8');
}

function gateCurrent(state, g) {
  return !!g && g.plan_version === state.plan_version && g.code_rev === state.code_rev;
}

// Content fingerprint of the project's working tree (git repos only; null otherwise).
// HEAD + content of modified/untracked files, excluding workflow state and common build artifacts.
// Gates store it; completion compares it, so code changed after verification is detected even
// when nobody ran `dev-done`.
const FP_EXCLUDE = /(^|\/)(\.claude\/|__pycache__\/|node_modules\/|\.pytest_cache\/|dist\/|build\/|bin\/|obj\/|coverage\/)|\.pyc$/;
function projectRootOf(stateDir) { return path.dirname(path.dirname(stateDir)); }
// Content-based fingerprint of the project's working tree (tracked + untracked-not-ignored),
// independent of HEAD/index state: committing or staging unchanged content keeps it stable,
// any content change (staged or not) changes it. Uses a throw-away index + `git write-tree`.
const FP_PATHSPEC_EXCLUDE = ['.claude', '**/node_modules/**', '**/__pycache__/**', '**/.pytest_cache/**', '**/*.pyc'];
function fingerprint(projectRoot) {
  let tmpIdx = null;
  try {
    const { execFileSync } = require('child_process');
    const run = (env, ...a) => execFileSync('git', ['-C', projectRoot, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000, env });
    const git = (...a) => run(process.env, ...a);
    if (git('rev-parse', '--is-inside-work-tree').trim() !== 'true') return null;
    const prefix = git('rev-parse', '--show-prefix').trim().replace(/\/$/, '');
    const realIdx = path.resolve(projectRoot, git('rev-parse', '--git-path', 'index').trim());
    tmpIdx = path.join(require('os').tmpdir(), `wf-fp-${process.pid}-${Date.now()}.idx`);
    if (fs.existsSync(realIdx)) fs.copyFileSync(realIdx, tmpIdx); // reuse stat cache for speed
    const env = { ...process.env, GIT_INDEX_FILE: tmpIdx };
    run(env, 'add', '-A', '--', '.', ...FP_PATHSPEC_EXCLUDE.map(p => `:(glob,exclude)${p.startsWith('**') ? p : p + '/**'}`));
    const tree = run(env, 'write-tree').trim();
    const sub = prefix ? git('rev-parse', `${tree}:${prefix}`).trim() : tree;
    return sub.slice(0, 20);
  } catch (_) { return null; }
  finally { if (tmpIdx) { try { fs.unlinkSync(tmpIdx); } catch (_) {} } }
}

// Returns {ok, problems[]} — the completion contract enforced by `wf complete` and the Stop hook.
// currentFp: fingerprint() of the project now (optional; when given, gates must match it).
function validateCompletion(state, currentFp) {
  const problems = [];
  if (!state || state.schema !== SCHEMA) return { ok: false, problems: ['STATE.json 스키마가 올바르지 않음'] };
  if (state.status === 'escalated') problems.push('status=escalated: 사용자 결정 대기 중인 작업은 정상 완료할 수 없음');
  if (state.status === 'aborted') problems.push('status=aborted');
  const open = (state.rejections || []).filter(r => r.status === 'open');
  if (open.length) problems.push(`미해결 반려 ${open.length}건: ${open.map(r => `${r.id}(${r.severity}:${r.cause})`).join(', ')}`);
  const lowRisk = state.mode === 'light' && !(state.risk_flags || []).length;
  const rv = state.gates && state.gates.review;
  if (!rv) problems.push('Review 게이트 미실행');
  else if (!gateCurrent(state, rv)) problems.push(`Review 게이트가 현재 계획/코드 버전과 불일치 (gate plan v${rv.plan_version}/rev ${rv.code_rev}, 현재 plan v${state.plan_version}/rev ${state.code_rev}) → 재검토 필요`);
  else if (rv.result === 'skipped' && !lowRisk) problems.push('Review 생략은 위험요소 없는 LIGHT 모드에서만 허용');
  else if (rv.result !== 'pass' && rv.result !== 'skipped') problems.push(`Review 결과=${rv.result}`);
  if (rv && rv.result === 'pass' && (state.authors || []).includes(rv.by)) problems.push(`Review 독립성 위반: 검토자(${rv.by})가 구현자 목록에 포함됨`);
  const qc = state.gates && state.gates.qc;
  if (!qc) problems.push('QC 게이트 미실행');
  else if (!gateCurrent(state, qc)) problems.push(`QC 게이트가 현재 계획/코드 버전과 불일치 (gate plan v${qc.plan_version}/rev ${qc.code_rev}, 현재 plan v${state.plan_version}/rev ${state.code_rev}) → 재검증 필요`);
  else {
    if (qc.result !== 'pass') problems.push(`QC 결과=${qc.result}`);
    if ((qc.tests_failed || 0) > 0) problems.push(`실패한 테스트 ${qc.tests_failed}건 존재`);
    if (!qc.evidence) problems.push('QC 실행 근거(evidence) 없음');
    if (!lowRisk && !(qc.tests_run > 0) && !qc.no_tests_reason) problems.push('QC 실행 테스트 수 0 (테스트 불가 사유 --no-tests-reason 필요)');
    if ((state.authors || []).includes(qc.by)) problems.push(`QC 독립성 위반: QC(${qc.by})가 구현자 목록에 포함됨`);
  }
  if (currentFp) {
    for (const [k, g] of [['Review', rv], ['QC', qc]]) {
      if (g && g.fp && g.fp !== currentFp) problems.push(`${k} 게이트 이후 작업 트리가 변경됨(검증되지 않은 변경, fp ${g.fp}→${currentFp}) → dev-done 후 재검토·재검증 필요`);
    }
  }
  const missing = (state.required_approvals || []).filter(a => !(state.approvals || []).some(x => x.item === a));
  if (missing.length) problems.push(`사용자 승인 누락: ${missing.join(', ')}`);
  return { ok: problems.length === 0, problems };
}

// Approvals are recorded only from real user prompts (UserPromptSubmit hook) or an interactive
// terminal. Each approval is single-use for dangerous commands.
function findApproval(state, item) {
  return (state.approvals || []).find(a => a.item === item && (a.uses_left === undefined || a.uses_left > 0));
}

function summarize(state, stateDir) {
  const v = validateCompletion(state);
  const open = (state.rejections || []).filter(r => r.status === 'open');
  const g = state.gates || {};
  const gs = k => g[k] ? `${g[k].result}(by ${g[k].by}, plan v${g[k].plan_version}/rev ${g[k].code_rev}${gateCurrent(state, g[k]) ? '' : ', STALE'})` : 'none';
  return [
    `[cyclic-development] 작업 ${state.task_id} "${state.title}"`,
    `  state dir : ${stateDir}`,
    `  status=${state.status} phase=${state.phase} mode=${state.mode} plan v${state.plan_version} code rev ${state.code_rev} cycles ${state.cycles}/${state.limits.max_cycles}`,
    `  gates     : review=${gs('review')} qc=${gs('qc')}`,
    `  open rejections: ${open.length ? open.map(r => `${r.id}→${r.to}(${r.severity}) ${r.summary}`).join(' | ') : 'none'}`,
    `  rework    : ${Object.entries(state.rework || {}).map(([k, v2]) => `${k}=${v2.count}/${state.limits.max_rework_per_cause}`).join(', ') || 'none'}`,
    `  completion check: ${v.ok ? 'PASS' : 'NOT READY — ' + v.problems.join(' / ')}`,
  ].join('\n');
}

module.exports = {
  SCHEMA, STATE_DIR_REL, PHASES, MODES, STATUSES, SEVERITIES, TARGET_PHASE, DEFAULT_LIMITS,
  nowIso, hash, findStateDir, readState, writeStateAtomic, withLock, appendMd, gateCurrent,
  validateCompletion, summarize, fingerprint, projectRootOf, findApproval, LIVE_STATUSES,
};
