'use client';

import { STAGES } from '@/lib/describe';
import { useTeam } from '@/lib/team';

/** 지금 작업이 계획 → 설계 → 개발 → 검토 → 검증 중 어디까지 왔는지 */
export function WorkflowStrip() {
  const { progress, members } = useTeam();
  const working = members.filter(m => m.status === 'working').length;
  const curIdx = STAGES.findIndex(s => s.key === progress.current);

  return (
    <section className="rounded-2xl bg-white ring-1 ring-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04)] px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-slate-400">진행 중인 작업</div>
          <div className="text-[17px] font-bold text-slate-800 truncate">
            {progress.task ?? (members.length ? '작업 이름 없음' : '아직 시작한 작업이 없습니다')}
          </div>
        </div>
        <div className="flex items-center gap-2 ml-auto flex-wrap">
          <Pill className="bg-blue-50 text-blue-700">일하는 팀원 {working}명</Pill>
          <Pill className="bg-slate-100 text-slate-600">전체 {members.length}명</Pill>
          {progress.reworks > 0 && <Pill className="bg-amber-50 text-amber-800">재작업 {progress.reworks}회</Pill>}
        </div>
      </div>

      {/* 단계 표시 */}
      <ol className="mt-4 grid grid-cols-5 gap-2">
        {STAGES.map((s, i) => {
          const isCur = s.key === progress.current;
          const isDone = !isCur && progress.reached.has(s.key);
          // 현재 단계보다 앞인데 한 번도 거치지 않은 단계 = 이번 작업 규모에서 생략
          const skipped = !isCur && !isDone && curIdx >= 0 && i < curIdx;
          const state = isCur ? 'cur' : isDone ? 'done' : skipped ? 'skip' : 'todo';
          return (
            <li key={s.key} className="relative">
              <div className={`h-1.5 rounded-full ${
                state === 'cur' ? 'bg-gradient-to-r from-indigo-500 to-violet-500 animate-pulse'
                : state === 'done' ? 'bg-emerald-400' : 'bg-slate-200'}`} />
              <div className={`mt-2 flex items-center gap-1.5 text-[13px] ${
                state === 'cur' ? 'text-indigo-700 font-bold' : state === 'done' ? 'text-emerald-700 font-semibold' : 'text-slate-400'}`}>
                <span className={state === 'todo' ? 'grayscale opacity-50' : ''}>{s.emoji}</span>
                <span className="truncate">{s.label}</span>
                {state === 'done' && <span className="text-[11px]">✓</span>}
                {state === 'cur' && <span className="text-[11px] font-semibold text-indigo-500">지금</span>}
                {state === 'skip' && <span className="text-[11px]">생략</span>}
              </div>
            </li>
          );
        })}
      </ol>

      {progress.needsHuman && (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-amber-50 ring-1 ring-amber-200 px-4 py-2.5">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
          </span>
          <span className="text-[14px] font-semibold text-amber-900">사용자 확인이 필요합니다</span>
          <span className="text-[13px] text-amber-800/80">Claude 화면에서 승인하거나 답해 주세요.</span>
        </div>
      )}
    </section>
  );
}

function Pill({ children, className }: { children: React.ReactNode; className: string }) {
  return <span className={`px-2.5 py-1 rounded-full text-[12px] font-semibold ${className}`}>{children}</span>;
}
