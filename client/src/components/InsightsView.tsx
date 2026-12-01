import { FilePlus2, Loader2, MessageCircleQuestion, ThumbsUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type Insights } from '../api';

export function InsightsView({ onAddAnswer }: { onAddAnswer: (question: string) => void }) {
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.insights().then(setData, (e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="rounded-2xl bg-glow-wash p-4 text-[#a5521b]">{error}</p>;
  if (!data) return <Loader2 className="size-5 animate-spin text-muted" />;

  const votes = data.feedback.up + data.feedback.down;
  const tiles = [
    { label: 'Questions asked', value: data.questions.toLocaleString() },
    { label: 'Answered from the help center', value: data.questions ? `${Math.round(((data.questions - data.unansweredCount) / data.questions) * 100)}%` : '—' },
    { label: 'Not covered yet', value: data.unansweredCount.toLocaleString() },
    { label: 'Helpful votes', value: votes ? `${Math.round((data.feedback.up / votes) * 100)}% of ${votes}` : '—' },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-line bg-panel p-4">
            <p className="text-sm text-muted">{t.label}</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight">{t.value}</p>
          </div>
        ))}
      </div>
      <section className="rounded-3xl border border-line bg-panel p-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <MessageCircleQuestion className="size-5 text-glow" /> Questions the help center doesn’t cover
        </h2>
        <p className="mt-1 text-sm text-muted">The bot declined these because no section matched well. Each one is a gap worth documenting.</p>
        {data.unanswered.length === 0 ? (
          <p className="mt-6 flex items-center gap-2 text-sm text-fiber-deep">
            <ThumbsUp className="size-4" /> Nothing yet — try asking something the FAQ doesn’t cover, like “Do you sell iPhones?”.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {data.unanswered.map((u, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1" dir="auto">
                  {u.question}
                </span>
                <span className="font-mono text-xs text-muted">{new Date(u.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                <button onClick={() => onAddAnswer(u.question)} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-sm hover:border-fiber">
                  <FilePlus2 className="size-3.5" /> Write an answer
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
