import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

import type { ChatStreamEvent } from "../../shared/types/chat";

import { buildSystemPrompt } from "../utils/chat/system-prompt";
import { buildChatTools } from "../utils/chat/tools";

const bodySchema = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().min(1).max(8000),
  })).min(1).max(40),
});

function friendlyError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError)
    return "Your Anthropic API key was rejected — check it in Settings.";
  if (err instanceof Anthropic.RateLimitError)
    return "Rate limited by the Anthropic API — try again shortly.";
  if (err instanceof Anthropic.APIError)
    return `Claude API error: ${err.message}`;
  return "Something went wrong generating a response.";
}

export default defineEventHandler(async (event) => {
  const { messages } = await readValidatedBody(event, bodySchema.parse);

  const config = loadConfig();
  if (!config?.lunchMoneyApiKey)
    throw createError({ statusCode: 400, statusMessage: "No Lunch Money API key configured" });
  if (!config.anthropicApiKey)
    throw createError({ statusCode: 400, statusMessage: "No Anthropic API key configured" });

  const client = new Anthropic({ apiKey: config.anthropicApiKey });
  const eventStream = createEventStream(event);
  const abort = new AbortController();
  eventStream.onClosed(() => {
    abort.abort();
  });

  const push = (payload: ChatStreamEvent) => eventStream.push(JSON.stringify(payload));

  const runner = client.beta.messages.toolRunner({
    model: "claude-opus-5",
    max_tokens: 32000,
    system: buildSystemPrompt({
      personNames: getPersonNames(),
      today: new Intl.DateTimeFormat("en-CA").format(new Date()),
    }),
    tools: buildChatTools(),
    messages,
    stream: true,
    max_iterations: 8,
  }, { signal: abort.signal });

  // Drive the runner in the background; the SSE response returns immediately.
  (async () => {
    try {
      let finalMessage: Anthropic.Beta.BetaMessage | undefined;
      for await (const messageStream of runner) {
        for await (const ev of messageStream) {
          if (ev.type === "content_block_start" && ev.content_block.type === "tool_use")
            await push({ type: "tool", name: ev.content_block.name });
          else if (ev.type === "content_block_delta" && ev.delta.type === "text_delta")
            await push({ type: "text", text: ev.delta.text });
        }
        finalMessage = await messageStream.finalMessage();
      }

      if (finalMessage?.stop_reason === "max_tokens") {
        await push({ type: "text", text: "\n\n*(Answer truncated — try a narrower question.)*" });
        await push({ type: "done" });
      }
      else if (finalMessage?.stop_reason === "refusal") {
        await push({ type: "error", message: "Claude declined to answer this question." });
      }
      else {
        await push({ type: "done" });
      }
    }
    catch (err) {
      if (!abort.signal.aborted)
        await push({ type: "error", message: friendlyError(err) });
    }
    finally {
      await eventStream.close();
    }
  })();

  return eventStream.send();
});
