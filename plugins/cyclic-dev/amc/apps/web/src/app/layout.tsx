import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: process.env.NEXT_PUBLIC_TEAM_TITLE?.trim() || 'AI Agent 개발 팀',
  description: 'AI 에이전트 팀이 지금 무슨 일을 하고 있는지 실시간으로 보여 주는 화면',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body className="min-h-screen text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
