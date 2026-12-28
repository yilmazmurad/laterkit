import { describe, expect, it } from "vitest";
import { jsonArraySerializer, ndjsonSerializer } from "../src/serialize.js";
import { utf8ByteLength } from "../src/env.js";

describe("serializers", () => {
  it("serializes a JSON array by default", () => {
    expect(jsonArraySerializer([{ a: 1 }, { a: 2 }])).toBe(
      '[{"a":1},{"a":2}]',
    );
  });

  it("serializes NDJSON with a trailing newline", () => {
    expect(ndjsonSerializer([{ a: 1 }, { a: 2 }])).toBe('{"a":1}\n{"a":2}\n');
  });

  it("returns an empty string for empty NDJSON input", () => {
    expect(ndjsonSerializer([])).toBe("");
  });

  it("counts UTF-8 bytes rather than string length", () => {
    expect(utf8ByteLength("ğ")).toBe(2);
  });
});
