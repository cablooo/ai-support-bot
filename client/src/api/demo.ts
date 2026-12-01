/**
 * Browser-only implementation for the static GitHub Pages demo. It runs the same shared
 * retrieval (BM25) and extractive answering as the server's no-API-key mode; custom
 * documents and insights are kept in localStorage.
 */
import { extractiveAnswer, noAnswerText, toSources } from '@shared/answer';
import { buildIndex, chunkDocument, MIN_CONFIDENT_SCORE, retrieve, slugify, type KbDocument } from '@shared/rag';
import { typewriter } from '@shared/stream';
import { ApiError, type Insights, type SupportApi } from './types';

const files = import.meta.glob('../../../shared/kb/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const BUILTIN: KbDocument[] = Object.entries(files)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, content]) => ({
    id: path.split('/').pop()!.replace(/^\d+-|\.md$/g, ''),
    title: content.match(/^#\s+(.*)/m)?.[1].trim() ?? path,
    content,
    source: 'builtin',
    createdAt: '2026-11-01T00:00:00.000Z',
  }));

const KEY = 'wasl.demo.v1';
interface State {
  customDocs: KbDocument[];
  insights: Insights;
}
const EMPTY: State = { customDocs: [], insights: { questions: 0, unansweredCount: 0, unanswered: [], feedback: { up: 0, down: 0 } } };

function load(): State {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return structuredClone(EMPTY);
  }
}
let state = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
const docs = () => [...BUILTIN, ...state.customDocs];
let built = buildIndex(docs());
const reindex = () => (built = buildIndex(docs()));

const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));

export const demoApi: SupportApi = {
  health: async () => ({ mode: 'demo', model: null }),

  async chat(messages, onEvent, signal) {
    const question = messages[messages.length - 1].content;
    const previous = [...messages].reverse().slice(1).find((m) => m.role === 'user')?.content;
    const hits = retrieve(built.index, question, previous);
    const confident = hits.length > 0 && hits[0].score >= MIN_CONFIDENT_SCORE;
    await wait(250);
    onEvent({ type: 'sources', sources: toSources(hits) });

    state.insights.questions += 1;
    if (!confident) {
      state.insights.unansweredCount += 1;
      state.insights.unanswered.unshift({ question, at: new Date().toISOString(), topScore: Math.round((hits[0]?.score ?? 0) * 100) / 100 });
      state.insights.unanswered = state.insights.unanswered.slice(0, 30);
    }
    save();

    const result = confident ? extractiveAnswer(question, hits) : { segments: [{ text: noAnswerText(question), cites: [] }], citations: [] };
    for await (const text of typewriter(result.segments)) {
      if (signal?.aborted) return;
      onEvent({ type: 'delta', text });
    }
    onEvent({ type: 'done', segments: result.segments, citations: result.citations, answered: confident, mode: 'demo' });
  },

  async listDocs() {
    await wait();
    return docs().map((d) => ({
      id: d.id,
      title: d.title,
      source: d.source,
      createdAt: d.createdAt,
      chunks: chunkDocument(d).length,
      characters: d.content.length,
    }));
  },
  async getDoc(id) {
    await wait();
    const doc = docs().find((d) => d.id === id);
    if (!doc) throw new ApiError('Document not found.');
    return { ...doc, chunks: chunkDocument(doc) };
  },
  async addDoc(title, content) {
    await wait();
    if (title.trim().length < 2 || content.trim().length < 20) throw new ApiError('Add a title and at least 20 characters of content.');
    const base = slugify(title);
    let id = base;
    for (let i = 2; docs().some((d) => d.id === id); i++) id = `${base}-${i}`;
    const body = /^#\s+/m.test(content) ? content : `# ${title}\n\n${content}`;
    const doc: KbDocument = { id, title: title.trim(), content: body, source: 'custom', createdAt: new Date().toISOString() };
    state.customDocs.push(doc);
    save();
    reindex();
    return doc;
  },
  async deleteDoc(id) {
    await wait();
    if (BUILTIN.some((d) => d.id === id)) throw new ApiError('Built-in documents can’t be deleted.');
    state.customDocs = state.customDocs.filter((d) => d.id !== id);
    save();
    reindex();
  },
  async feedback(vote) {
    state.insights.feedback[vote] += 1;
    save();
  },
  async insights() {
    await wait();
    return structuredClone(state.insights);
  },
};

export function resetDemo() {
  localStorage.removeItem(KEY);
  state = load();
  reindex();
  location.reload();
}
