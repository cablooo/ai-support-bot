import { SUGGESTED_QUESTIONS, type ChatTurn, type Citation, type Segment, type StreamEvent } from '@shared/answer';
import { ArrowUp, BookOpenText, Headset, RotateCcw, Square, ThumbsDown, ThumbsUp, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../api';
import { cx } from '../lib/cx';
import { RichText } from './RichText';

type Source = Extract<StreamEvent, { type: 'sources' }>['sources'][number];

interface Message {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  status?: 'streaming' | 'done' | 'error';
  sources?: Source[];
  segments?: Segment[];
  citations?: Citation[];
  answered?: boolean;
  notice?: string;
  vote?: 'up' | 'down';
}

let nextId = 1;

export function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const update = (id: number, patch: Partial<Message> | ((m: Message) => Partial<Message>)) =>
    setMessages((all) => all.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m)));

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    const history: ChatTurn[] = messages
      .filter((m) => m.status !== 'error' && m.text)
      .map((m) => ({ role: m.role, content: m.text }));
    const user: Message = { id: nextId++, role: 'user', text: q };
    const bot: Message = { id: nextId++, role: 'assistant', text: '', status: 'streaming' };
    setMessages((all) => [...all, user, bot]);
    setSelected(bot.id);
    setHighlight(null);
    setInput('');
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await api.chat(
        [...history, { role: 'user', content: q }],
        (event) => {
          if (event.type === 'sources') update(bot.id, { sources: event.sources });
          else if (event.type === 'delta') update(bot.id, (m) => ({ text: m.text + event.text }));
          else if (event.type === 'error') update(bot.id, { notice: event.message, text: '' });
          else if (event.type === 'done')
            update(bot.id, {
              status: 'done',
              segments: event.segments,
              citations: event.citations,
              answered: event.answered,
              text: event.segments.map((s) => s.text).join(''),
            });
        },
        controller.signal,
      );
      update(bot.id, (m) => (m.status === 'streaming' ? { status: 'done' } : {}));
    } catch (err) {
      update(bot.id, { status: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void ask(input);
  }

  const active = messages.find((m) => m.id === selected && m.role === 'assistant');

  return (
    <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[1fr_340px]">
      <section className="flex min-h-[70dvh] flex-col overflow-hidden rounded-3xl border border-line bg-panel lg:min-h-0">
        <div className="thin-scroll flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          {messages.length === 0 ? (
            <Welcome onPick={ask} />
          ) : (
            <ol className="mx-auto flex max-w-3xl flex-col gap-5">
              {messages.map((m) =>
                m.role === 'user' ? (
                  <li key={m.id} className="animate-in max-w-[85%] self-end rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-white" dir="auto">
                    {m.text}
                  </li>
                ) : (
                  <BotMessage
                    key={m.id}
                    message={m}
                    selected={m.id === selected}
                    onSelect={() => setSelected(m.id)}
                    onCite={(chunkId) => {
                      setSelected(m.id);
                      setHighlight(chunkId);
                    }}
                    onVote={(vote) => {
                      update(m.id, { vote });
                      void api.feedback(vote);
                    }}
                  />
                ),
              )}
            </ol>
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={submit} className="border-t border-line bg-panel p-3 sm:p-4">
          <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-line bg-mist p-2 focus-within:border-fiber">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void ask(input);
                }
              }}
              rows={1}
              dir="auto"
              maxLength={1000}
              placeholder="Ask about plans, billing, installation, Wi-Fi… (English or العربية)"
              aria-label="Your question"
              className="field-sizing-content max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 focus:outline-none"
            />
            {messages.length > 0 && !busy && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setSelected(null);
                }}
                title="New conversation"
                className="grid size-10 place-items-center rounded-xl text-muted hover:bg-panel hover:text-ink"
              >
                <RotateCcw className="size-4" />
              </button>
            )}
            {busy ? (
              <button type="button" onClick={() => abortRef.current?.abort()} aria-label="Stop" className="grid size-10 place-items-center rounded-xl bg-ink text-white">
                <Square className="size-3.5 fill-current" />
              </button>
            ) : (
              <button type="submit" disabled={!input.trim()} aria-label="Send" className="grid size-10 place-items-center rounded-xl bg-fiber text-white transition hover:bg-fiber-deep disabled:opacity-40">
                <ArrowUp className="size-5" />
              </button>
            )}
          </div>
        </form>
      </section>

      <SourcesPanel message={active} highlight={highlight} />
    </div>
  );
}

function Welcome({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div className="strands mx-auto flex h-full max-w-2xl flex-col justify-center rounded-3xl px-2 py-10">
      <span className="grid size-14 place-items-center rounded-2xl bg-ink text-fiber">
        <Headset className="size-7" />
      </span>
      <h1 className="mt-6 text-4xl font-semibold tracking-tight">How can we help today?</h1>
      <p className="mt-3 max-w-lg text-lg text-ink-soft">
        I answer from the Wasl Fiber help center and show you exactly where each answer comes from.
      </p>
      <div className="mt-8 grid gap-2 sm:grid-cols-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            onClick={() => onPick(q)}
            dir="auto"
            className="rounded-2xl border border-line bg-panel px-4 py-3 text-start text-[15px] text-ink-soft transition hover:border-fiber hover:text-ink"
          >
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

function BotMessage({
  message: m,
  selected,
  onSelect,
  onCite,
  onVote,
}: {
  message: Message;
  selected: boolean;
  onSelect: () => void;
  onCite: (chunkId: string) => void;
  onVote: (v: 'up' | 'down') => void;
}) {
  const [handoff, setHandoff] = useState(false);
  return (
    <li className="animate-in flex gap-3">
      <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-xl bg-ink text-xs font-bold text-fiber">W</span>
      <div className="min-w-0 flex-1">
        <div
          onClick={onSelect}
          className={cx(
            'rounded-2xl rounded-tl-md border px-4 py-3 transition',
            selected ? 'border-fiber/50 bg-fiber-wash/40' : 'border-line bg-panel',
            m.status === 'error' && 'border-glow/40 bg-glow-wash',
          )}
        >
          {m.notice && (
            <p className="mb-2 flex items-start gap-2 text-sm text-[#a5521b]">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" /> {m.notice}
            </p>
          )}
          {m.status === 'streaming' && !m.text && <p className="text-muted">Searching the help center…</p>}
          <div className="leading-relaxed whitespace-pre-wrap text-ink-soft" dir="auto">
            {m.status === 'done' && m.segments
              ? m.segments.map((s, i) => (
                  <span key={i}>
                    <RichText text={s.text} />
                    {s.cites.map((n) => {
                      const c = m.citations?.find((x) => x.n === n);
                      return (
                        <button
                          key={n}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (c) onCite(c.chunkId);
                          }}
                          title={c ? `${c.docTitle} › ${c.heading}` : undefined}
                          className="mx-0.5 inline-grid h-5 min-w-5 -translate-y-1 place-items-center rounded-md bg-fiber px-1 align-baseline font-mono text-[10px] font-semibold text-white hover:bg-fiber-deep"
                        >
                          {n}
                        </button>
                      );
                    })}
                  </span>
                ))
              : <RichText text={m.text} />}
            {m.status === 'streaming' && m.text && <span className="animate-blink ms-0.5 inline-block h-4 w-1.5 translate-y-0.5 bg-fiber" />}
          </div>
        </div>

        {m.status === 'done' && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
            {m.answered === false ? (
              handoff ? (
                <span className="rounded-full bg-fiber-wash px-3 py-1 text-fiber-deep">An agent will call you back within 30 minutes (demo).</span>
              ) : (
                <button onClick={() => setHandoff(true)} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-panel px-3 py-1 text-ink hover:border-fiber">
                  <Headset className="size-3.5" /> Talk to a human
                </button>
              )
            ) : (
              <>
                <span>Was this helpful?</span>
                {(['up', 'down'] as const).map((v) => {
                  const Icon = v === 'up' ? ThumbsUp : ThumbsDown;
                  return (
                    <button
                      key={v}
                      disabled={!!m.vote}
                      onClick={() => onVote(v)}
                      aria-label={v === 'up' ? 'Helpful' : 'Not helpful'}
                      className={cx('grid size-7 place-items-center rounded-full', m.vote === v ? 'bg-ink text-white' : 'hover:bg-mist disabled:opacity-40')}
                    >
                      <Icon className="size-3.5" />
                    </button>
                  );
                })}
                {!!m.sources?.length && (
                  <button onClick={onSelect} className="ms-1 inline-flex items-center gap-1 hover:text-ink lg:hidden">
                    <BookOpenText className="size-3.5" /> Sources
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function SourcesPanel({ message, highlight }: { message?: Message; highlight: string | null }) {
  const sources = message?.sources ?? [];
  const cited = new Set(message?.citations?.map((c) => c.chunkId));
  return (
    <aside className="thin-scroll flex max-h-[70dvh] flex-col overflow-y-auto rounded-3xl border border-line bg-panel p-5 lg:max-h-none">
      <h2 className="flex items-center gap-2 font-semibold">
        <BookOpenText className="size-4 text-fiber" /> Sources
      </h2>
      <p className="mt-1 text-sm text-muted">Help-center sections retrieved for the selected answer, best match first.</p>
      {sources.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">Ask a question to see where the answer comes from.</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {sources.map((s, i) => {
            const n = message?.citations?.find((c) => c.chunkId === s.chunkId)?.n;
            return (
              <li
                key={s.chunkId}
                className={cx(
                  'rounded-2xl border p-3.5 text-sm transition',
                  highlight === s.chunkId ? 'border-fiber bg-fiber-wash/60 ring-2 ring-fiber/30' : 'border-line',
                  !cited.has(s.chunkId) && message?.status === 'done' && 'opacity-60',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted">{s.docTitle}</span>
                  <span className="font-mono text-[10px] text-muted" title="BM25 relevance score">
                    {n ? <b className="me-1 rounded bg-fiber px-1 text-white">{n}</b> : `#${i + 1}`} {s.score.toFixed(1)}
                  </span>
                </div>
                <p className="mt-1 font-medium text-ink" dir="auto">
                  {s.heading}
                </p>
                <p className="mt-1.5 line-clamp-6 text-ink-soft" dir="auto">
                  <RichText text={s.text} />
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </aside>
  );
}
