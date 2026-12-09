'use client';

import { useWebSocket } from '@/hooks/useWebSocket';
import { useSimulation } from '@/hooks/useSimulation';
import { useUIStore } from '@/stores/ui-store';
import { StatusBar } from '@/components/dashboard/StatusBar';
import { SessionList } from '@/components/dashboard/SessionList';
import { CommunicationGraph } from '@/components/graphs/CommunicationGraph';
import { PastelPixelOffice } from '@/components/visualization/PastelPixelOffice';
import { AgentInspector } from '@/components/inspectors/AgentInspector';
import { FileActivityInspector } from '@/components/inspectors/FileActivityInspector';
import { EventLog } from '@/components/inspectors/EventLog';
import { TimelineBar } from '@/components/timeline/TimelineBar';
import { ScrumPanel } from '@/components/dashboard/ScrumPanel';
import { ActivityFeed } from '@/components/dashboard/ActivityFeed';
import { BehaviorInsights } from '@/components/analytics/BehaviorInsights';
import { WorkflowStrip } from '@/components/team/WorkflowStrip';
import { ForecastCard } from '@/components/team/ForecastCard';
import { TeamNow } from '@/components/team/TeamNow';
import { ModernOffice } from '@/components/team/ModernOffice';
import { useEffect } from 'react';
import { AttentionBell } from '@/components/dashboard/AttentionBell';
import { TeamTitle } from '@/components/dashboard/TeamTitle';
import { useTeamTitle } from '@/lib/title';
import { LangToggle } from '@/components/dashboard/LangToggle';
import { L, useLang } from '@/lib/i18n';
import { LayoutGrid } from '@/components/dashboard/LayoutGrid';
import { setLayoutEditing, useLayoutEditing } from '@/lib/layout';


export default function DashboardPage() {
  useWebSocket();
  const { state: worldState } = useSimulation();
  const { view, setView, inspectorOpen, toggleInspector, sessionsOpen, officeStyle, setOfficeStyle, hydrate } = useUIStore();
  useEffect(() => { hydrate(); }, [hydrate]);
  const { title, save: saveTitle } = useTeamTitle();
  const lang = useLang();
  const editingLayout = useLayoutEditing();
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);

  return (
    <div className="flex flex-col h-screen">
      {/* 머리글 */}
      <header className="flex items-center gap-4 px-6 h-16 bg-white/90 backdrop-blur border-b border-slate-200/70 flex-shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 flex items-center justify-center text-white text-xl shadow-md shadow-indigo-500/20">
            🤖
          </div>
          <div className="min-w-0">
            <TeamTitle title={title} onSave={saveTitle} />
            <p className="text-[12px] text-slate-500 truncate">{L('AI 에이전트들이 지금 무슨 일을 하고 있는지 한눈에 봅니다', 'See what your AI agents are doing at a glance')}</p>
          </div>
        </div>

        <StatusBar />

        <div className="flex items-center gap-2 ml-auto">
          <AttentionBell title={title} />
          <LangToggle />
          <ViewToggle view={view} onChange={setView} />
          <button onClick={() => setLayoutEditing(!editingLayout)}
            title={L('가운데 카드의 순서·너비·숨김을 바꿉니다', 'Rearrange, resize or hide the cards')}
            className={`px-3 h-9 text-[13px] font-semibold rounded-xl transition-colors ${
              editingLayout ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
            {editingLayout ? L('✅ 배치 완료', '✅ Done') : L('✏️ 배치', '✏️ Layout')}
          </button>
          <button
            onClick={toggleInspector}
            className={`px-3.5 h-9 text-[13px] font-semibold rounded-xl transition-colors ${
              inspectorOpen
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {inspectorOpen ? L('팀원 상세 닫기', 'Close details') : L('팀원 상세', 'Member details')}
          </button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* 왼쪽: 작업 세션 */}
        <aside className={`${sessionsOpen ? 'w-60' : 'w-14'} transition-[width] duration-300 border-r border-slate-200/70 bg-white/60 flex-shrink-0 overflow-hidden`}>
          <SessionList />
        </aside>

        {/* 가운데 */}
        <main className="flex-1 overflow-y-auto">
          <div className="p-5 space-y-5 max-w-[1600px] mx-auto">
            {/* [local] 카드 배치는 사용자가 바꿀 수 있음 (머리글의 ✏️ 배치) */}
            <LayoutGrid cards={[
              { id: 'workflow', title: () => L('진행 단계', 'Workflow stages'), span: 2, show: true, render: () => <WorkflowStrip /> },
              { id: 'forecast', title: () => L('예상 남은 시간', 'Time estimate'), span: 2, show: true, render: () => <ForecastCard /> },
              { id: 'office', title: () => L('가상 사무실', 'Virtual office'), span: 2, show: view === '3d' || view === 'split', render: () => (
                <section>
                  <div className="flex items-center justify-between mb-2.5 px-1 gap-3">
                    <div>
                      <h2 className="text-[15px] font-bold text-slate-800">{L('가상 사무실', 'Virtual office')}</h2>
                      <p className="text-[12px] text-slate-400">{L('팀원을 누르면 오른쪽에 자세히 나옵니다', 'Click a member to see details on the right')}</p>
                    </div>
                    <div className="flex p-1 rounded-xl bg-slate-100">
                      {([['modern', L('✨ 기본', '✨ Classic')], ['retro', L('👾 픽셀 사무실', '👾 Pixel office')]] as const).map(([v, label]) => (
                        <button key={v} onClick={() => setOfficeStyle(v)}
                          className={`px-3 h-7 text-[12.5px] rounded-lg font-semibold transition-all ${
                            officeStyle === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {officeStyle === 'modern' ? <ModernOffice /> : <PastelPixelOffice />}
                </section>
              ) },
              // 사무실 화면에서는 사무실에 이미 팀원이 나오므로 카드 목록은 분석 화면에서만
              { id: 'team', title: () => L('팀원 카드', 'Team cards'), span: 2, show: view === 'dashboard', render: () => <TeamNow /> },
              { id: 'activity', title: () => L('활동 기록', 'Activity feed'), span: 1, show: view !== '3d', render: () => <ActivityFeed /> },
              { id: 'comms', title: () => L('누가 누구와 이야기했나', 'Who talked to whom'), span: 1, show: view !== '3d', render: () => <CommunicationGraph worldState={worldState} /> },
              { id: 'insights', title: () => L('행동 분석', 'Behavior insights'), span: 2, show: view !== '3d', render: () => <BehaviorInsights /> },
              { id: 'files', title: () => L('파일 작업', 'File activity'), span: 1, show: view !== '3d', render: () => <FileActivityInspector worldState={worldState} /> },
              { id: 'events', title: () => L('이벤트 기록', 'Event log'), span: 1, show: view !== '3d', render: () => <EventLog /> },
              { id: 'timeline', title: () => L('타임라인', 'Timeline'), span: 2, show: view !== '3d', render: () => <TimelineBar /> },
            ]} />
          </div>
        </main>

        {/* 오른쪽: 진행 보드 또는 팀원 상세 */}
        <aside className="w-[340px] border-l border-slate-200/70 bg-white flex-shrink-0 overflow-y-auto">
          {inspectorOpen ? <AgentInspector worldState={worldState} /> : <ScrumPanel />}
        </aside>
      </div>
    </div>
  );
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between mb-2.5 px-1">
      <h2 className="text-[15px] font-bold text-slate-800">{title}</h2>
      {hint && <span className="text-[12px] text-slate-400">{hint}</span>}
    </div>
  );
}

function ViewToggle({
  view,
  onChange,
}: {
  view: string;
  onChange: (v: 'dashboard' | '3d' | 'split') => void;
}) {
  const options = [
    { value: '3d' as const, label: L('🏢 사무실', '🏢 Office') },
    { value: 'dashboard' as const, label: L('📊 분석', '📊 Analytics') },
    { value: 'split' as const, label: L('🧩 함께 보기', '🧩 Both') },
  ];

  return (
    <div className="flex p-1 rounded-xl bg-slate-100">
      {options.map((opt) => (
        <button
          key={opt.value}
          onClick={() => onChange(opt.value)}
          className={`px-3 h-7 text-[13px] rounded-lg font-semibold transition-all ${
            view === opt.value
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
