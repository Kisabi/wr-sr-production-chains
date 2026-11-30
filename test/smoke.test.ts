import { expect, test } from "vitest";

test("src/core импортируется", async () => {
  const core = await import("../src/core");
  expect(core).toBeDefined();
});
