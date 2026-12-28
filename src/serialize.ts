/** Default serializer: a JSON array of events. */
export function jsonArraySerializer<T>(events: readonly T[]): string {
  return JSON.stringify(events);
}

/** NDJSON serializer: one JSON value per line, trailing newline when non-empty. */
export function ndjsonSerializer<T>(events: readonly T[]): string {
  if (events.length === 0) {
    return "";
  }
  return `${events.map((event) => JSON.stringify(event)).join("\n")}\n`;
}
