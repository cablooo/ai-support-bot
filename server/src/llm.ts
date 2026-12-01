/**
 * Grounded answers with Claude. Retrieved help-center sections are passed as `document`
 * blocks with citations enabled, so every claim in the answer can be traced to a source.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { ChatTurn, Citation, Segment } from '../../shared/answer';
import type { Hit } from '../../shared/rag';
import { config } from './config';

const SYSTEM_PROMPT = `You are the customer-support assistant for Wasl Fiber, a home fiber-internet provider in Saudi Arabia.

Answer the customer's question using only the help-center documents attached to their message.
- Reply in the customer's language (Arabic or English).
- Be concise and practical: 2–5 sentences, or a short numbered list for step-by-step fixes.
- Quote exact prices, fees, timelines and menu paths from the documents. Never invent policies, prices or promises.
- If the documents don't answer the question, say so plainly and offer to connect them with a human agent (call 920000123 or WhatsApp 0550000123).
- Never ask for passwords, card numbers or one-time codes.`;

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic({ apiKey: config.anthropicApiKey, maxRetries: 2 }));

export interface ClaudeResult {
  segments: Segment[];
  citations: Citation[];
  refused: boolean;
}

/**
 * Streams an answer. `onText` receives text deltas as they arrive; the resolved value
 * contains the final answer split into segments with citation numbers attached.
 */
export async function answerWithClaude(
  history: ChatTurn[],
  question: string,
  hits: Hit[],
  onText: (text: string) => void,
): Promise<ClaudeResult> {
  const documents: Anthropic.Beta.BetaRequestDocumentBlock[] = hits.map(({ chunk }) => ({
    type: 'document',
    source: { type: 'text', media_type: 'text/plain', data: chunk.text },
    title: `${chunk.docTitle} — ${chunk.heading}`,
    citations: { enabled: true },
  }));

  const messages: Anthropic.Beta.BetaMessageParam[] = [
    // Earlier turns give the model conversational context; only the latest question carries documents.
    ...history.slice(-6).map((t) => ({ role: t.role, content: t.content })),
    { role: 'user', content: [...documents, { type: 'text', text: question }] },
  ];

  const stream = getClient().beta.messages.stream({
    model: config.claudeModel,
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    messages,
    output_config: { effort: config.claudeEffort },
    // If a safety classifier declines, the API retries on a fallback model inside the same call.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });

  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') onText(event.delta.text);
  }
  const final = await stream.finalMessage();

  if (final.stop_reason === 'refusal') {
    return { segments: [], citations: [], refused: true };
  }

  // Number citations by source section, in order of first appearance.
  const citations: Citation[] = [];
  const numberFor = (docIndex: number, quote: string) => {
    const chunk = hits[docIndex]?.chunk;
    if (!chunk) return null;
    const existing = citations.find((c) => c.chunkId === chunk.id);
    if (existing) return existing.n;
    const n = citations.length + 1;
    citations.push({ n, chunkId: chunk.id, docTitle: chunk.docTitle, heading: chunk.heading, quote });
    return n;
  };

  const segments: Segment[] = [];
  for (const block of final.content) {
    if (block.type !== 'text') continue;
    const cites = (block.citations ?? [])
      .map((c) => ('document_index' in c ? numberFor(c.document_index, c.cited_text) : null))
      .filter((n): n is number => n !== null);
    segments.push({ text: block.text, cites: [...new Set(cites)] });
  }
  return { segments, citations, refused: false };
}

export function describeError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return 'The Anthropic API key was rejected.';
  if (err instanceof Anthropic.RateLimitError) return 'The AI service is rate-limited right now.';
  if (err instanceof Anthropic.APIError) return `AI service error (${err.status ?? 'network'}).`;
  return 'The AI service could not be reached.';
}
