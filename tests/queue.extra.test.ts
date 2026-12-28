import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBeaconQueue } from "../src/queue.js";
import { DEFAULT_MAX_BATCH_BYTES } from "../src/types.js";
import {
  installFetchLaterMock,
  jsonResponse,
  uninstallFetchLater,
} from "./helpers.js";

describe("createBeaconQueue extra cases", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse()),
    );
  });

  afterEach(() => {
    uninstallFetchLater();
  });

  it("exposes serialized byte size and the default batch cap", () => {
    installFetchLaterMock();
    const queue = createBeaconQueue<{ id: number }>({ endpoint: "/collect" });
    expect(DEFAULT_MAX_BATCH_BYTES).toBe(60 * 1024);
    queue.enqueue({ id: 1 });
    expect(queue.bytes).toBeGreaterThan(0);
  });

  it("flushes a single event that already exceeds maxBatchBytes", async () => {
    installFetchLaterMock();
    const queue = createBeaconQueue<{ blob: string }>({
      endpoint: "/collect",
      maxBatchBytes: 8,
    });
    queue.enqueue({ blob: "0123456789" });
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });
    expect(queue.size).toBe(0);
  });

  it("reports send failures through onError and rejects flush", async () => {
    installFetchLaterMock();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network");
      }),
    );
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: undefined,
    });
    const onError = vi.fn();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
      onError,
    });
    queue.enqueue({ id: 1 });
    await expect(queue.flush()).rejects.toThrow(/network/);
    expect(onError).toHaveBeenCalled();
  });

  it("serializes concurrent flush calls without double sending", async () => {
    installFetchLaterMock();
    const queue = createBeaconQueue<{ id: number }>({ endpoint: "/collect" });
    queue.enqueue({ id: 1 });
    await Promise.all([queue.flush(), queue.flush()]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("ignores a second dispose call", async () => {
    installFetchLaterMock();
    const queue = createBeaconQueue<{ id: number }>({ endpoint: "/collect" });
    queue.enqueue({ id: 1 });
    queue.dispose();
    queue.dispose();
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  it("falls back when native scheduling throws a non-quota error", () => {
    const fetchLater = (): FetchLaterResult => {
      throw new TypeError("bad url");
    };
    vi.stubGlobal("fetchLater", fetchLater);
    Object.defineProperty(window, "fetchLater", {
      configurable: true,
      writable: true,
      value: fetchLater,
    });
    const onError = vi.fn();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
      onError,
    });
    queue.enqueue({ id: 1 });
    expect(onError).toHaveBeenCalled();
    expect(queue.size).toBe(1);
    queue.dispose();
  });

  it("uses fallback scheduling after a quota error", async () => {
    let attempts = 0;
    const fetchLater = (): FetchLaterResult => {
      attempts += 1;
      const error = new Error("quota");
      error.name = "QuotaExceededError";
      throw error;
    };
    vi.stubGlobal("fetchLater", fetchLater);
    Object.defineProperty(window, "fetchLater", {
      configurable: true,
      writable: true,
      value: fetchLater,
    });

    const queue = createBeaconQueue<{ id: number }>({ endpoint: "/collect" });
    queue.enqueue({ id: 1 });
    await vi.waitFor(() => {
      expect(queue.size).toBe(0);
    });

    queue.enqueue({ id: 2 });
    expect(attempts).toBe(1);
    expect(queue.size).toBe(1);
    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();
    expect(queue.size).toBe(0);
  });

  it("preserves custom headers and methods", () => {
    const mock = installFetchLaterMock();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
      method: "PUT",
      headers: { "X-Token": "abc", "Content-Type": "application/json" },
      activateAfter: 2500,
    });
    queue.enqueue({ id: 1 });
    expect(mock.calls[0]?.init?.method).toBe("PUT");
    expect(mock.calls[0]?.init?.activateAfter).toBe(2500);
    const headers = new Headers(mock.calls[0]?.init?.headers);
    expect(headers.get("X-Token")).toBe("abc");
  });
});
