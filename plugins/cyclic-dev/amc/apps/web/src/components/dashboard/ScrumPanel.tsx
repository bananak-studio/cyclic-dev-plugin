'use client';

import { useMemo, useState } from 'react';
import { useSessionStore } from '@/stores/session-store';
import { buildNameMap, describeMessage, roleOf, STATUS_KO, timeKo, TONE_TEXT, type Phrase } from '@/lib/describe';
import { useTeam } from '@/lib/team';
import { L, N, useLang } from '@/lib/i18n';

type Tab = 'board' | 'talk' | 'issue' | 'numbers';

/** 오른쪽 패널: 팀원 진행표, 오간 대화, 막힌 일, 숫자 요약 */
export function ScrumPanel() {
  const events = useSessionStore(s => s.events);
  const { members, past } = useTeam();
  const [showPast, setShowPast] = useState(false);
  const [tab, setTab] = useState<Tab>('board');
  const lang = useLang();

  const data = useMemo(() => {
    const names = buildNameMap(events);
    const talks: { id: string; time: string; from: ReturnType<typeof roleOf>; phrase: Phrase; full: string }[] = [];
    const issues: { id: string; time: string; who: string; text: string; kind: 'fail' | 'reject' | 'stop' }[] = [];
    for (const ev of events) {
      const p = (ev.payload ?? {}) as Record<string, unknown>;
      const from = roleOf(names.get(ev.agent_id ?? 'main') ?? ev.agent_id ?? 'main');
      if (ev.event_type === 'agent_message_sent') {
        const phrase = describeMessage(p, ev.agent_id, names);
        talks.push({ id: ev.event_id, time: timeKo(ev.timestamp), from, phrase, full: String(p.content ?? '') });
        if (phrase.tone === 'bad' || (phrase.tone === 'warn' && phrase.icon === '🔁')) {
          issues.push({ id: ev.event_id, time: timeKo(ev.timestamp), who: from.label, text: phrase.text, kind: 'reject' });
        }
      }
      if (ev.event_type === 'tool_result' && p.success === false) {
        issues.push({ id: ev.event_id, time: timeKo(ev.timestamp), who: from.label, text: L(`${String(p.tool_name ?? '도구')} 실행 실패`, `${String(p.tool_name ?? 'Tool')} failed`), kind: 'fail' });
      }
      if (ev.event_type === 'agent_completed' && p.success === false) {
        issues.push({ id: ev.event_id, time: timeKo(ev.timestamp), who: from.label, text: L('일을 끝내지 못하고 멈춤', 'Stopped before finishing'), kind: 'stop' });
      }
    }
    return { talks, issues };
  }, [events, lang]);   // lang: 문구를 지금 언어로 다시 만듦

  const done = members.filter(m => m.status === 'done').length;
  const pct = members.length ? Math.round((done / members.length) * 100) : 0;

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'board', label: L('팀원', 'Team'), count: members.length },
    { id: 'talk', label: L('대화', 'Talk'), count: data.talks.length },
    { id: 'issue', label: L('문제', 'Issues'), count: data.issues.length },
    { id: 'numbers', label: L('숫자', 'Stats') },
  ];

  return (
    <div className="flex flex-col h-full">
      <div className="px-5 pt-5 pb-4 border-b border-slate-100">
        <h2 className="text-[15px] font-bold text-slate-800">{L('진행 현황', 'Progress')}</h2>
        <div className="mt-3 flex items-center justify-between text-[12px] text-slate-500 mb-1.5">
          <span>{L(`일을 마친 팀원 ${done} / ${members.length}명`, `Members done: ${done} / ${members.length}`)}</span>
          <span className="font-bold text-slate-700">{pct}%</span>
        </div>
        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
          <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all duration-700" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="flex gap-1 px-3 pt-3">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`flex-1 h-8 rounded-lg text-[13px] font-semibold transition-colors ${
              tab === t.id ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:bg-slate-50'}`}>
            {t.label}{t.count !== undefined && t.count > 0 && <span className="ml-1 text-[11px] opacity-70">{t.count}</span>}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {tab === 'board' && (
          <div className="space-y-2">
            {members.length === 0 && <Empty text={L('아직 팀원이 없습니다', 'No team members yet')} />}
            {members.map(m => {
              const st = STATUS_KO[m.status];
              return (
                <div key={m.id} className="rounded-xl ring-1 ring-slate-200/70 px-3 py-2.5 bg-white">
                  <div className="flex items-center gap-2">
                    <span className="text-[16px]">{m.role.emoji}</span>
                    <span className="text-[13.5px] font-bold text-slate-800 flex-1 truncate">{m.role.label}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ring-1 ${st.chip}`}>{st.label}</span>
                  </div>
                  {m.assignment && <div className="text-[12px] text-slate-500 mt-1">{L('맡은 일', 'Task')} · {m.assignment}</div>}
                  {m.now && (
                    <div className={`text-[12.5px] mt-1 ${TONE_TEXT[m.now.tone]}`}>{m.now.icon} {m.now.text}</div>
                  )}
                </div>
              );
            })}
            {past.length > 0 && (
              <div className="pt-1">
                <button onClick={() => setShowPast(v => !v)}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-[12.5px] text-slate-500 transition">
                  <span className="text-[11px]">{showPast ? '▼' : '▶'}</span>
                  <span className="font-semibold">{L(`앞서 일을 마친 팀원 ${past.length}명`, `${past.length} finished earlier`)}</span>
                  <span className="ml-auto text-[11.5px]">
                    {L(`마침 ${past.filter(m => m.status !== 'blocked').length}`, `done ${past.filter(m => m.status !== 'blocked').length}`)}
                    {past.some(m => m.status === 'blocked') && <span className="text-rose-500"> · {L(`문제 ${past.filter(m => m.status === 'blocked').length}`, `problems ${past.filter(m => m.status === 'blocked').length}`)}</span>}
                  </span>
                </button>
                {showPast && (
                  <div className="mt-1.5 space-y-1">
                    {past.map(m => (
                      <div key={m.id} className="flex items-center gap-2 px-3 py-1.5 text-[12px] text-slate-500" title={m.assignment || ''}>
                        <span>{m.role.emoji}</span>
                        <span className="flex-1 truncate">{m.role.label}{m.assignment ? ` · ${m.assignment}` : ''}</span>
                        <span className={m.status === 'blocked' ? 'text-rose-500' : 'text-slate-400'}>{STATUS_KO[m.status].label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'talk' && (
          <div className="space-y-2">
            {data.talks.length === 0 && <Empty text={L('아직 오간 대화가 없습니다', 'No messages yet')} />}
            {data.talks.slice().reverse().map(t => (
              <details key={t.id} className="group rounded-xl ring-1 ring-slate-200/70 bg-white px-3 py-2.5">
                <summary className="list-none cursor-pointer">
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className="font-bold" style={{ color: t.from.hex }}>{t.from.emoji} {t.from.label}</span>
                    <span className="text-slate-400 ml-auto tabular-nums">{t.time}</span>
                  </div>
                  <div className={`text-[13px] mt-1 leading-5 ${TONE_TEXT[t.phrase.tone]}`}>{t.phrase.icon} {t.phrase.text}</div>
                </summary>
                <pre className="mt-2 text-[11.5px] text-slate-500 whitespace-pre-wrap break-words bg-slate-50 rounded-lg p-2 max-h-48 overflow-y-auto font-sans">{t.full}</pre>
              </details>
            ))}
            {data.talks.length > 0 && <p className="text-[11px] text-slate-400 text-center pt-1">{L('눌러서 원문 보기 (앞부분만 저장됨)', 'Click to see the original (only the start is saved)')}</p>}
          </div>
        )}

        {tab === 'issue' && (
          <div className="space-y-2">
            {data.issues.length === 0 && <Empty text={L('막히거나 실패한 일이 없습니다 👍', 'Nothing stuck or failed 👍')} />}
            {data.issues.slice().reverse().map(it => (
              <div key={it.id} className={`rounded-xl px-3 py-2.5 ring-1 ${
                it.kind === 'reject' ? 'bg-amber-50 ring-amber-200' : 'bg-rose-50 ring-rose-200'}`}>
                <div className="flex items-center text-[12px]">
                  <span className="font-bold text-slate-700">{it.who}</span>
                  <span className="ml-auto text-slate-400 tabular-nums">{it.time}</span>
                </div>
                <div className={`text-[13px] mt-0.5 ${it.kind === 'reject' ? 'text-amber-800' : 'text-rose-700'}`}>{it.text}</div>
              </div>
            ))}
          </div>
        )}

        {tab === 'numbers' && (
          <div className="grid grid-cols-2 gap-2">
            <Stat label={L('팀원', 'Members')} value={N(members.length, '명', 'person', 'people')} />
            <Stat label={L('일하는 중', 'Working')} value={N(members.filter(m => m.status === 'working').length, '명', 'person', 'people')} />
            <Stat label={L('도구 사용', 'Tool calls')} value={L(`${members.reduce((a, m) => a + m.toolCalls, 0)}회`, `${members.reduce((a, m) => a + m.toolCalls, 0)}`)} />
            <Stat label={L('고친 파일', 'Files edited')} value={L(`${new Set(members.flatMap(m => m.files)).size}개`, `${new Set(members.flatMap(m => m.files)).size}`)} />
            <Stat label={L('오간 대화', 'Messages')} value={L(`${data.talks.length}건`, `${data.talks.length}`)} />
            <Stat label={L('문제', 'Issues')} value={L(`${data.issues.length}건`, `${data.issues.length}`)} warn={data.issues.length > 0} />
          </div>
        )}
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="text-[13px] text-slate-400 text-center py-8">{text}</div>;
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-3">
      <div className="text-[12px] text-slate-500">{label}</div>
      <div className={`text-[20px] font-extrabold mt-0.5 ${warn ? 'text-rose-600' : 'text-slate-800'}`}>{value}</div>
    </div>
  );
}
