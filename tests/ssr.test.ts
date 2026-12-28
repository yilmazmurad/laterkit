/**
 * @vitest-environment node
 */
import { describe, expect, it } from "vitest";
import { createBeaconQueue } from "../src/queue.js";
import { deferFetch } from "../src/defer.js";
import { isFetchLaterSupported } from "../src/support.js";

describe("SSR / Node safety", () => {
  it("reports fetchLater as unsupported when window is undefined", () => {
    expect(typeof window).toBe("undefined");
    expect(isFetchLaterSupported()).toBe(false);
  });

  it("deferFetch returns an inert handle without throwing", () => {
    const handle = deferFetch("https://example.test/collect", {
      method: "POST",
      body: "{}",
    });
    expect(handle.activated).toBe(false);
    expect(() => handle.abort()).not.toThrow();
    expect(() =>
      handle.update("https://example.test/collect", { method: "POST" }),
    ).not.toThrow();
  });

  it("createBeaconQueue can enqueue and dispose without a window", async () => {
    const queue = createBeaconQueue<{ n: number }>({
      endpoint: "https://example.test/collect",
    });
    queue.enqueue({ n: 1 });
    expect(queue.size).toBe(1);
    queue.dispose();
    await Promise.resolve();
  });
});
