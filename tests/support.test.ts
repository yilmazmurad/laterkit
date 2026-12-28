import { afterEach, describe, expect, it } from "vitest";
import { isFetchLaterSupported } from "../src/support.js";
import { installFetchLaterMock, uninstallFetchLater } from "./helpers.js";

describe("isFetchLaterSupported", () => {
  afterEach(() => {
    uninstallFetchLater();
  });

  it("returns false when fetchLater is missing", () => {
    uninstallFetchLater();
    expect(isFetchLaterSupported()).toBe(false);
  });

  it("returns true when native fetchLater is a function", () => {
    installFetchLaterMock();
    expect(isFetchLaterSupported()).toBe(true);
  });
});
