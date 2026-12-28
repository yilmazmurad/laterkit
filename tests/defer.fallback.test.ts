import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferFetch } from "../src/defer.js";
import type { DeferredFetchHandle } from "../src/types.js";
import { jsonResponse, uninstallFetchLater } from "./helpers.js";

describe("deferFetch fallback path", () => {
  const handles: DeferredFetchHandle[] = [];

  function defer(
    ...args: Parameters<typeof deferFetch>
  ): DeferredFetchHandle {
    const handle = deferFetch(...args);
    handles.push(handle);
    return handle;
  }

  beforeEach(() => {
    uninstallFetchLater();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse()),
    );
  });

  afterEach(() => {
    for (const handle of handles) {
      handle.abort();
    }
    handles.length = 0;
    uninstallFetchLater();
  });

  it("does not send immediately", () => {
    defer("/analytics", { method: "POST", body: "payload" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends with keepalive fetch on pagehide", async () => {
    const handle = defer("/analytics", {
      method: "POST",
      body: "payload",
    });

    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "/analytics",
      expect.objectContaining({
        method: "POST",
        body: "payload",
        keepalive: true,
      }),
    );
    expect(handle.activated).toBe(true);
  });

  it("sends when the document becomes hidden", async () => {
    defer("/analytics", { method: "POST", body: "payload" });

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not send on visibilitychange when still visible", () => {
    defer("/analytics", { method: "POST", body: "payload" });

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));

    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends after activateAfter using fake timers", async () => {
    vi.useFakeTimers();
    const handle = defer("/analytics", {
      method: "POST",
      body: "payload",
      activateAfter: 500,
    });

    await vi.advanceTimersByTimeAsync(499);
    expect(fetch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(handle.activated).toBe(true);
  });

  it("abort prevents a later pagehide send", async () => {
    const handle = defer("/analytics", {
      method: "POST",
      body: "payload",
    });
    handle.abort();

    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();

    expect(fetch).not.toHaveBeenCalled();
    expect(handle.activated).toBe(false);
  });

  it("does not double-send when pagehide and visibilitychange both fire", async () => {
    defer("/analytics", { method: "POST", body: "payload" });

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();

    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("falls back to sendBeacon for POST bodies when keepalive fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("keepalive failed");
      }),
    );
    const sendBeacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: sendBeacon,
    });

    defer("/analytics", {
      method: "POST",
      body: "payload",
      headers: { "Content-Type": "application/json" },
    });
    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();
    await Promise.resolve();

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon).toHaveBeenCalledWith(
      "/analytics",
      expect.anything(),
    );
  });

  it("uses sendBeacon when fetch is unavailable", async () => {
    vi.stubGlobal("fetch", undefined);
    const sendBeacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: sendBeacon,
    });

    defer("/analytics", { method: "POST", body: "payload" });
    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();

    expect(sendBeacon).toHaveBeenCalledTimes(1);
  });

  it("update reschedules the fallback request with the new body", async () => {
    const handle = defer("/analytics", {
      method: "POST",
      body: "one",
    });
    handle.update("/analytics", { method: "POST", body: "two" });

    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      "/analytics",
      expect.objectContaining({ body: "two" }),
    );
  });
});
