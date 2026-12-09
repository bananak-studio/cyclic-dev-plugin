'use client';

import { useEffect, useRef, useState } from 'react';
import { useTeam } from '@/lib/team';
import { isFinished } from '@/lib/rooms';

const KEY = 'amc.notify';

/**
 * 다른 창을 보고 있어도 알 수 있게:
 *  - 브라우저 탭 제목에 "🙋 확인 필요" / "N명 일하는 중"을 표시
 *  - 알림을 켜 두면, 리더가 내 확인을 기다리기 시작할 때와 팀원이 모두 일을 끝냈을 때 데스크톱 알림
 */
export function AttentionBell({ title }: { title: string }) {
  const { members, progress } = useTeam();
  const [on, setOn] = useState(false);
  const prev = useRef<{ ask: boolean; busy: number } | null>(null);

  const busy = members.filter(m => m.id !== 'main' && !isFinished(m) && (m.status === 'working' || m.status === 'waiting')).length;
  const ask = progress.needsHuman;

  useEffect(() => {
    setOn(localStorage.getItem(KEY) === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted');
  }, []);

  // 탭 제목
  useEffect(() => {
    document.title = ask ? `🙋 확인 필요 · ${title}` : busy > 0 ? `(${busy}명 일하는 중) ${title}` : title;
  }, [ask, busy, title]);

  // 상태가 바뀌는 순간에만 알림
  useEffect(() => {
    const p = prev.current;
    prev.current = { ask, busy };
    if (!p || !on || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (ask && !p.ask) notify('🙋 확인이 필요해요', '리더가 내 답을 기다리고 있습니다.');
    else if (p.busy > 0 && busy === 0 && !ask) notify('✅ 팀원이 모두 일을 끝냈어요', '결과를 확인해 보세요.');
  }, [ask, busy, on]);

  async function toggle() {
    if (typeof Notification === 'undefined') { alert('이 브라우저는 데스크톱 알림을 지원하지 않습니다.'); return; }
    if (on) { setOn(false); localStorage.setItem(KEY, '0'); return; }
    const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    if (perm !== 'granted') { alert('브라우저에서 알림이 차단되어 있습니다. 주소창 왼쪽의 사이트 설정에서 알림을 허용해 주세요.'); return; }
    setOn(true); localStorage.setItem(KEY, '1');
    notify('🔔 알림을 켰어요', '확인이 필요하거나 팀이 일을 마치면 알려 드립니다.');
  }

  return (
    <button onClick={toggle} title={on ? '알림 끄기' : '확인이 필요하거나 일이 끝나면 데스크톱 알림 받기'}
      className={`relative px-3 h-9 text-[13px] font-semibold rounded-xl transition-colors ${
        on ? 'bg-amber-100 text-amber-800 hover:bg-amber-200' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
      {on ? '🔔 알림 켜짐' : '🔕 알림'}
      {ask && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-white animate-pulse" />}
    </button>
  );
}

function notify(title: string, body: string) {
  try {
    const n = new Notification(title, { body, tag: 'amc' });
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* 무시 */ }
}
