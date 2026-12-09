#!/usr/bin/env node
'use strict';
// cyclic-development hook dispatcher.  Registered in ~/.claude/settings.json:
//   node ".../hooks/wf-hook.js" <session-start|user-prompt|stop|subagent-stop|pre-tool>
// Design rules:
//  * Never throws to the caller: any internal error => exit 0 (fail-open, never traps the session).
//  * Workflow-scoped rules apply only when <project>/.claude/workflow-state/STATE.json is live.
//  * Stop blocking is limited: honors stop_hook_active and a per-session cap (no infinite loops).
//  * Explicit non-completion outcomes (ESCALATED / PAUSED / ABORTED / BLOCKED) are never blocked.
//  * Approvals come only from real user prompts ("승인 <key>"), are single-use, and are consumed here.
const fs = require('fs');
const path = require('path');
const os = require('os');
let L;
try { L = require(path.join(__dirname, '..', 'scripts', 'wf-lib.js')); } catch (e) { process.exit(0); }

const MAX_STOP_BLOCKS_PER_SESSION = 3;
const LIVE = ['active', 'paused', 'escalated'];

function readStdin() { try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (_) { return {}; } }
function norm(p) { return String(p || '').replace(/\\/g, '/'); }
function block(msg) { process.stderr.write(msg + '\n'); process.exit(2); }
function stateFor(input) {
  const dir = L.findStateDir(input.cwd || process.cwd());
  if (!dir) return null;
  try { return { dir, s: L.readState(dir) }; } catch (_) { return null; }
}

// ---------- dangerous command detection ----------
const SQL_CLIENT = /\b(psql|sqlcmd|osql|mysql|mariadb|sqlite3|mongosh?|invoke-sqlcmd|bcp|isql|clickhouse-client|cqlsh)\b/i;
// Path argument that means root/home/cwd/parent or a wildcard over them (after pathNorm: quotes removed, \ → /, ${X} → $X).
const ROOTISH_RE = /^(\/+\*?|~(\/+\*?)?|\$home(\/+\*?)?|\$env:(userprofile|home(drive|path)?)(\/+\*?)?|%userprofile%(\/+\*?)?|\.(\/+\*?)?|\.\.(\/+\*?)?|\*|[a-z]:(\/+\*?)?|[a-z]:\/users(\/[^/\s*]+)?\/?\*?)$/i;
function segs(c) { return String(c).split(/(?:&&|\|\||[;&|\n])+/); }
function pathNorm(c) { return String(c).replace(/["'`]/g, '').replace(/\$\{(\w+)\}/g, '$$$1').replace(/\\/g, '/'); }
function rmRecursiveRoot(seg) {
  const tok = seg.trim().split(/\s+/).filter(Boolean);
  while (tok.length && /^(sudo|command|builtin|exec|&)$/i.test(tok[0])) tok.shift();
  if (!tok.length) return false;
  const cmd = tok[0].toLowerCase().replace(/^.*\//, '');
  let recursive = false;
  if (cmd === 'rm') recursive = tok.some(t => /^-[a-z]*r/i.test(t) || /^--recursive$/i.test(t));
  else if (/^(remove-item|ri|del|erase|rd|rmdir)$/.test(cmd)) recursive = tok.some(t => /^-r(ecurse)?(:\$?true)?$/i.test(t) || /^\/s$/i.test(t));
  else return false;
  if (!recursive) return false;
  return tok.slice(1).some(t => !/^-/.test(t) && !/^\/[a-z]$/i.test(t) && ROOTISH_RE.test(t));
}
const DANGEROUS = [
  ['git-force-push', c => segs(c).some(s => /\bgit\s+push\b/.test(s) && (/\s(--force(-with-lease)?(=\S*)?|--force-if-includes|--mirror|--delete|-[a-z]*f[a-z]*|-d)(\s|$)/i.test(s) || /\bpush\b.*\s\+[\w./-]+/.test(s) || /\bpush\b.*\s:[\w./-]+/.test(s)))],
  ['git-reset-hard', c => /\bgit\s+reset\b[^\n;&|]*--(hard|merge|keep)\b/i.test(c)],
  ['git-clean', c => /\bgit\s+clean\b/i.test(c) && /\s(-[a-z]*f[a-z]*|--force)(\s|$)/i.test(c)],
  ['git-discard', c => segs(c).some(s => /\bgit\s+(checkout\s+(\S+\s+)?(--\s+)?\.(\s|$)|checkout\s+(-f|--force)\b|switch\s+.*(-f|--force|--discard-changes)\b|restore\b.*\s\.(\s|$)|stash\s+(drop|clear)\b|branch\s+-D\b|update-ref\s+-d\b|reflog\s+expire\b|gc\s+--prune)/i.test(s))],
  ['rm-recursive-root', c => segs(pathNorm(c)).some(rmRecursiveRoot)],
  ['db-destructive', c => SQL_CLIENT.test(c) && (/\b(drop\s+(database|schema|table|user|login)|truncate\s+table|alter\s+table\s+\S+\s+drop)\b/i.test(c) || /\bdelete\s+from\s+[\w.\[\]"`]+\s*(;|'|"|$)/i.test(c) || /\bupdate\s+[\w.\[\]"`]+\s+set\b(?![^;'"]*\bwhere\b)/i.test(c))],
  ['prod-deploy', c => /\b(kubectl\s+(apply|delete|rollout|scale|replace|patch)|helm\s+(install|upgrade|uninstall|rollback)|terraform\s+(apply|destroy)|pulumi\s+(up|destroy)|vercel\s+[^\n]*--prod|netlify\s+deploy\s+[^\n]*--prod|firebase\s+deploy|eb\s+deploy|az\s+webapp\s+deploy|fly\s+deploy|cap\s+production\s+deploy|serverless\s+deploy|sls\s+deploy)\b/i.test(c)],
  // generic "deploy/publish ... prod" only when deploy/publish is the command itself (first word of a segment)
  ['prod-deploy', c => c.split(/[;&|\n]+/).some(seg => /^\s*(\S*[\\/])?(\S*deploy\S*|publish\S*)\s[^\n]*(\b(prod|production|live)\b|운영)/i.test(seg) || /^\s*(npm|pnpm|yarn)\s+(run\s+)?\S*(deploy|release)\S*(prod|production)/i.test(seg))],
  ['package-publish', c => /\b(npm\s+publish|pnpm\s+publish|yarn\s+npm\s+publish|dotnet\s+nuget\s+push|nuget\s+push|twine\s+upload|docker\s+push|cargo\s+publish|gem\s+push)\b/i.test(c)],
];
function normalizeCmd(cmd) {
  // git -C <path> / -c k=v / --git-dir=... global options → plain "git"
  return String(cmd).replace(/\bgit((\s+(-C|-c)\s+("[^"]*"|'[^']*'|\S+))|(\s+--(git-dir|work-tree|namespace)(=|\s+)\S+)|(\s+--no-pager))+/gi, 'git');
}
function detectDanger(cmd) {
  const c = normalizeCmd(cmd);
  const hits = []; for (const [k, f] of DANGEROUS) { try { if (f(c) && !hits.includes(k)) hits.push(k); } catch (_) {} }
  return hits;
}

function consumeApproval(dir, key) {
  try {
    L.withLock(dir, () => {
      const s = L.readState(dir); const ap = L.findApproval(s, key);
      if (ap) { ap.uses_left = 0; ap.used_at = L.nowIso(); s.history.push({ at: L.nowIso(), event: 'approval-used', detail: key }); L.writeStateAtomic(dir, s); }
    });
  } catch (_) {}
}

// Role from agent_type. Teammates spawned with a name report the NAME as agent_type
// (e.g. "final-qc-2"), so roles are also derived from role tokens in the name.
// Convention (SKILL §2): verifier teammates must be named with their role token (qc-*, *-reviewer-*).
function roleOf(raw) {
  const t = String(raw || '').toLowerCase();
  if (!t) return '';
  if (t === 'qc' || /(^|[^a-z])qc([^a-z]|$)/.test(t)) return 'qc';
  if (t === 'reviewer' || /(^|[^a-z])(reviewer|review)([^a-z]|$)/.test(t)) return 'reviewer';
  return t;
}

// Shell-ish tokenizer (quotes removed) + the same argv parsing wf.js uses, so argument order,
// quoting and spaces in --root cannot hide a `gate` subcommand.
function shellTokens(seg) { return (String(seg).match(/"[^"]*"|'[^']*'|[^\s"']+/g) || []).map(t => t.replace(/^["']|["']$/g, '')); }
function wfArgv(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const n = argv[i + 1]; if (n === undefined || n.startsWith('--')) out[a.slice(2)] = true; else { out[a.slice(2)] = n; i++; } }
    else out._.push(a);
  }
  return out;
}
function findGateCall(cmd) {
  for (const seg of String(cmd).split(/(?:&&|\|\||[;|\n])+/)) {
    const tok = shellTokens(seg);
    const i = tok.findIndex(t => /wf\.js$/i.test(t.replace(/\\/g, '/')));
    if (i >= 0) {
      const a = wfArgv(tok.slice(i + 1));
      if (String(a._[0]).toLowerCase() === 'gate') return { kind: String(a._[1] || '').toLowerCase(), result: String(a.result || '').toLowerCase() };
    } else {
      // indirect invocation (e.g. $W gate qc) in a command that mentions wf.js elsewhere
      const low = tok.map(t => t.toLowerCase()); const j = low.indexOf('gate');
      if (j >= 0 && ['qc', 'review'].includes(low[j + 1])) return { kind: low[j + 1], result: String(wfArgv(tok.slice(j)).result || '').toLowerCase() };
    }
  }
  return null;
}

function onPreTool(input) {
  const tool = input.tool_name || '';
  const ti = input.tool_input || {};
  const agentType = roleOf(input.agent_type);

  if (/^(Write|Edit|MultiEdit|NotebookEdit)$/.test(tool)) {
    const fp = norm(ti.file_path || ti.notebook_path || '');
    // 1) STATE.json is machine-managed: always via wf.js (keeps gates/rework counters trustworthy).
    if (/(^|\/)\.claude\/workflow-state\/(archive\/[^/]+\/)?STATE\.json$/i.test(fp)) {
      block('[cyclic-dev] STATE.json은 직접 수정할 수 없습니다. `node ~/.cyclic-dev/bin/wf.js <command>`로 갱신하세요 (wf.js help).');
    }
    // 2) Independence: reviewer / qc agents may not modify product code.
    if (agentType === 'reviewer' || agentType === 'qc') {
      const inState = /\/\.claude\/workflow-state\//i.test(fp);
      const inTmp = fp.toLowerCase().startsWith(norm(os.tmpdir()).toLowerCase());
      if (!inState && !(agentType === 'qc' && inTmp)) {
        block(`[cyclic-dev] ${agentType} 에이전트는 독립 검증자이므로 산출물 코드를 수정할 수 없습니다 (${fp}). 결함은 wf reject로 developer에게 반려하세요. 보고서는 .claude/workflow-state/ 아래에만 작성합니다.`);
      }
    }
    process.exit(0);
  }

  if (tool === 'Bash' || tool === 'PowerShell') {
    const cmd = String(ti.command || '');
    // 3) Gate records must come from the independent agent itself (no self-certification).
    // Hook scripts must only be run by Claude Code itself (forging "user-prompt" approvals etc.).
    if (/wf-hook/i.test(cmd) && String(cmd).split(/(?:&&|\|\||[;|\n])+/).some(s => /^\s*(&\s*)?(\S*[\\/])?(node|nodejs|node\.exe|bun|deno|npx|start-process|invoke-expression|iex)\b/i.test(s))) block('[cyclic-dev] wf-hook을 직접 실행할 수 없습니다(승인·상태 위조 방지). hook은 Claude Code가 호출합니다.');
    if (/wf(-lib)?\.js/.test(cmd)) {
      // position/quoting independent: any wf.js invocation with a "gate" token is a gate record
      const g = findGateCall(cmd);
      if (g) {
        const kind = g.kind === 'review' ? 'review' : 'qc'; // unknown/ambiguous kind → strictest
        const skipped = g.result === 'skipped';
        const ok = kind === 'qc' ? (g.kind === 'qc' && agentType === 'qc') : (agentType === 'reviewer' || (skipped && !agentType));
        if (!ok) block(`[cyclic-dev] ${kind} 게이트는 ${kind === 'qc' ? 'qc' : 'reviewer'} 에이전트만 기록할 수 있습니다(현재: ${agentType || 'main/orchestrator'}). ${kind === 'review' ? 'LIGHT 모드의 review 생략(skipped)만 orchestrator가 기록할 수 있습니다. ' : ''}해당 에이전트를 투입하세요.`);
      }
      if (/wf-lib\.js/.test(cmd) && /require\(/.test(cmd)) block('[cyclic-dev] wf-lib.js를 직접 호출해 상태를 바꿀 수 없습니다. wf.js CLI를 사용하세요.');
    }
    // 4) Dangerous operations while a workflow is live.
    const st = stateFor(input);
    if (!st || !LIVE.includes(st.s.status)) process.exit(0);
    const hits = detectDanger(cmd);
    const missing = hits.filter(k => !L.findApproval(st.s, k));
    if (missing.length) {
      block(`[cyclic-dev] 순환형 워크플로(${st.s.task_id}) 실행 중 승인되지 않은 위험 작업이 차단되었습니다: ${missing.join(', ')}\n명령: ${cmd.slice(0, 200)}\n필요하면 사용자에게 이유를 설명하고, 사용자가 채팅에 "승인 ${missing[0]}"을 직접 입력하면 1회 허용됩니다. 승인 없이 우회하지 마세요.`);
    }
    for (const k of hits) consumeApproval(st.dir, k); // single use
  }
  process.exit(0);
}

// ---------- user approvals (only path that can grant) ----------
const APPROVAL_RE = /(?:^|[\s,.;:(\[])(?:승인|approve)\s*[:：]?\s*([a-z][a-z0-9-]{2,40})/gi;
function onUserPrompt(input) {
  if (input.hook_event_name !== 'UserPromptSubmit') process.exit(0);
  const prompt = String(input.prompt || '');
  if (!/승인|approve/i.test(prompt)) process.exit(0);
  const dir = L.findStateDir(input.cwd || process.cwd());
  if (!dir) process.exit(0);
  const keys = []; let m; while ((m = APPROVAL_RE.exec(prompt))) keys.push(m[1].toLowerCase());
  if (!keys.length) process.exit(0);
  try {
    L.withLock(dir, () => {
      const s = L.readState(dir);
      if (!LIVE.includes(s.status)) return;
      for (const k of keys) {
        s.approvals.push({ item: k, note: prompt.slice(0, 200), source: 'user-prompt', uses_left: 1, at: L.nowIso() });
        s.history.push({ at: L.nowIso(), event: 'approve', detail: `${k} (user prompt)` });
        L.appendMd(dir, 'DECISIONS.md', `\n## [${L.nowIso()}] 사용자 승인: ${k} (채팅 입력, 1회)\n- 원문: ${prompt.slice(0, 200).replace(/\n/g, ' ')}\n`);
      }
      L.writeStateAtomic(dir, s);
    });
    process.stdout.write(`[cyclic-dev] 사용자 승인 기록됨(1회): ${keys.join(', ')}\n`);
  } catch (_) {}
  process.exit(0);
}

function onSessionStart(input) {
  const st = stateFor(input);
  if (!st || !LIVE.includes(st.s.status)) process.exit(0);
  const lines = [
    L.summarize(st.s, st.dir),
    '',
    '이 프로젝트에 미완료 순환형 워크플로가 있습니다. 사용자가 다른 작업을 요청하면 그 작업을 우선하고, 이어서 진행하라는 요청이 있으면:',
    '  1) cyclic-development skill의 "세션 복구 절차"를 따른다  2) CURRENT_TASK.md / PLAN.md / DECISIONS.md를 읽는다',
    '  3) 완료된 단계는 반복하지 말고 현재 phase부터 재개한다  4) 필요한 팀원/서브에이전트만 재구성한다 (in-process 팀원은 /resume으로 복구되지 않음).',
  ];
  process.stdout.write(lines.join('\n') + '\n');
  process.exit(0);
}

function bumpGuard(dir, sid) {
  const f = path.join(dir, '.stop-guard.json');
  let g = {}; try { g = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) {}
  const n = (g[sid] || 0) + 1; g[sid] = n;
  try { fs.writeFileSync(f, JSON.stringify(g)); } catch (_) {}
  return n;
}

function onStop(input) {
  if (input.stop_hook_active) process.exit(0);           // official loop guard
  const st = stateFor(input);
  if (!st) process.exit(0);
  const msg = String(input.last_assistant_message || '');
  const all = [...msg.matchAll(/WORKFLOW_RESULT:\s*([A-Z_]+)/g)];
  const claimed = all.length ? all[all.length - 1][1] : null; // the final declaration counts
  if (claimed && claimed !== 'COMPLETED') process.exit(0); // ESCALATED/PAUSED/ABORTED/BLOCKED reports always allowed
  const claimsComplete = claimed === 'COMPLETED' || st.s.status === 'completed';
  if (!claimsComplete) process.exit(0);                    // normal turn end (questions, progress) never blocked
  const v = L.validateCompletion(st.s, st.s.status === 'completed' ? null : L.fingerprint(L.projectRootOf(st.dir)));
  const problems = v.problems.slice();
  if (claimed === 'COMPLETED' && st.s.status !== 'completed') problems.unshift("'wf.js complete'가 성공하지 않았는데 WORKFLOW_RESULT: COMPLETED를 보고함");
  if (!problems.length) process.exit(0);
  const n = bumpGuard(st.dir, input.session_id || 'unknown');
  if (n > MAX_STOP_BLOCKS_PER_SESSION) process.exit(0);   // safety valve: never trap the session
  process.stdout.write(JSON.stringify({
    decision: 'block',
    reason: `[cyclic-dev 완료 게이트] ${st.s.task_id}는 아직 정상 완료 조건을 충족하지 않습니다:\n- ${problems.join('\n- ')}\n` +
      '누락된 검토/QC/재작업을 수행하거나, 진행할 수 없다면 완료라고 보고하지 말고 `WORKFLOW_RESULT: ESCALATED` 또는 `WORKFLOW_RESULT: PAUSED`로 미해결 사항을 사용자에게 보고하세요.',
  }));
  process.exit(0);
}

function onSubagentStop(input) {
  if (input.stop_hook_active) process.exit(0);
  const t = roleOf(input.agent_type);
  if (t !== 'reviewer' && t !== 'qc') process.exit(0);
  const st = stateFor(input);
  if (!st || st.s.status !== 'active') process.exit(0);
  const msg = String(input.last_assistant_message || '');
  const ok = t === 'reviewer' ? /VERDICT:\s*(APPROVED|REJECTED|ON_HOLD)/.test(msg) : /QC_RESULT:\s*(PASS|FAIL|BLOCKED)/.test(msg);
  if (ok) process.exit(0);
  process.stdout.write(JSON.stringify({
    decision: 'block',
    reason: t === 'reviewer'
      ? '보고서 마지막에 `VERDICT: APPROVED|REJECTED|ON_HOLD` 한 줄과 근거(파일:라인)를 반드시 포함하세요.'
      : '보고서 마지막에 `QC_RESULT: PASS|FAIL|BLOCKED` 한 줄과 실제 실행한 명령/결과 수치를 반드시 포함하세요. 실행하지 않은 테스트는 통과로 기록하지 마세요.',
  }));
  process.exit(0);
}

if (require.main === module) {
  try {
    const ev = process.argv[2];
    const input = readStdin();
    if (ev === 'pre-tool') onPreTool(input);
    else if (ev === 'user-prompt') onUserPrompt(input);
    else if (ev === 'session-start') onSessionStart(input);
    else if (ev === 'stop') onStop(input);
    else if (ev === 'subagent-stop') onSubagentStop(input);
    process.exit(0);
  } catch (_) { process.exit(0); }
}
module.exports = { roleOf, detectDanger, normalizeCmd };
