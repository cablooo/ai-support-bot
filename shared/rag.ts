/**
 * Retrieval for the help-desk bot: chunk markdown FAQ documents by heading, index them
 * with BM25, and rank chunks for a question. Pure TypeScript, so the same code runs in
 * the Node server and in the browser demo. Handles English and Arabic text.
 */

export interface KbDocument {
  id: string;
  title: string;
  content: string;
  source: 'builtin' | 'custom';
  createdAt: string;
}

export interface Chunk {
  id: string;
  docId: string;
  docTitle: string;
  heading: string;
  text: string;
}

export interface Hit {
  chunk: Chunk;
  score: number;
}

/* ------------------------------------------------------------------ chunking */

/** Splits a markdown document into one chunk per `##` section (falls back to paragraphs). */
export function chunkDocument(doc: Pick<KbDocument, 'id' | 'title' | 'content'>): Chunk[] {
  const lines = doc.content.replace(/\r\n/g, '\n').split('\n');
  const title = lines.find((l) => /^#\s+/.test(l))?.replace(/^#\s+/, '').trim() || doc.title;
  const chunks: Chunk[] = [];
  let heading = title;
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join('\n').trim();
    if (text) {
      // Very long sections are split on paragraphs so each chunk stays focused.
      const parts = text.length > 1200 ? text.split(/\n\s*\n/) : [text];
      for (const part of parts) {
        chunks.push({ id: `${doc.id}#${chunks.length + 1}`, docId: doc.id, docTitle: title, heading, text: part.trim() });
      }
    }
    buffer = [];
  };

  for (const line of lines) {
    if (/^#\s+/.test(line)) continue;
    const h = line.match(/^#{2,4}\s+(.*)/);
    if (h) {
      flush();
      heading = h[1].trim();
    } else {
      buffer.push(line);
    }
  }
  flush();
  return chunks;
}

/* ------------------------------------------------------------------ tokenising */

const STOP_EN = new Set(
  'a an the and or but if then of to in on at by for with from as is are was were be been being do does did can could will would should i me my we our you your it its this that these those there here what which who whom how when where why not no yes so than too very just about into over after before up down out any all some more most also please hi hello thanks thank'.split(
    ' ',
  ),
);
const STOP_AR = new Set('في من على الى إلى عن مع هل ما ماذا كيف كم هو هي هذا هذه ذلك تلك التي الذي و او أو ثم لا نعم قد كان يكون أن ان لي لك عند'.split(' '));

/** Unifies Arabic letter forms and removes diacritics so spelling variants still match. */
export function normalizeArabic(text: string): string {
  return text
    .replace(/[ً-ٰٟـ]/g, '') // harakat, tatweel
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}

function stem(token: string): string {
  if (/^[a-z]+$/.test(token) && token.length > 4) {
    return token.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '').replace(/e$/, '');
  }
  if (/[؀-ۿ]/.test(token) && token.length > 4) {
    return token.replace(/^(ال|وال|بال|كال|فال)/, '').replace(/(ات|ون|ين|ها|هم)$/, '');
  }
  return token;
}

export function tokenize(text: string): string[] {
  return normalizeArabic(text.toLowerCase())
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_EN.has(t) && !STOP_AR.has(t))
    .map(stem);
}

/* ------------------------------------------------------------------ BM25 */

export class Bm25Index {
  private docs: { chunk: Chunk; tf: Map<string, number>; length: number }[] = [];
  private df = new Map<string, number>();
  private avgLength = 0;

  constructor(
    chunks: Chunk[],
    private k1 = 1.4,
    private b = 0.75,
  ) {
    for (const chunk of chunks) {
      // Headings and document titles carry a lot of meaning — count them twice.
      const tokens = tokenize(`${chunk.heading} ${chunk.heading} ${chunk.docTitle} ${chunk.text}`);
      const tf = new Map<string, number>();
      tokens.forEach((t) => tf.set(t, (tf.get(t) ?? 0) + 1));
      tf.forEach((_, t) => this.df.set(t, (this.df.get(t) ?? 0) + 1));
      this.docs.push({ chunk, tf, length: tokens.length });
    }
    this.avgLength = this.docs.reduce((s, d) => s + d.length, 0) / Math.max(1, this.docs.length);
  }

  get size() {
    return this.docs.length;
  }

  search(query: string, limit = 4): Hit[] {
    const terms = [...new Set(tokenize(query))];
    if (terms.length === 0) return [];
    const n = this.docs.length;
    return this.docs
      .map(({ chunk, tf, length }) => {
        let score = 0;
        for (const term of terms) {
          const f = tf.get(term);
          if (!f) continue;
          const df = this.df.get(term) ?? 0;
          const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
          score += (idf * f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * length) / this.avgLength));
        }
        return { chunk, score };
      })
      .filter((h) => h.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
}

/** Below this BM25 score the bot says it doesn't know instead of guessing. */
export const MIN_CONFIDENT_SCORE = 4;

// Arabic connectives skip word boundaries: in JavaScript regexes they only recognise ASCII letters.
const FOLLOW_UP = /^(?:(?:and|also|what about|how about|then|so)\b|و|طيب|وماذا|وكم)|\b(?:it|that|this|they|them|those)\b/i;

/** "and the price?", "what about Jeddah?" — short questions that only make sense with the previous one. */
export function isFollowUp(question: string): boolean {
  return tokenize(question).length < 4 && FOLLOW_UP.test(question.trim());
}

/**
 * Searches for the question on its own first. Only when that isn't confident and the
 * question reads like a follow-up does it borrow context from the previous question —
 * so an unrelated new question is never answered with the last topic's sources.
 */
export function retrieve(index: Bm25Index, question: string, previousQuestion?: string, limit = 4): Hit[] {
  const hits = index.search(question, limit);
  const confident = hits.length > 0 && hits[0].score >= MIN_CONFIDENT_SCORE;
  if (confident || !previousQuestion || !isFollowUp(question)) return hits;
  return index.search(`${previousQuestion} ${question}`, limit);
}

export function buildIndex(docs: KbDocument[]): { index: Bm25Index; chunks: Chunk[] } {
  const chunks = docs.flatMap(chunkDocument);
  return { index: new Bm25Index(chunks), chunks };
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'doc'
  );
}
