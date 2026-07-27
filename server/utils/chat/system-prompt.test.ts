import { describe, expect, it } from "vitest";

import { buildSystemPrompt } from "./system-prompt";

describe("buildSystemPrompt", () => {
  it("includes household members and today's date", () => {
    const prompt = buildSystemPrompt({ personNames: ["Ruslan", "Wife"], today: "2026-07-27" });

    expect(prompt).toContain("Ruslan, Wife");
    expect(prompt).toContain("2026-07-27");
  });

  it("handles no household configured", () => {
    const prompt = buildSystemPrompt({ personNames: [], today: "2026-07-27" });

    expect(prompt).toContain("No household members are configured");
    expect(prompt).not.toContain("household members are:");
  });

  it("states the honesty rules", () => {
    const prompt = buildSystemPrompt({ personNames: [], today: "2026-07-27" });

    expect(prompt).toContain("Never state a number you did not get from a tool");
  });
});
