/** Keep raw exception messages, query parameters, credentials and request bodies out of console logs. */
export function logError(operation: string, error: unknown) {
  const kind = error instanceof SyntaxError ? "syntax" : error instanceof TypeError ? "type" : "operation";
  console.error(JSON.stringify({ level: "error", operation, kind }));
}
