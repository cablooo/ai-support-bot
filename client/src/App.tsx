import { BarChart3, BookOpen, MessagesSquare, RotateCcw, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from './api';
import { resetDemo } from './api/demo';
import { Chat } from './components/Chat';
import { InsightsView } from './components/InsightsView';
import { KnowledgeBase } from './components/KnowledgeBase';
import { cx } from './lib/cx';

type Tab = 'chat' | 'kb' | 'insights';

export default function App() {
  const [tab, setTab] = useState<Tab>('chat');
  const [health, setHealth] = useState<{ mode: 'claude' | 'demo'; model: string | null } | null>(null);
  const [draft, setDraft] = useState<string | null>(null);

  useEffect(() => {
    api.health().then(setHealth, () => setHealth(null));
  }, []);

  const tabs: { id: Tab; label: string; icon: typeof BookOpen }[] = [
    { id: 'chat', label: 'Assistant', icon: MessagesSquare },
    { id: 'kb', label: 'Knowledge base', icon: BookOpen },
    { id: 'insights', label: 'Insights', icon: BarChart3 },
  ];

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" className="size-9" aria-hidden>
              <rect width="32" height="32" rx="9" fill="#0b1b2b" />
              <path d="M7 12c5-5 13-5 18 0M10 16c3.5-3.4 8.5-3.4 12 0M13 20c1.7-1.6 4.3-1.6 6 0" stroke="#00a3b8" strokeWidth="2.2" fill="none" strokeLinecap="round" />
              <circle cx="16" cy="24" r="1.8" fill="#ff8a3d" />
            </svg>
            <div className="leading-tight">
              <p className="font-semibold">Wasl Fiber</p>
              <p className="text-xs text-muted">Support assistant</p>
            </div>
          </div>
          <nav className="flex gap-1" aria-label="Sections">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-current={tab === id ? 'page' : undefined}
                className={cx('inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm transition', tab === id ? 'bg-ink text-white' : 'text-ink-soft hover:bg-mist')}
              >
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-2 text-xs">
            {health && (
              <span
                className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1.5', health.mode === 'claude' ? 'bg-fiber-wash text-fiber-deep' : 'bg-glow-wash text-[#a5521b]')}
                title={health.mode === 'claude' ? 'Answers are written by Claude from the retrieved sections' : 'No API key: answers are extracted directly from the retrieved sections'}
              >
                <Sparkles className="size-3.5" />
                {health.mode === 'claude' ? `Claude · ${health.model}` : 'Demo mode · extractive answers'}
              </span>
            )}
            {__DEMO__ && (
              <button onClick={resetDemo} className="inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-muted hover:text-ink" title="Reset demo data">
                <RotateCcw className="size-3.5" /> Reset
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl min-h-0 flex-1 flex-col px-5 py-5 lg:h-[calc(100dvh-65px)]">
        {tab === 'chat' && <Chat />}
        {tab === 'kb' && <KnowledgeBase draftTitle={draft} onDraftUsed={() => setDraft(null)} />}
        {tab === 'insights' && (
          <InsightsView
            onAddAnswer={(q) => {
              setDraft(q);
              setTab('kb');
            }}
          />
        )}
      </main>
    </div>
  );
}
