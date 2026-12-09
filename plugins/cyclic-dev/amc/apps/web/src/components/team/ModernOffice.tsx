'use client';

import { useMemo } from 'react';
import { STATUS_KO, agoKo } from '@/lib/describe';
import { HOME, ROOMS, roomOf, type Room, type RoomId } from '@/lib/rooms';
import { useNow, useTeam, type Member } from '@/lib/team';
import { useUIStore } from '@/stores/ui-store';
import { L, N } from '@/lib/i18n';

/** 기본 사무실: 방은 카드, 팀원은 아바타 + 말풍선 */
export function ModernOffice() {
  const { members } = useTeam();
  const now = useNow(5000);

  const { byRoom, home } = useMemo(() => {
    const byRoom = new Map<RoomId, Member[]>(ROOMS.map(r => [r.id, []]));
    const home: Member[] = [];
    for (const m of members) {
      const r = roomOf(m);
      if (r) byRoom.get(r)!.push(m); else home.push(m);
    }
    return { byRoom, home };
  }, [members]);

  // 방 배치: 4칸 격자. 일이 많은 방은 넓게
  const span: Record<RoomId, string> = {
    command: 'xl:col-span-1', plan: 'xl:col-span-1', dev: 'xl:col-span-2',
    review: 'xl:col-span-1', qc: 'xl:col-span-1', lounge: 'xl:col-span-2',
  };

  return (
    <div className="relative rounded-3xl p-4 md:p-5 overflow-hidden
      bg-[radial-gradient(circle_at_1px_1px,rgba(100,116,139,0.18)_1px,transparent_0)] [background-size:18px_18px]
      bg-slate-50/80 ring-1 ring-slate-200/70">
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {ROOMS.map(room => (
          <RoomCard key={room.id} room={room} people={byRoom.get(room.id) ?? []} now={now} className={span[room.id]} />
        ))}
      </div>

      {/* 일을 마친 팀원은 방에서 빠지고 인원수만 표시 (목록은 '팀이 하는 일'의 끝낸 팀원 묶음) */}
      {home.length > 0 && (
        <div className="mt-3 flex justify-end">
          <span className="px-3 py-1 rounded-full bg-white/80 ring-1 ring-slate-200/70 text-[12px] font-semibold text-emerald-700">
            {HOME.emoji} {L(`칼퇴 ${home.length}명`, `Clocked out: ${home.length}`)}
          </span>
        </div>
      )}
    </div>
  );
}

function RoomCard({ room, people, now, className }: { room: Room; people: Member[]; now: number; className: string }) {
  const busy = people.some(p => p.status === 'working' || p.status === 'waiting');
  return (
    <section
      className={`relative rounded-2xl bg-white/85 backdrop-blur-sm ring-1 transition-all duration-500 overflow-hidden ${className}
        ${busy ? 'ring-transparent shadow-[0_10px_30px_-12px_var(--room)]' : 'ring-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'}`}
      style={{ ['--room' as string]: room.hex + '88' }}
    >
      {/* 방 색 테두리 빛 */}
      {busy && <div className="pointer-events-none absolute inset-0 rounded-2xl ring-2 opacity-60" style={{ boxShadow: `inset 0 0 0 2px ${room.hex}55` }} />}
      <div className="h-1" style={{ background: `linear-gradient(90deg, ${room.hex}, ${room.hex}55)` }} />

      <header className="flex items-center gap-2.5 px-4 pt-3 pb-2">
        <span className="w-9 h-9 rounded-xl flex items-center justify-center text-[18px]" style={{ background: room.hex + '14' }}>{room.emoji}</span>
        <div className="min-w-0">
          <h3 className="text-[14.5px] font-extrabold text-slate-800 leading-tight">{room.name}</h3>
          <p className="text-[11.5px] text-slate-400">{room.real}</p>
        </div>
        <span className="ml-auto px-2 py-0.5 rounded-full text-[11.5px] font-bold"
          style={{ background: room.hex + '14', color: room.hex }}>{N(people.length, '명', 'person', 'people')}</span>
      </header>

      <div className="px-3 pb-4 pt-1 min-h-[150px] flex flex-wrap content-start gap-x-3 gap-y-4">
        {people.length === 0 ? (
          <div className="w-full flex flex-col items-center justify-center py-6 text-center">
            <span className="text-[22px] opacity-40">{room.emoji}</span>
            <span className="text-[12px] text-slate-400 mt-1">{room.empty}</span>
          </div>
        ) : people.map(m => <Desk key={m.id} m={m} now={now} />)}
      </div>
    </section>
  );
}

function Desk({ m, now }: { m: Member; now: number }) {
  const { selectedAgentId, inspectAgent } = useUIStore();
  const st = STATUS_KO[m.status];
  const active = m.status === 'working' || m.status === 'waiting';
  const selected = selectedAgentId === m.id;
  const fresh = m.nowAt ? now - new Date(m.nowAt).getTime() < 90_000 : false;

  return (
    <button onClick={() => inspectAgent(m.id)}
      className="amc-in group relative flex flex-col items-center w-[118px] focus:outline-none">
      {/* 말풍선: 최근에 한 일 */}
      <div className={`relative w-full mb-2 rounded-xl px-2 py-1.5 text-[11.5px] leading-[15px] text-center shadow-sm ring-1 transition
        ${active ? 'bg-white ring-slate-200 text-slate-700' : 'bg-slate-50 ring-slate-100 text-slate-400'}
        ${fresh && active ? 'animate-[amc-in_0.35s_ease-out]' : ''}`}>
        <span className="line-clamp-2 break-all">{m.now ? `${m.now.icon} ${m.now.text}` : '…'}</span>
        <span className={`absolute left-1/2 -bottom-1 w-2 h-2 -translate-x-1/2 rotate-45 ring-1 ring-inset
          ${active ? 'bg-white ring-slate-200' : 'bg-slate-50 ring-slate-100'}`} style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }} />
      </div>

      {/* 아바타 */}
      <div className="relative">
        {active && <span className="absolute -inset-1.5 rounded-[20px] animate-ping opacity-25" style={{ background: m.role.hex }} />}
        <div className={`relative w-14 h-14 rounded-2xl flex items-center justify-center text-[26px] transition-transform group-hover:-translate-y-0.5
          ${selected ? 'ring-2 ring-offset-2 ring-indigo-400' : ''}`}
          style={{ background: `linear-gradient(145deg, ${m.role.hex}26, ${m.role.hex}0d)`, boxShadow: `inset 0 0 0 1px ${m.role.hex}33` }}>
          <span className={active ? 'animate-[bob_2.4s_ease-in-out_infinite]' : 'grayscale-[30%]'}>{m.role.emoji}</span>
        </div>
        <span className={`absolute -right-1 -bottom-1 w-4 h-4 rounded-full ring-[3px] ring-white ${st.dot}`} />
      </div>

      <div className="mt-2 text-[12.5px] font-bold text-slate-800 truncate max-w-full">{m.role.label}</div>
      <div className="text-[11px] text-slate-400">{st.label}{m.nowAt ? ` · ${agoKo(m.nowAt, now)}` : ''}</div>
    </button>
  );
}
