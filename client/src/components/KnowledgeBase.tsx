import type { Chunk, KbDocument } from '@shared/rag';
import { FilePlus2, FileText, Loader2, Trash2, Upload } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, type DocSummary } from '../api';
import { cx } from '../lib/cx';
import { RichText } from './RichText';

export function KnowledgeBase({ draftTitle, onDraftUsed }: { draftTitle: string | null; onDraftUsed: () => void }) {
  const [docs, setDocs] = useState<DocSummary[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [open, setOpen] = useState<(KbDocument & { chunks: Chunk[] }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    api.listDocs().then(setDocs, (e: Error) => setError(e.message));
  }, [version]);

  useEffect(() => {
    if (!openId) return;
    api.getDoc(openId).then(setOpen, (e: Error) => setError(e.message));
  }, [openId]);

  async function remove(id: string) {
    if (!confirm('Delete this document from the knowledge base?')) return;
    try {
      await api.deleteDoc(id);
      setOpenId(null);
      setOpen(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
      <section className="rounded-3xl border border-line bg-panel p-5">
        <h2 className="text-lg font-semibold">Help-center documents</h2>
        <p className="mt-1 text-sm text-muted">Each document is split into sections that the bot can search and cite.</p>
        {error && <p className="mt-3 rounded-xl bg-glow-wash px-3 py-2 text-sm text-[#a5521b]">{error}</p>}
        {!docs ? (
          <Loader2 className="mt-6 size-5 animate-spin text-muted" />
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {docs.map((d) => (
              <li key={d.id}>
                <button
                  onClick={() => setOpenId(d.id)}
                  className={cx('flex w-full items-center gap-3 rounded-xl px-2 py-3 text-start transition hover:bg-mist', openId === d.id && 'bg-fiber-wash/50')}
                >
                  <FileText className="size-4 shrink-0 text-fiber" />
                  <span className="min-w-0 flex-1 truncate" dir="auto">
                    {d.title}
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted">{d.chunks} sections</span>
                  <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[11px]', d.source === 'custom' ? 'bg-glow-wash text-[#a5521b]' : 'bg-mist text-muted')}>
                    {d.source === 'custom' ? 'Added' : 'Built-in'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <AddDocument key={draftTitle ?? 'blank'} initialTitle={draftTitle} onAdded={() => (setVersion((v) => v + 1), onDraftUsed())} />
      </section>

      <section className="rounded-3xl border border-line bg-panel p-5">
        {!open ? (
          <p className="grid h-full min-h-60 place-items-center text-center text-muted">Select a document to see how it is chunked.</p>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold" dir="auto">
                  {open.title}
                </h2>
                <p className="text-sm text-muted">{open.chunks.length} searchable sections</p>
              </div>
              {open.source === 'custom' && (
                <button onClick={() => remove(open.id)} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm text-[#b23b1e] hover:bg-glow-wash">
                  <Trash2 className="size-4" /> Delete
                </button>
              )}
            </div>
            <ol className="mt-4 space-y-3">
              {open.chunks.map((c) => (
                <li key={c.id} className="rounded-2xl border border-line p-4">
                  <p className="font-mono text-[11px] text-muted">{c.id}</p>
                  <p className="mt-1 font-medium" dir="auto">
                    {c.heading}
                  </p>
                  <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-ink-soft" dir="auto">
                    <RichText text={c.text} />
                  </p>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </div>
  );
}

function AddDocument({ initialTitle, onAdded }: { initialTitle: string | null; onAdded: () => void }) {
  const [title, setTitle] = useState(initialTitle ? 'Customer questions' : '');
  const [content, setContent] = useState(initialTitle ? `## ${initialTitle}\nWrite the answer here…` : '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api.addDoc(title, content);
      setTitle('');
      setContent('');
      setMessage({ ok: true, text: 'Added — the bot can use it right away.' });
      onAdded();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function loadFile(file: File) {
    setContent(await file.text());
    if (!title) setTitle(file.name.replace(/\.(md|txt)$/i, '').replace(/[-_]/g, ' '));
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-3 border-t border-line pt-5" id="add-doc">
      <h3 className="flex items-center gap-2 font-semibold">
        <FilePlus2 className="size-4 text-fiber" /> Add a document
      </h3>
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title, e.g. Ramadan offers"
        aria-label="Document title"
        dir="auto"
        className="w-full rounded-xl border border-line bg-mist px-3 py-2 focus:border-fiber focus:outline-none"
      />
      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        rows={6}
        placeholder={'## Question as a heading\nThe answer in a short paragraph.\n\n## Another question\n…'}
        aria-label="Document content (markdown)"
        dir="auto"
        className="w-full rounded-xl border border-line bg-mist px-3 py-2 font-mono text-sm focus:border-fiber focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy || !title.trim() || content.trim().length < 20} className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-white disabled:opacity-40">
          {busy && <Loader2 className="size-4 animate-spin" />} Add to knowledge base
        </button>
        <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-line px-4 text-sm hover:border-fiber">
          <Upload className="size-4" /> Upload .md / .txt
          <input type="file" accept=".md,.txt,text/plain,text/markdown" className="sr-only" onChange={(e) => e.target.files?.[0] && loadFile(e.target.files[0])} />
        </label>
      </div>
      {message && <p className={cx('text-sm', message.ok ? 'text-fiber-deep' : 'text-[#b23b1e]')}>{message.text}</p>}
    </form>
  );
}
