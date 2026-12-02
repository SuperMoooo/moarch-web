// Narrowing values parsed from JSON or YAML, which arrive as `unknown`.

/** Whether [value] is a plain object (not null, not an array), so its fields can be read. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
