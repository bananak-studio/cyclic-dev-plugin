'use client';

import { useState } from 'react';
import { STATUS_KO, TONE_TEXT, agoKo } from '@/lib/describe';
import { useNow, useTeam, type Member } from '@/lib/team';
import { useUIStore } from '@/stores/ui-store';
import { isFinished } from '@/lib/rooms';
import { L, N } from '@/lib/i18n';

/** 팀원별로 "지금 무엇을 하고 있는지"를 한국어 문장으로 보여 주는 카드.
 *  일을 마친 팀원(서브에이전트는 끝나면 종료됨)은 아래 "끝낸 팀원" 묶음으로 따로 모아 접어 둠 */
export function TeamNow({ compact = false }: { compact?: boolean }) {
  const { members } = useTeam();
  const now = useNow(5000);
  const [showAll, setShowAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const limit = compact ? 4 : 8;
  const active = members.filter(m => !isFinished(m));
  const finished = members.filter(isFinished);
  const shown = showAll ? active : active.slice(0, limit);

  return (
    <section>
      <div className="flex items-baseline justify-between mb-2.5 px-1">
        <h2 className="text-[15px] font-bold text-slate-800">{L('지금 팀이 하는 일', 'What the team is doing')}</h2>
        {active.length > limit && (
          <button onClick={() => setShowAll(v => !v)} className="text-[12px] font-semibold text-indigo-600 hover:text-indigo-800">
            {showAll ? L('접기', 'Show less') : L(`팀원 ${active.length - limit}명 더 보기`, `Show ${N(active.length - limit, '명', 'more member')}`)}
          </button>
        )}
      </div>
      {active.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 py-10 text-center">
          <div className="text-3xl mb-2">🛋️</div>
          <div className="text-[14px] font-semibold text-slate-600">{L('지금 일하는 팀원이 없습니다', 'No one is working right now')}</div>
          <div className="text-[12px] text-slate-400 mt-1">{L('순환형 워크플로를 시작하면 여기에 팀원이 나타납니다.', 'Start a cyclic workflow and team members will show up here.')}</div>
        </div>
      ) : (
        <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(290px,1fr))]">
          {shown.map(m => <MemberCard key={m.id} m={m} now={now} />)}
        </div>
      )}
      {finished.length > 0 && (
        <div className="mt-4">
          <button onClick={() => setShowDone(v => !v)}
            className="flex items-center gap-1.5 px-1 text-[13px] font-semibold text-slate-500 hover:text-slate-700">
            <span className={`inline-block transition-transform ${showDone ? 'rotate-90' : ''}`}>▸</span>
            ✅ {L(`일을 끝낸 팀원 ${finished.length}명`, `Finished: ${N(finished.length, '명', 'member')}`)}
          </button>
          {showDone && (
            <div className="mt-2.5 grid gap-3 grid-cols-[repeat(auto-fill,minmax(290px,1fr))]">
              {finished.map(m => <MemberCard key={m.id} m={m} now={now} />)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function MemberCard({ m, now }: { m: Member; now: number }) {
  const { selectedAgentId, selectAgent, inspectAgent } = useUIStore();
  const st = STATUS_KO[m.status];
  const selected = selectedAgentId === m.id;
  const active = m.status === 'working' || m.status === 'waiting';

  return (
    <button
      onClick={() => (selected ? selectAgent(null) : inspectAgent(m.id))}
      className={`group text-left rounded-2xl bg-white p-4 ring-1 transition-all
        shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-[0_6px_20px_-6px_rgba(15,23,42,0.15)] hover:-translate-y-0.5
        ${selected ? 'ring-2 ring-indigo-400' : 'ring-slate-200/70'} ${m.status === 'done' ? 'opacity-80' : ''}`}
      style={{ borderTop: `3px solid ${m.role.hex}` }}
    >
      <div className="flex items-center gap-3">
        <div className="relative flex-shrink-0">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center text-[22px]"
            style={{ background: m.role.hex + '14' }}>
            {m.role.emoji}
          </div>
          {active && (
            <span className="absolute -right-0.5 -bottom-0.5 flex h-3 w-3">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-60 ${st.dot}`} />
              <span className={`relative inline-flex rounded-full h-3 w-3 ring-2 ring-white ${st.dot}`} />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-bold text-slate-800 truncate">{m.role.label}</span>
          </div>
          <div className="text-[12px] text-slate-500 truncate">
            {m.assignment ? <>{L('맡은 일', 'Task')} · <span className="text-slate-700 font-medium">{m.assignment}</span></> : m.id === 'main' ? L('팀 전체를 이끌고 일을 나눠 줌', 'Leads the team and hands out work') : ' '}
          </div>
        </div>
        <span className={`flex-shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold ring-1 ${st.chip}`}>{st.label}</span>
      </div>

      <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 min-h-[44px] flex items-start gap-2">
        <span className="text-[16px] leading-5 flex-shrink-0">{m.now?.icon ?? '⏳'}</span>
        <span className={`text-[13.5px] leading-5 font-medium break-words ${m.now ? TONE_TEXT[m.now.tone] : 'text-slate-400'}`}>
          {m.now?.text ?? L('준비 중', 'Getting ready')}
        </span>
      </div>

      <div className="mt-2.5 flex items-center gap-3 text-[11.5px] text-slate-400">
        {m.nowAt && <span>{agoKo(m.nowAt, now)}</span>}
        <span>{L(`도구 ${m.toolCalls}회`, `${N(m.toolCalls, '회', 'tool call')}`)}</span>
        {m.files.length > 0 && <span title={m.files.join(', ')}>{L(`파일 ${m.files.length}개 수정`, `${N(m.files.length, '개', 'file')} edited`)}</span>}
        {m.fails > 0 && <span className="text-rose-500">{L(`실패 ${m.fails}회`, `${N(m.fails, '회', 'failure')}`)}</span>}
      </div>
    </button>
  );
}
