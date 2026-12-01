/**
 * Answer shapes shared by the server and the browser demo, plus the extractive
 * "mock mode" answerer used when no LLM API key is configured.
 */
import { tokenize, type Chunk, type Hit } from './rag';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface Citation {
  /** 1-based number shown in the answer, e.g. [2] */
  n: number;
  chunkId: string;
  docTitle: string;
  heading: string;
  quote: string;
}

/** The answer as text segments, each followed by the citation numbers that support it. */
export interface Segment {
  text: string;
  cites: number[];
}

export type Mode = 'claude' | 'demo';

export type StreamEvent =
  | { type: 'sources'; sources: { chunkId: string; docTitle: string; heading: string; text: string; score: number }[] }
  | { type: 'delta'; text: string }
  | { type: 'done'; segments: Segment[]; citations: Citation[]; answered: boolean; mode: Mode }
  | { type: 'error'; message: string };

export const NO_ANSWER_TEXT =
  'I couldn’t find that in the Wasl Fiber help center. I can pass your question to a human agent — or you can reach support on 920000123 or WhatsApp 0550000123.';
const NO_ANSWER_TEXT_AR =
  'لم أجد إجابة لهذا السؤال في مركز مساعدة وصل فايبر. يمكنني تحويل سؤالك إلى أحد موظفي الدعم، أو تواصل معنا على 920000123 أو واتساب 0550000123.';

export const isArabic = (text: string) => /[\u0600-\u06FF]/.test(text);

/** The "not covered" reply, in the customer's language. */
export const noAnswerText = (question: string) => (isArabic(question) ? NO_ANSWER_TEXT_AR : NO_ANSWER_TEXT);

export function toSources(hits: Hit[]) {
  return hits.map(({ chunk, score }) => ({
    chunkId: chunk.id,
    docTitle: chunk.docTitle,
    heading: chunk.heading,
    text: chunk.text,
    score: Math.round(score * 100) / 100,
  }));
}

const splitSentences = (text: string) =>
  text
    .replace(/\*\*/g, '')
    .split(/(?<=[.!?؟。])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

/**
 * Builds an answer without an LLM: pick the sentences from the best chunks that share
 * the most terms with the question, keep them in their original order, and cite them.
 */
export function extractiveAnswer(question: string, hits: Hit[]): { segments: Segment[]; citations: Citation[] } {
  const terms = new Set(tokenize(question));
  const top = hits.slice(0, 2).filter((h, i) => i === 0 || h.score >= hits[0].score * 0.6);
  const citations: Citation[] = [];
  const intro = isArabic(question) ? 'إليك ما يقوله مركز المساعدة:\n\n' : 'Here’s what our help center says:\n\n';
  const segments: Segment[] = [{ text: intro, cites: [] }];

  top.forEach((hit, i) => {
    const sentences = splitSentences(hit.chunk.text);
    const scored = sentences.map((s, idx) => ({ s, idx, score: tokenize(s).filter((t) => terms.has(t)).length }));
    const chosen = scored
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.idx - b.idx)
      .slice(0, i === 0 ? 3 : 2)
      .sort((a, b) => a.idx - b.idx);
    // Short sections read best in full; longer ones are trimmed to the most relevant sentences.
    const picked = sentences.length <= 4 ? scored : chosen.length ? chosen : scored.slice(0, 2);
    const text = picked.map((x) => x.s).join(' ');
    const n = citations.length + 1;
    citations.push({ n, chunkId: hit.chunk.id, docTitle: hit.chunk.docTitle, heading: hit.chunk.heading, quote: text });
    segments.push({ text: `${i > 0 ? '\n\n' : ''}**${hit.chunk.heading}** — ${text}`, cites: [n] });
  });
  return { segments, citations };
}

export function chunkById(chunks: Chunk[], id: string) {
  return chunks.find((c) => c.id === id);
}

export const SUGGESTED_QUESTIONS = [
  'My internet is slow, what should I do?',
  'How much is the 500 Mbps plan?',
  'Can I move my service to a new apartment?',
  'كيف أدفع الفاتورة؟',
];
