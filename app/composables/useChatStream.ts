import type { ChatMessage, ChatStreamEvent } from "../../shared/types/chat";

type StreamHandlers = {
  onText: (text: string) => void;
  onTool: (name: string) => void;
  onError: (message: string) => void;
};

export function useChatStream() {
  async function streamChat(messages: ChatMessage[], handlers: StreamHandlers): Promise<void> {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages }),
    });

    if (!res.ok || !res.body) {
      const err = await res.json().catch(() => null);
      handlers.onError(err?.statusMessage ?? `Request failed (${res.status})`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done)
        break;
      buffer += decoder.decode(value, { stream: true });

      // SSE messages are separated by a blank line
      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() ?? "";

      for (const chunk of chunks) {
        for (const line of chunk.split("\n")) {
          if (!line.startsWith("data: "))
            continue;
          let payload: ChatStreamEvent;
          try {
            payload = JSON.parse(line.slice(6));
          }
          catch {
            continue;
          }
          if (payload.type === "text")
            handlers.onText(payload.text);
          else if (payload.type === "tool")
            handlers.onTool(payload.name);
          else if (payload.type === "error")
            handlers.onError(payload.message);
          // "done" needs no handler — the reader finishes when the stream closes
        }
      }
    }
  }

  return { streamChat };
}
