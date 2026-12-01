import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import type { StreamEvent } from '../../shared/answer';
import { chunkDocument, normalizeArabic, tokenize } from '../../shared/rag';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { createKnowledgeBase } from '../src/knowledge';

// Tests never call the real API: force the free extractive mode.
config.llmMode = 'mock';

const kb = createKnowledgeBase(config.kbDir, null); // in-memory store
const app = createApp(kb, { typewriterDelayMs: 0 });
let base = '';
let server: ReturnType<typeof app.listen>;

before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
});
after(() => server.close());

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (res: Response | Promise<Response>): Promise<any> => (await res).json();

async function chat(question: string, history: { role: 'user' | 'assistant'; content: string }[] = []) {
  const res = await fetch(`${base}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [...history, { role: 'user', content: question }] }),
  });
  assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const events = (await res.text())
    .split('\n\n')
    .filter((l) => l.startsWith('data: '))
    .map((l) => JSON.parse(l.slice(6)) as StreamEvent);
  const done = events.find((e) => e.type === 'done');
  const text = events.filter((e) => e.type === 'delta').map((e) => (e as { text: string }).text).join('');
  const sources = events.find((e) => e.type === 'sources');
  if (!done || done.type !== 'done' || !sources || sources.type !== 'sources') throw new Error('incomplete stream');
  return { done, text, sources: sources.sources };
}

describe('retrieval helpers', () => {
  it('chunks markdown by section heading', () => {
    const chunks = chunkDocument({ id: 'd', title: 'Doc', content: '# Title\n\n## One\nFirst.\n\n## Two\nSecond.' });
    assert.deepEqual(chunks.map((c) => c.heading), ['One', 'Two']);
    assert.equal(chunks[0].docTitle, 'Title');
  });

  it('normalises Arabic spelling variants', () => {
    assert.equal(normalizeArabic('أَسْعَار'), 'اسعار');
    assert.deepEqual(tokenize('الفاتورة'), tokenize('الفاتوره'));
  });
});

describe('chat', () => {
  it('answers from the right section with citations (English)', async () => {
    const { done, text, sources } = await chat('My internet is slow, what should I do?');
    assert.equal(sources[0].heading, 'My internet is slow');
    assert.equal(done.answered, true);
    assert.equal(done.mode, 'demo');
    assert.ok(done.citations.length >= 1);
    assert.match(text, /cable/i);
    assert.equal(done.segments.map((s) => s.text).join(''), text, 'streamed text equals the final segments');
  });

  it('answers Arabic questions from the Arabic FAQ', async () => {
    const { sources, done } = await chat('كيف أدفع الفاتورة؟');
    assert.equal(sources[0].heading, 'كيف أدفع الفاتورة؟');
    assert.equal(done.answered, true);
  });

  it('uses the previous question for short follow-ups', async () => {
    const { sources } = await chat('and the price?', [
      { role: 'user', content: 'Tell me about the Wasl 500 plan' },
      { role: 'assistant', content: '…' },
    ]);
    assert.equal(sources[0].heading, 'Available fiber plans');
  });

  it('does not carry the previous topic into an unrelated new question', async () => {
    const { done } = await chat('Do you sell iPhones?', [
      { role: 'user', content: 'كيف أدفع الفاتورة؟' },
      { role: 'assistant', content: '…' },
    ]);
    assert.equal(done.answered, false);
  });

  it('declines off-topic questions and logs them as unanswered', async () => {
    const before = (await json(fetch(`${base}/insights`))).unansweredCount;
    const { done } = await chat('Do you sell iPhones?');
    assert.equal(done.answered, false);
    const insights = await json(fetch(`${base}/insights`));
    assert.equal(insights.unansweredCount, before + 1);
    assert.equal(insights.unanswered[0].question, 'Do you sell iPhones?');
  });

  it('validates the request body', async () => {
    const res = await fetch(`${base}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'assistant', content: 'hi' }] }),
    });
    assert.equal(res.status, 400);
  });
});

describe('knowledge base', () => {
  it('indexes new documents immediately and protects built-in ones', async () => {
    const created = await fetch(`${base}/kb`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Ramadan offer', content: '## Ramadan discount\nDuring Ramadan every new subscriber gets the second month free on any plan.' }),
    }).then(json);
    assert.equal(created.source, 'custom');

    const { sources } = await chat('Is there a Ramadan discount?');
    assert.equal(sources[0].heading, 'Ramadan discount');

    assert.equal((await fetch(`${base}/kb/${created.id}`, { method: 'DELETE' })).status, 204);
    assert.equal((await fetch(`${base}/kb/troubleshooting`, { method: 'DELETE' })).status, 403);
  });

  it('records feedback', async () => {
    await fetch(`${base}/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vote: 'up' }) });
    const insights = await json(fetch(`${base}/insights`));
    assert.equal(insights.feedback.up, 1);
  });
});
