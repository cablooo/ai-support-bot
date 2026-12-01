import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(here, '..');

try {
  process.loadEnvFile(path.join(SERVER_ROOT, '.env'));
} catch {
  // No .env file: the bot runs in demo mode with extractive answers.
}

const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
type Effort = (typeof EFFORTS)[number];
const effort = process.env.CLAUDE_EFFORT as Effort | undefined;

export const config = {
  port: Number(process.env.PORT) || 4300,
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || undefined,
  /** "auto" uses Claude when a key is present; "mock" forces the free extractive answers. */
  llmMode: process.env.LLM_MODE === 'mock' ? 'mock' : 'auto',
  claudeModel: process.env.CLAUDE_MODEL || 'claude-opus-5-5',
  // Support chat is latency-sensitive and answers are short and grounded, so low effort is the default.
  claudeEffort: (effort && EFFORTS.includes(effort) ? effort : 'low') as Effort,
  dataDir: path.resolve(SERVER_ROOT, process.env.DATA_DIR || './data'),
  kbDir: path.resolve(SERVER_ROOT, '../shared/kb'),
  clientDist: path.resolve(SERVER_ROOT, '../client/dist'),
};

export const useClaude = () => config.llmMode !== 'mock' && !!config.anthropicApiKey;
