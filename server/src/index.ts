import { createApp } from './app';
import { config, useClaude } from './config';
import { createKnowledgeBase } from './knowledge';

const kb = createKnowledgeBase(config.kbDir, config.dataDir);
createApp(kb).listen(config.port, () => {
  console.log(`Support bot API on http://localhost:${config.port}`);
  console.log(useClaude() ? `Answering with ${config.claudeModel} (effort: ${config.claudeEffort})` : 'No ANTHROPIC_API_KEY — running in demo mode (extractive answers)');
});
