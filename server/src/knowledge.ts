/** The knowledge base (built-in FAQ files + documents added through the UI) and usage insights, persisted as JSON. */
import fs from 'node:fs';
import path from 'node:path';
import { buildIndex, chunkDocument, slugify, type Bm25Index, type Chunk, type KbDocument } from '../../shared/rag';
import { AppError } from '../../shared/errors';

interface Unanswered {
  question: string;
  at: string;
  topScore: number;
}

interface StoreData {
  customDocs: KbDocument[];
  questions: number;
  unanswered: Unanswered[];
  feedback: { up: number; down: number };
}

const EMPTY: StoreData = { customDocs: [], questions: 0, unanswered: [], feedback: { up: 0, down: 0 } };

export function createKnowledgeBase(kbDir: string, dataDir: string | null) {
  const builtin: KbDocument[] = fs
    .readdirSync(kbDir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => {
      const content = fs.readFileSync(path.join(kbDir, f), 'utf8');
      return {
        id: f.replace(/^\d+-|\.md$/g, ''),
        title: content.match(/^#\s+(.*)/m)?.[1].trim() ?? f,
        content,
        source: 'builtin',
        createdAt: fs.statSync(path.join(kbDir, f)).mtime.toISOString(),
      };
    });

  const file = dataDir ? path.join(dataDir, 'store.json') : null;
  let data: StoreData = structuredClone(EMPTY);
  if (file && fs.existsSync(file)) {
    try {
      data = { ...EMPTY, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
    } catch {
      console.warn('Could not read store.json — starting fresh.');
    }
  }

  const save = () => {
    if (!file) return; // in-memory (tests)
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file); // atomic replace
  };

  let built: { index: Bm25Index; chunks: Chunk[] } = buildIndex([...builtin, ...data.customDocs]);
  const reindex = () => (built = buildIndex([...builtin, ...data.customDocs]));
  const allDocs = () => [...builtin, ...data.customDocs];

  return {
    get index() {
      return built.index;
    },
    get chunks() {
      return built.chunks;
    },
    list() {
      return allDocs().map((d) => ({
        id: d.id,
        title: d.title,
        source: d.source,
        createdAt: d.createdAt,
        chunks: chunkDocument(d).length,
        characters: d.content.length,
      }));
    },
    get(id: string) {
      const doc = allDocs().find((d) => d.id === id);
      if (!doc) throw new AppError(404, 'not_found', 'Document not found.');
      return { ...doc, chunks: chunkDocument(doc) };
    },
    add(title: string, content: string): KbDocument {
      const base = slugify(title);
      let id = base;
      for (let i = 2; allDocs().some((d) => d.id === id); i++) id = `${base}-${i}`;
      const body = /^#\s+/m.test(content) ? content : `# ${title}\n\n${content}`;
      const doc: KbDocument = { id, title, content: body, source: 'custom', createdAt: new Date().toISOString() };
      data.customDocs.push(doc);
      save();
      reindex();
      return doc;
    },
    remove(id: string) {
      if (builtin.some((d) => d.id === id)) throw new AppError(403, 'builtin', 'Built-in documents can’t be deleted.');
      const before = data.customDocs.length;
      data.customDocs = data.customDocs.filter((d) => d.id !== id);
      if (data.customDocs.length === before) throw new AppError(404, 'not_found', 'Document not found.');
      save();
      reindex();
    },
    recordQuestion(question: string, answered: boolean, topScore: number) {
      data.questions += 1;
      if (!answered) {
        data.unanswered.unshift({ question, at: new Date().toISOString(), topScore: Math.round(topScore * 100) / 100 });
        data.unanswered = data.unanswered.slice(0, 100);
      }
      save();
    },
    recordFeedback(vote: 'up' | 'down') {
      data.feedback[vote] += 1;
      save();
    },
    insights() {
      return {
        questions: data.questions,
        unansweredCount: data.unanswered.length,
        unanswered: data.unanswered.slice(0, 30),
        feedback: data.feedback,
      };
    },
  };
}

export type KnowledgeBase = ReturnType<typeof createKnowledgeBase>;
