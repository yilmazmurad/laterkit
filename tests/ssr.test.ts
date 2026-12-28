/**
 * @vitest-environment node
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBeaconQueue } from "../src/queue.js";
import { deferFetch } from "../src/defer.js";
import { isFetchLaterSupported } from "../src/support.js";

describe("SSR / Node safety", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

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
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    const queue = createBeaconQueue<{ n: number }>({
      endpoint: "https://example.test/collect",
    });
    queue.enqueue({ n: 1 });
    expect(queue.size).toBe(1);
    queue.dispose();

    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.test/collect",
      expect.objectContaining({
        method: "POST",
        body: '[{"n":1}]',
      }),
    );
  });

  it("dispose swallows flush failures so they do not become unhandled rejections", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    vi.stubGlobal("fetch", fetchMock);
    const onError = vi.fn();

    const queue = createBeaconQueue<{ n: number }>({
      endpoint: "https://example.test/collect",
      onError,
    });
    queue.enqueue({ n: 1 });
    expect(() => queue.dispose()).not.toThrow();

    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalled();
    });
  });
});
