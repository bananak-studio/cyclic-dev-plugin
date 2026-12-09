'use client';

import { useSessionStore } from '@/stores/session-store';
import { useTeam } from '@/lib/team';
import { L } from '@/lib/i18n';

/** 머리글 안의 작은 상태 표시: 연결 상태, 팀원 수, 기록 수 */
export function StatusBar() {
  const connected = useSessionStore((s) => s.connected);
  const eventCount = useSessionStore((s) => s.events.length);
  const { members } = useTeam();

  return (
    <div className="hidden lg:flex items-center gap-2 ml-4">
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-semibold ${
        connected ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
        <span className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-rose-500'}`} />
        {connected ? L('실시간 연결됨', 'Live') : L('연결 끊김', 'Disconnected')}
      </span>
      <span className="px-2.5 py-1 rounded-full text-[12px] font-semibold bg-slate-100 text-slate-600">
        {L(`팀원 ${members.length}명`, `Members: ${members.length}`)}
      </span>
      <span className="px-2.5 py-1 rounded-full text-[12px] font-semibold bg-slate-100 text-slate-600">
        {L(`기록 ${eventCount.toLocaleString()}건`, `Events: ${eventCount.toLocaleString()}`)}
      </span>
    </div>
  );
}
