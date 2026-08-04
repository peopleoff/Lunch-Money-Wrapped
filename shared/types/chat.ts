export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

// SSE event payloads pushed by /api/chat
export type ChatStreamEvent
  = | { type: "text"; text: string }
    | { type: "tool"; name: string }
    | { type: "done" }
    | { type: "error"; message: string };
