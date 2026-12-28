import { describe, expect, it, vi } from "vitest";
import {
  getNativeFetchLater,
  isKeepaliveSupported,
  isQuotaExceededError,
  resolveUrl,
} from "../src/env.js";
import { sendImmediately } from "../src/send.js";
import { isFetchLaterSupported } from "../src/support.js";
import { jsonResponse, uninstallFetchLater } from "./helpers.js";

describe("env helpers", () => {
  it("detects QuotaExceededError by name", () => {
    const error = new Error("quota");
    error.name = "QuotaExceededError";
    expect(isQuotaExceededError(error)).toBe(true);
    expect(isQuotaExceededError(null)).toBe(false);
    expect(isQuotaExceededError("nope")).toBe(false);
    expect(isQuotaExceededError(new Error("other"))).toBe(false);
  });

  it("resolves string, URL, and Request inputs", () => {
    expect(resolveUrl("/a")).toBe("/a");
    expect(resolveUrl(new URL("https://example.test/b"))).toBe(
      "https://example.test/b",
    );
    expect(resolveUrl(new Request("https://example.test/c"))).toBe(
      "https://example.test/c",
    );
  });

  it("reports keepalive support in jsdom", () => {
    expect(isKeepaliveSupported()).toBe(true);
  });

  it("reads fetchLater from window when the global is missing", () => {
    uninstallFetchLater();
    const fetchLater = (): FetchLaterResult => ({ activated: false });
    Object.defineProperty(window, "fetchLater", {
      configurable: true,
      writable: true,
      value: fetchLater,
    });
    expect(getNativeFetchLater()).toBeTypeOf("function");
    uninstallFetchLater();
  });

  it("returns false when reading fetchLater throws", () => {
    Object.defineProperty(globalThis, "fetchLater", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    expect(isFetchLaterSupported()).toBe(false);
    Reflect.deleteProperty(globalThis, "fetchLater");
  });
});

describe("sendImmediately", () => {
  it("forwards headers, credentials, and mode to fetch", async () => {
    const fetchMock = vi.fn(async () => jsonResponse());
    vi.stubGlobal("fetch", fetchMock);

    await sendImmediately(new URL("https://example.test/collect"), {
      method: "POST",
      headers: new Headers({ "X-Test": "1" }),
      body: "payload",
      credentials: "include",
      mode: "cors",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.test/collect",
      expect.objectContaining({
        method: "POST",
        credentials: "include",
        mode: "cors",
        keepalive: true,
      }),
    );
  });

  it("uses sendBeacon with Headers and array header forms when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    const sendBeacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: sendBeacon,
    });

    await sendImmediately("/collect", {
      method: "POST",
      headers: [["Content-Type", "application/json"]],
      body: "payload",
    });
    await sendImmediately("/collect", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: new Blob(["payload"]),
    });

    expect(sendBeacon).toHaveBeenCalledTimes(2);
  });

  it("rethrows when fetch fails and sendBeacon cannot be used", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    await expect(
      sendImmediately("/collect", { method: "GET" }),
    ).rejects.toThrow(/offline/);
  });

  it("throws when neither fetch nor sendBeacon exists", async () => {
    vi.stubGlobal("fetch", undefined);
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    await expect(sendImmediately("/collect", { method: "POST", body: "x" })).rejects.toThrow(
      /no fetch or sendBeacon/,
    );
  });

  it("returns false from sendBeacon errors and continues to throw", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error("beacon failed");
      },
    });

    await expect(
      sendImmediately("/collect", { method: "POST", body: "x" }),
    ).rejects.toThrow(/offline/);
  });
});
