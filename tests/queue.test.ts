import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBeaconQueue } from "../src/queue.js";
import { ndjsonSerializer } from "../src/serialize.js";
import {
  installFetchLaterMock,
  jsonResponse,
  uninstallFetchLater,
} from "./helpers.js";

describe("createBeaconQueue", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse()),
    );
  });

  afterEach(() => {
    uninstallFetchLater();
  });

  it("keeps a single pending native request and replaces it on enqueue", () => {
    const mock = installFetchLaterMock();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
    });

    queue.enqueue({ id: 1 });
    queue.enqueue({ id: 2 });

    expect(queue.size).toBe(2);
    expect(mock.calls).toHaveLength(2);
    expect(mock.calls[0]?.aborted).toBe(true);
    expect(mock.calls[1]?.aborted).toBe(false);
    expect(mock.calls[1]?.init?.body).toBe('[{"id":1},{"id":2}]');
    expect(mock.calls[1]?.init?.method).toBe("POST");
  });

  it("starts a fresh batch after the native request reports activated", () => {
    const mock = installFetchLaterMock();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
    });

    queue.enqueue({ id: 1 });
    mock.activateAll();
    queue.enqueue({ id: 2 });

    expect(queue.size).toBe(1);
    const last = mock.calls.at(-1);
    expect(last?.init?.body).toBe('[{"id":2}]');
    expect(mock.calls[0]?.aborted).toBe(false);
  });

  it("flushes immediately when maxEvents would be exceeded", async () => {
    const mock = installFetchLaterMock();
    const onFlush = vi.fn();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
      maxEvents: 2,
      onFlush,
    });

    queue.enqueue({ id: 1 });
    queue.enqueue({ id: 2 });
    queue.enqueue({ id: 3 });
    await vi.waitFor(() => {
      expect(onFlush).toHaveBeenCalledWith([{ id: 1 }, { id: 2 }]);
    });

    expect(fetch).toHaveBeenCalledWith(
      "/collect",
      expect.objectContaining({
        method: "POST",
        body: '[{"id":1},{"id":2}]',
        keepalive: true,
      }),
    );
    expect(queue.size).toBe(1);
    expect(mock.calls.at(-1)?.init?.body).toBe('[{"id":3}]');
  });

  it("flushes immediately when maxBatchBytes would be exceeded", async () => {
    installFetchLaterMock();
    const queue = createBeaconQueue<{ blob: string }>({
      endpoint: "/collect",
      maxBatchBytes: 20,
    });

    queue.enqueue({ blob: "aaaa" });
    queue.enqueue({ blob: "bbbbbbbbbbbb" });
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });

    expect(queue.size).toBe(1);
  });

  it("flush sends the current batch now and clears the queue", async () => {
    const mock = installFetchLaterMock();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
    });
    queue.enqueue({ id: 1 });

    await queue.flush();

    expect(mock.calls[0]?.aborted).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
    expect(queue.bytes).toBe(0);
  });

  it("does not resend events after native activation when flush is called", async () => {
    const mock = installFetchLaterMock();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
    });
    queue.enqueue({ id: 1 });
    mock.activateAll();

    await queue.flush();

    expect(fetch).not.toHaveBeenCalled();
    expect(queue.size).toBe(0);
  });

  it("handles QuotaExceededError by flushing immediately and falling back", async () => {
    let attempts = 0;
    const fetchLater = (
      _input: RequestInfo | URL,
      init?: DeferredRequestInit,
    ): FetchLaterResult => {
      attempts += 1;
      if (attempts === 1) {
        const error = new Error("quota");
        error.name = "QuotaExceededError";
        throw error;
      }
      const result = { activated: false };
      init?.signal?.addEventListener("abort", () => undefined);
      return result;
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
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });

    expect(onError).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(
      "/collect",
      expect.objectContaining({
        body: '[{"id":1}]',
        keepalive: true,
      }),
    );
    expect(queue.size).toBe(0);
  });

  it("uses the NDJSON serializer when provided", () => {
    const mock = installFetchLaterMock();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
      serialize: ndjsonSerializer,
    });

    queue.enqueue({ id: 1 });
    queue.enqueue({ id: 2 });

    expect(mock.calls.at(-1)?.init?.body).toBe('{"id":1}\n{"id":2}\n');
  });

  it("dispose flushes remaining events", async () => {
    installFetchLaterMock();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
    });
    queue.enqueue({ id: 1 });
    queue.dispose();

    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(1);
    });
    expect(() => queue.enqueue({ id: 2 })).toThrow(/disposed/);
  });

  it("falls back without native fetchLater and sends on pagehide", async () => {
    uninstallFetchLater();
    const queue = createBeaconQueue<{ id: number }>({
      endpoint: "/collect",
    });
    queue.enqueue({ id: 1 });
    expect(fetch).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
  });
});
