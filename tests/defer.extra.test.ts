import { afterEach, describe, expect, it, vi } from "vitest";
import { deferFetch } from "../src/defer.js";
import {
  installFetchLaterMock,
  jsonResponse,
  uninstallFetchLater,
} from "./helpers.js";

describe("deferFetch extra native cases", () => {
  afterEach(() => {
    uninstallFetchLater();
  });

  it("aborts immediately when the caller signal is already aborted", () => {
    const mock = installFetchLaterMock();
    const controller = new AbortController();
    controller.abort();
    const handle = deferFetch("/analytics", { signal: controller.signal });
    expect(handle.activated).toBe(false);
    expect(mock.calls).toHaveLength(0);
  });

  it("ignores update after abort", () => {
    const mock = installFetchLaterMock();
    const handle = deferFetch("/analytics", { body: "one" });
    handle.abort();
    handle.update("/analytics", { body: "two" });
    expect(mock.calls).toHaveLength(1);
  });

  it("starts a new native request when update is called after activation", () => {
    const mock = installFetchLaterMock();
    const handle = deferFetch("/analytics", { body: "one" });
    mock.activateAll();
    handle.update("/analytics", { body: "two" });
    expect(mock.calls).toHaveLength(2);
    expect(handle.activated).toBe(false);
  });
});

describe("deferFetch extra fallback cases", () => {
  afterEach(() => {
    uninstallFetchLater();
  });

  it("honors an already aborted signal", () => {
    uninstallFetchLater();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse()),
    );
    const controller = new AbortController();
    controller.abort();
    const handle = deferFetch("/analytics", {
      method: "POST",
      body: "payload",
      signal: controller.signal,
    });
    window.dispatchEvent(new Event("pagehide"));
    expect(fetch).not.toHaveBeenCalled();
    expect(handle.activated).toBe(false);
    handle.abort();
  });

  it("aborts when the caller signal aborts later", () => {
    uninstallFetchLater();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse()),
    );
    const controller = new AbortController();
    const handle = deferFetch("/analytics", {
      method: "POST",
      body: "payload",
      signal: controller.signal,
    });
    controller.abort();
    window.dispatchEvent(new Event("pagehide"));
    expect(fetch).not.toHaveBeenCalled();
    expect(handle.activated).toBe(false);
  });

  it("does not abort a fallback request after it has activated", async () => {
    uninstallFetchLater();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse()),
    );
    const handle = deferFetch("/analytics", { method: "POST", body: "payload" });
    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();
    handle.abort();
    expect(handle.activated).toBe(true);
  });

  it("ignores fallback update after abort", () => {
    uninstallFetchLater();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse()),
    );
    const handle = deferFetch("/analytics", { method: "POST", body: "one" });
    handle.abort();
    handle.update("/analytics", { method: "POST", body: "two" });
    window.dispatchEvent(new Event("pagehide"));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("throws RangeError for negative activateAfter on the fallback path", () => {
    uninstallFetchLater();
    expect(() =>
      deferFetch("/analytics", { activateAfter: -5 }),
    ).toThrow(RangeError);
  });

  it("forwards credentials and mode on fallback send", async () => {
    uninstallFetchLater();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse()),
    );
    const handle = deferFetch("/analytics", {
      method: "POST",
      body: "payload",
      credentials: "include",
      mode: "cors",
      headers: { "X-A": "1" },
    });
    window.dispatchEvent(new Event("pagehide"));
    await Promise.resolve();
    expect(fetch).toHaveBeenCalledWith(
      "/analytics",
      expect.objectContaining({
        credentials: "include",
        mode: "cors",
      }),
    );
    handle.abort();
  });
});
