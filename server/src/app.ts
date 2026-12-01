import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Response } from 'express';
import { z, ZodError } from 'zod';
import { extractiveAnswer, noAnswerText, toSources, type StreamEvent } from '../../shared/answer';
import { AppError } from '../../shared/errors';
import { MIN_CONFIDENT_SCORE, retrieve } from '../../shared/rag';
import { typewriter } from '../../shared/stream';
import { config, useClaude } from './config';
import type { KnowledgeBase } from './knowledge';
import { answerWithClaude, describeError } from './llm';

const chatSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(4000) }))
    .min(1)
    .max(40)
    .refine((m) => m[m.length - 1].role === 'user', 'The last message must be from the user'),
});
const docSchema = z.object({ title: z.string().trim().min(2).max(80), content: z.string().trim().min(20).max(50_000) });
const feedbackSchema = z.object({ vote: z.enum(['up', 'down']) });

function sse(res: Response) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  return (event: StreamEvent) => res.write(`data: ${JSON.stringify(event)}\n\n`);
}

export function createApp(kb: KnowledgeBase, options: { typewriterDelayMs?: number } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '200kb' }));
  const api = express.Router();

  api.get('/health', (_req, res) => {
    res.json({ ok: true, mode: useClaude() ? 'claude' : 'demo', model: useClaude() ? config.claudeModel : null });
  });

  /* ---------- knowledge base ---------- */
  api.get('/kb', (_req, res) => {
    res.json(kb.list());
  });
  api.get('/kb/:id', (req, res) => {
    res.json(kb.get(req.params.id));
  });
  api.post('/kb', (req, res) => {
    const { title, content } = docSchema.parse(req.body);
    res.status(201).json(kb.add(title, content));
  });
  api.delete('/kb/:id', (req, res) => {
    kb.remove(req.params.id);
    res.status(204).end();
  });

  /* ---------- chat (Server-Sent Events) ---------- */
  api.post('/chat', async (req, res) => {
    const { messages } = chatSchema.parse(req.body);
    const question = messages[messages.length - 1].content;
    const previous = [...messages].reverse().slice(1).find((m) => m.role === 'user')?.content;
    const hits = retrieve(kb.index, question, previous);
    const confident = hits.length > 0 && hits[0].score >= MIN_CONFIDENT_SCORE;

    const send = sse(res);
    send({ type: 'sources', sources: toSources(hits) });
    kb.recordQuestion(question, confident, hits[0]?.score ?? 0);

    const typeOut = async (segments: { text: string; cites: number[] }[]) => {
      for await (const text of typewriter(segments, options.typewriterDelayMs ?? 18)) send({ type: 'delta', text });
    };

    if (!confident) {
      const segments = [{ text: noAnswerText(question), cites: [] }];
      await typeOut(segments);
      send({ type: 'done', segments, citations: [], answered: false, mode: useClaude() ? 'claude' : 'demo' });
      res.end();
      return;
    }

    if (useClaude()) {
      try {
        const result = await answerWithClaude(messages.slice(0, -1), question, hits, (text) => send({ type: 'delta', text }));
        if (result.refused) {
          const segments = [{ text: 'Sorry — I can’t help with that request. A human agent can: 920000123.', cites: [] }];
          send({ type: 'done', segments, citations: [], answered: false, mode: 'claude' });
        } else {
          send({ type: 'done', segments: result.segments, citations: result.citations, answered: true, mode: 'claude' });
        }
        res.end();
        return;
      } catch (err) {
        // Keep the customer unblocked: fall back to the extractive answer and say why.
        console.error('Claude request failed:', err);
        send({ type: 'error', message: `${describeError(err)} Showing the closest help-center answer instead.` });
      }
    }

    const { segments, citations } = extractiveAnswer(question, hits);
    await typeOut(segments);
    send({ type: 'done', segments, citations, answered: true, mode: 'demo' });
    res.end();
  });

  /* ---------- feedback & insights ---------- */
  api.post('/feedback', (req, res) => {
    kb.recordFeedback(feedbackSchema.parse(req.body).vote);
    res.status(204).end();
  });
  api.get('/insights', (_req, res) => {
    res.json(kb.insights());
  });

  api.use((_req, res) => {
    res.status(404).json({ error: 'not_found', message: 'Unknown API route.' });
  });
  app.use('/api', api);

  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(config.clientDist, 'index.html'));
    });
  }

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof ZodError) {
      res.status(400).json({ error: 'validation_error', message: err.issues.map((i) => i.message).join('; ') });
      return;
    }
    if (err instanceof AppError) {
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    console.error(err);
    if (!res.headersSent) res.status(500).json({ error: 'server_error', message: 'Something went wrong.' });
    else res.end();
  };
  app.use(onError);
  return app;
}
