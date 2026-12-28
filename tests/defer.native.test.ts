import { afterEach, describe, expect, it, vi } from "vitest";
import { deferFetch } from "../src/defer.js";
import { installFetchLaterMock, uninstallFetchLater } from "./helpers.js";

describe("deferFetch native path", () => {
  afterEach(() => {
    uninstallFetchLater();
  });

  it("registers a native fetchLater request and reports activated", () => {
    const mock = installFetchLaterMock();
    const handle = deferFetch("/analytics", {
      method: "POST",
      body: "[]",
      activateAfter: 1000,
    });

    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0]?.input).toBe("/analytics");
    expect(mock.calls[0]?.init?.method).toBe("POST");
    expect(mock.calls[0]?.init?.activateAfter).toBe(1000);
    expect(handle.activated).toBe(false);

    mock.activateAll();
    expect(handle.activated).toBe(true);
  });

  it("abort cancels the native request through AbortSignal", () => {
    const mock = installFetchLaterMock();
    const handle = deferFetch("/analytics", { method: "POST", body: "x" });

    handle.abort();

    expect(mock.calls[0]?.aborted).toBe(true);
    expect(handle.activated).toBe(false);
  });

  it("does not abort after the request has already activated", () => {
    const mock = installFetchLaterMock();
    const handle = deferFetch("/analytics");
    mock.activateAll();

    handle.abort();

    expect(mock.calls[0]?.aborted).toBe(false);
    expect(handle.activated).toBe(true);
  });

  it("update aborts the previous request and registers a new one", () => {
    const mock = installFetchLaterMock();
    const handle = deferFetch("/analytics", { body: "one" });

    handle.update("/analytics", { method: "POST", body: "two" });

    expect(mock.calls).toHaveLength(2);
    expect(mock.calls[0]?.aborted).toBe(true);
    expect(mock.calls[1]?.init?.body).toBe("two");
  });

  it("honors a caller-supplied AbortSignal", () => {
    const mock = installFetchLaterMock();
    const controller = new AbortController();
    deferFetch("/analytics", { signal: controller.signal });

    controller.abort();

    expect(mock.calls[0]?.aborted).toBe(true);
  });

  it("throws RangeError for a negative activateAfter", () => {
    installFetchLaterMock();
    expect(() => deferFetch("/analytics", { activateAfter: -1 })).toThrow(
      RangeError,
    );
  });

  it("propagates QuotaExceededError from native fetchLater", () => {
    vi.stubGlobal("fetchLater", () => {
      const error = new Error("quota");
      error.name = "QuotaExceededError";
      throw error;
    });
    Object.defineProperty(window, "fetchLater", {
      configurable: true,
      writable: true,
      value: globalThis.fetchLater,
    });

    expect(() => deferFetch("/analytics", { body: "x" })).toThrowError(
      /quota/,
    );
  });
});
