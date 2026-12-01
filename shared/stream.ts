import type { Segment } from './answer';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Emits a pre-built answer a few words at a time so demo/mock mode feels like a live model. */
export async function* typewriter(segments: Segment[], delayMs = 18): AsyncGenerator<string> {
  for (const seg of segments) {
    const words = seg.text.split(/(\s+)/);
    for (let i = 0; i < words.length; i += 3) {
      yield words.slice(i, i + 3).join('');
      if (delayMs) await sleep(delayMs);
    }
  }
}
