# Wasl Fiber support bot: RAG over your own FAQ

A customer-support chatbot that answers **only from a business's own help-center documents** and shows exactly which section each answer came from. It's built with **React** and a **Node/Express** backend, uses **Claude** for the answers, and has a free mode that works with no API key.

"Wasl Fiber" is a fictional home-internet provider. The knowledge base is eight markdown documents covering plans, installation, billing, troubleshooting, Wi-Fi, moving and cancellation, and account security, plus an Arabic FAQ.

**Live demo:** https://cablooo.github.io/ai-support-bot/
The static demo runs retrieval in your browser and answers in *demo mode*, without an LLM. Run the server with an API key to get Claude-written answers.

![Chat with citations](docs/screenshots/chat.png)

## How it works

```
question ─► BM25 retrieval over help-center sections ─► confident?
                                                          ├─ no  ─► "not covered" reply + logged for the business
                                                          └─ yes ─► Claude (sections sent as cited documents)
                                                                    or extractive answer (no API key)
                                                                         │
                                                  streamed to the UI over Server-Sent Events
                                                  with [n] citations linked to the source sections
```

- **Retrieval.** Each document is split into sections by heading and indexed with **BM25** (`shared/rag.ts`). The tokenizer handles English and Arabic: it drops stop words, applies light stemming, and normalises Arabic letter forms (أ/إ/آ → ا, ة → ه, no diacritics). Follow-ups like *"and the price?"* borrow the previous question's context, but an unrelated new question never inherits the old topic.
- **Grounded generation.** The top sections go to Claude as `document` blocks with **citations enabled**, so the API returns the exact passages it relied on. The UI renders them as clickable `[n]` markers that highlight the source.
- **Knows when to stop.** If no section scores above the confidence threshold, the bot says so and offers a human handoff instead of guessing. Those questions show up under **Insights** as gaps to document.
- **One codebase, two modes.** Retrieval and the extractive answerer are shared TypeScript, used by the server and by the static browser demo.

## Features

- Streaming chat in English or Arabic (`dir="auto"` layout), with suggested questions, a stop button and new-conversation reset
- A **Sources** panel showing every retrieved section with its relevance score, with cited ones highlighted
- 👍 / 👎 feedback and a "talk to a human" handoff
- **Knowledge-base manager:** browse documents and their chunks, add markdown or upload `.md`/`.txt` files (indexed instantly), and delete added documents
- **Insights:** questions asked, answer rate, helpful votes, and the list of uncovered questions with a one-click "write an answer"

| Knowledge base | Insights |
| --- | --- |
| ![Knowledge base](docs/screenshots/knowledge-base.png) | ![Insights](docs/screenshots/insights.png) |

## Claude configuration

| Setting | Value | Why |
| --- | --- | --- |
| Model | `claude-opus-5-5` (`CLAUDE_MODEL`) | Default current model |
| Effort | `low` (`CLAUDE_EFFORT`) | Answers are short and grounded in provided text, so low effort keeps chat replies fast |
| Citations | `citations: { enabled: true }` on each document block | Verifiable answers |
| Streaming | `client.beta.messages.stream()` + `finalMessage()` | Tokens appear as they're generated |
| Refusal fallback | `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) | If a safety classifier declines, the API retries on a fallback model in the same call |
| Errors | typed SDK errors → falls back to the extractive answer | The customer is never left with a blank reply |

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, lucide-react |
| Backend | Node.js, Express 5, Anthropic TypeScript SDK, Zod, Server-Sent Events |
| Retrieval | BM25 (hand-written, no external services), English and Arabic tokenizer |
| Tooling | npm workspaces, tsx, node:test, ESLint, gh-pages |

## Getting started

Requires **Node.js 20.19+ or 22.12+**.

```bash
git clone https://github.com/cablooo/ai-support-bot.git
cd ai-support-bot
npm install
cp server/.env.example server/.env     # then add ANTHROPIC_API_KEY (optional)
npm run dev
```

- App: http://localhost:5177
- API: http://localhost:4300

**Without a key** the bot runs in demo mode: it extracts the most relevant sentences from the retrieved sections, with citations. **With `ANTHROPIC_API_KEY`** set in `server/.env`, Claude writes the answers. `.env` is git-ignored, so never commit it; `server/.env.example` documents every variable.

| Command | What it does |
| --- | --- |
| `npm test` | 10 API tests: chunking, Arabic normalisation, cited answers, follow-ups, off-topic refusal, knowledge-base indexing, feedback. They always run in mock mode, so no API calls are made. |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| `npm run build` && `npm start` | Production: Express serves the API and the built UI on port 4300 |
| `npm run deploy` | Publish the static demo to GitHub Pages |

## API

| Method | Endpoint | Notes |
| --- | --- | --- |
| POST | `/api/chat` | `{ messages: [{ role, content }] }` → SSE stream of `sources`, `delta`, `done` (segments + citations) and `error` events |
| GET / POST | `/api/kb` | List documents / add `{ title, content }` (markdown) |
| GET / DELETE | `/api/kb/:id` | Document with its chunks / delete an added document |
| POST | `/api/feedback` | `{ vote: "up" \| "down" }` |
| GET | `/api/insights` | Question count, uncovered questions, feedback |
| GET | `/api/health` | `{ mode: "claude" \| "demo", model }` |

## What I learned

- **Retrieval quality is most of RAG.** Section-level chunks, heading boosting and a confidence threshold mattered more than anything on the generation side. Testing real questions showed a false positive ("do you *sell* iPhones?" matching the privacy section's "we do not *sell* data"), and the threshold was tuned from measured scores.
- **Follow-up handling is subtle.** Naively merging short questions with the previous one made "Do you sell iPhones?" inherit the billing context and get "answered". Searching the question alone first, and borrowing context only for real follow-ups, fixed it.
- **Citations make answers trustworthy.** Sending retrieved sections as `document` blocks with citations enabled returns the exact supporting passages, which became the core of the UI.
- **Always have a no-LLM path.** The extractive answerer powers the free demo, the test suite and a graceful fallback when the API is unavailable.
- **Arabic needs normalisation.** Without unifying alef and taa-marbuta forms and stripping diacritics, the same word spelled two ways never matched.

## License

MIT. Wasl Fiber is a fictional company, and all documents are written for this demo.
