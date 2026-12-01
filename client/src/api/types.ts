import type { ChatTurn, StreamEvent } from '@shared/answer';
import type { Chunk, KbDocument } from '@shared/rag';

export interface DocSummary {
  id: string;
  title: string;
  source: 'builtin' | 'custom';
  createdAt: string;
  chunks: number;
  characters: number;
}

export interface Insights {
  questions: number;
  unansweredCount: number;
  unanswered: { question: string; at: string; topScore: number }[];
  feedback: { up: number; down: number };
}

export interface Health {
  mode: 'claude' | 'demo';
  model: string | null;
}

/** Everything the UI needs — implemented over HTTP (Node server) and in the browser (static demo). */
export interface SupportApi {
  health(): Promise<Health>;
  chat(messages: ChatTurn[], onEvent: (e: StreamEvent) => void, signal?: AbortSignal): Promise<void>;
  listDocs(): Promise<DocSummary[]>;
  getDoc(id: string): Promise<KbDocument & { chunks: Chunk[] }>;
  addDoc(title: string, content: string): Promise<KbDocument>;
  deleteDoc(id: string): Promise<void>;
  feedback(vote: 'up' | 'down'): Promise<void>;
  insights(): Promise<Insights>;
}

export class ApiError extends Error {}
