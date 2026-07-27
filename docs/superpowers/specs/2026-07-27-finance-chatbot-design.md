# Finance Helper Chatbot

**Date:** 2026-07-27
**Status:** Approved design, ready for implementation plan

## Summary

Add an AI chat page where the user asks natural-language questions about their
finances ("How much did we spend on restaurants in March?", "What's my biggest
recurring expense?") and Claude answers by querying the Lunch Money API through
server-side tools. The chatbot is read-only, lives on its own page, and streams
responses token-by-token.

## Motivation

The recap slideshow answers a fixed set of questions for one month. A chatbot
makes the whole Lunch Money dataset conversationally queryable — arbitrary date
ranges, ad-hoc comparisons, drill-downs — without building a UI for every
question.

## Scope

- **In scope:** one new chat page, an SSE streaming chat endpoint running a
  Claude tool-use loop, five read-only Lunch Money tools, Anthropic API key
  management in settings (mirroring the Lunch Money key flow), unit tests for
  the tool/aggregation logic.
- **Out of scope (v1):** chat persistence (history is ephemeral, page-local),
  a model picker, MCP server, conversation compaction, and any write actions
  against Lunch Money (tools are read-only by design).

## Design decisions

### Direct tool use, not MCP
The chatbot lives inside the Nuxt server, which already holds the Lunch Money
API key and `lunchMoneyFetch()`. Tools are plain functions passed to the
Anthropic SDK's tool runner (`client.beta.messages.toolRunner`) — no separate
MCP process. If tools are ever wanted from Claude Desktop/Code, an MCP server
can wrap the same functions later.

### Model
`claude-opus-5`, hard-coded in v1. Typical question with 2–3 tool calls costs
roughly $0.05–$0.25.

### Stateless server, client-held history
The client keeps the message array in page state (ephemeral — refresh starts
fresh) and sends the full history on each turn. The server holds no
conversation state, consistent with every other route in the app.

### Streaming
The chat endpoint streams over SSE using h3's `createEventStream`. Events:
`text` (delta), `tool` (name of tool being called, for a status line),
`done` (final message + stop reason), `error`. The SDK tool runner is
constructed with `stream: true`.

### Bounded tool results
No tool may return unbounded data. Aggregation happens server-side; raw
transaction listing requires a date range and is row-capped. This keeps token
costs predictable and prevents a broad question from dumping a year of raw
rows into context.

### Key handling
`anthropicApiKey` is stored in `data/config.json` next to `lunchMoneyApiKey`,
never sent to the browser. `config.get.ts` exposes only `hasAnthropicKey` +
last-4. Validation endpoint makes a minimal Anthropic API call (1-token
message) to verify the key before saving.

## Config & types

`shared/types/config.ts`:

```ts
export type AppConfig = LunchMoneyWrappedConfig & {
  lunchMoneyApiKey: string;
  anthropicApiKey?: string;
};
```

`shared/types/chat.ts` (new):

```ts
export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

// SSE event payloads from /api/chat
export type ChatStreamEvent =
  | { type: "text"; text: string }
  | { type: "tool"; name: string }
  | { type: "done" }
  | { type: "error"; message: string };
```

## Tools (`server/utils/chat/tools.ts`)

All tools wrap `lunchMoneyFetch()`, use Zod input schemas via `betaZodTool`,
and return JSON strings. Tool descriptions are prescriptive about when to call
them. Failures inside a tool return an error result (`is_error`) so the model
can adapt rather than the request failing.

| Tool | Input | Behavior |
|------|-------|----------|
| `get_spending_summary` | `start_date`, `end_date` (required), `group_by`: `"category" \| "person" \| "month"`; optional `transaction_type`: `"spending" (default) \| "income"` | Fetches transactions for the range, aggregates server-side into `{ group, totalCents, count }` rows. Person attribution reuses `getPersonForTransaction()`. In `spending` mode, excludes income and transfer categories the same way `recap.ts` does; `income` mode aggregates income transactions instead (so "how much did I earn?" works). The workhorse — most questions answered from this. |
| `get_transactions` | `start_date`, `end_date` (required); optional `category`, `account_id`, `person`, `limit` | Raw rows for drill-downs. Fields trimmed to date, payee, amount, currency, category, account, person. Hard cap ~200 rows; if more match, returns the first 200 plus a note telling the model to narrow filters. |
| `get_categories` | none | Category list (id, name, is_income, exclude flags) so the model filters by real names. |
| `get_accounts` | none | Plaid + manual accounts with display names and person assignment from config. |
| `get_recurring` | optional `start_date`, `end_date` | Recurring items (name, cadence, amount) from the Lunch Money recurring endpoint. |

Date handling: tools accept `YYYY-MM-DD` strings; the system prompt tells the
model today's date so relative ranges ("last month") resolve correctly.

## System prompt (`server/utils/chat/system-prompt.ts`)

Built per-request from config:

- Role: personal finance assistant for the user's Lunch Money data, read-only.
- Household member names from `getPersonNames()` and how accounts map to them.
- Today's date (server local) for resolving relative ranges.
- Currency conventions (amounts in dollars, cents-precision from the API).
- Honesty rules: only state numbers actually fetched via tools; always mention
  the date range queried; say so when data is missing rather than guessing.
- Formatting: concise answers, markdown tables for breakdowns.

## Chat endpoint (`server/api/chat.post.ts`)

1. Validate body with a Zod schema (`{ messages: ChatMessage[] }`, capped
   length/size).
2. Load config; `createError(400)` with a "configure your Anthropic key in
   Settings" message if `anthropicApiKey` is missing (same for the Lunch Money
   key).
3. Construct the Anthropic client per-request with the configured key.
4. Run `client.beta.messages.toolRunner({ model, max_tokens, system, tools,
   messages, stream: true })`; a `max_iterations` cap (~8) bounds runaway
   loops.
5. Pipe events into the h3 event stream: text deltas as `text`, tool-use
   starts as `tool`, completion as `done`, typed SDK errors mapped to friendly
   `error` events (rate limit → "try again shortly", auth → "check your key in
   Settings").

## Settings additions

New "Anthropic API Key" section on `app/pages/settings.vue`, cloning the
Lunch Money key UX exactly: input + Test Connection button, masked
`••••••••last4` display when saved, remove button with confirm modal, link to
the Anthropic console for creating a key.

Server side:
- `server/api/config/validate-anthropic-key.post.ts` — verifies with a minimal
  API call, saves on success (mirrors `validate-key.post.ts`).
- `server/api/config/anthropic-key.delete.ts` — removes the key (mirrors
  `api-key.delete.ts`).
- `config.get.ts` / `config.put.ts` — extended for the new field without ever
  returning the full key.

## Chat page (`app/pages/chat.vue`)

Follows the app's visual language (gray-950 → violet gradient, grain overlay,
`bg-white/5 ring-white/10` cards, `font-display` headers), with the same
back-link header pattern as settings.

- **Message list:** user messages right-aligned plain text; assistant messages
  rendered as sanitized markdown (`marked` + sanitizer — new small deps) since
  answers contain tables/lists.
- **Streaming:** assistant message renders incrementally from SSE `text`
  events; a subtle status line shows tool activity ("Looking up
  transactions…") from `tool` events.
- **Input:** textarea + send button, Enter to send, disabled while a response
  streams. "New chat" button clears history.
- **Empty state:** 3–4 example questions as clickable chips.
- **Unconfigured state:** if `hasAnthropicKey` (or the Lunch Money key) is
  false, show a pointer card linking to Settings instead of the input.
- **Entry point:** link/button on the index page.

Client fetch uses `fetch()` + `ReadableStream` parsing of the SSE body (a
small `useChatStream` composable in `app/composables/`, consistent with the
existing composables pattern).

## Error handling

| Failure | Behavior |
|---------|----------|
| No Anthropic key configured | Page shows Settings pointer; endpoint 400s with hint |
| Invalid/revoked Anthropic key | `error` SSE event: "check your key in Settings" |
| Anthropic rate limit / overload | `error` SSE event: "try again shortly" |
| Lunch Money call fails inside a tool | `is_error` tool result; model explains and continues |
| Tool loop exceeds `max_iterations` | Stream ends with partial answer + note |
| Client disconnects mid-stream | Server aborts the runner (h3 stream close hook) |

## Testing

Unit tests (vitest, same style as `server/utils/recap.test.ts`), with
`lunchMoneyFetch` mocked — no test hits a real API:

- `get_spending_summary` aggregation: grouping by category/person/month,
  income/transfer exclusion, cents math.
- `get_transactions` trimming and the 200-row cap + narrow-filters note.
- Tool input schemas: reject missing/invalid date ranges.
- System prompt builder: includes persons from config, today's date; sensible
  output with no household configured.

The chat endpoint itself (SDK loop, SSE plumbing) is verified manually — no
integration test mocks the Anthropic SDK in v1.

## Files touched

- `package.json` — add `@anthropic-ai/sdk`, `marked` (+ sanitizer).
- `shared/types/config.ts` — `anthropicApiKey` field.
- `shared/types/chat.ts` — new chat types.
- `server/utils/chat/tools.ts` — five tool definitions (new).
- `server/utils/chat/system-prompt.ts` — prompt builder (new).
- `server/utils/chat/tools.test.ts` — unit tests (new).
- `server/api/chat.post.ts` — streaming chat endpoint (new).
- `server/api/config/validate-anthropic-key.post.ts` — key validation (new).
- `server/api/config/anthropic-key.delete.ts` — key removal (new).
- `server/api/config.get.ts` / `config.put.ts` — new field handling.
- `app/pages/settings.vue` — Anthropic key section.
- `app/pages/chat.vue` — chat page (new).
- `app/composables/useChatStream.ts` — SSE client composable (new).
- `app/pages/index.vue` — entry-point link.
