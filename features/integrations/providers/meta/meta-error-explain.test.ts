import { describe, expect, it } from "vitest";

import { explainMetaError, isRetryableMetaCode } from "./meta-error-explain";

const metaError = (code: number, extra: Record<string, unknown> = {}) => ({ error: { code, message: "x", fbtrace_id: "TRACE", ...extra } });

describe("explainMetaError", () => {
  it("flags an expired token as an integration problem, not retryable", () => {
    const result = explainMetaError(metaError(190), 401);
    expect(result).toMatchObject({ code: 190, retryable: false, integrationProblem: true, fbtraceId: "TRACE" });
    expect(result.summary).toMatch(/token/i);
  });

  it("explains the 24-hour window", () => {
    expect(explainMetaError(metaError(131047), 400).summary).toMatch(/24 hours/);
  });

  it("marks rate limits and outages as retryable", () => {
    expect(explainMetaError(metaError(130429), 429).retryable).toBe(true);
    expect(explainMetaError(null, null)).toMatchObject({ code: null, retryable: true });
    expect(explainMetaError(null, 503).retryable).toBe(true);
    expect(explainMetaError(null, 400).retryable).toBe(false);
  });

  it("falls back to Meta's details for unknown codes", () => {
    expect(explainMetaError(metaError(999999, { error_data: { details: "Something specific" } }), 400).summary).toContain("Something specific");
  });

  it("isRetryableMetaCode", () => {
    expect(isRetryableMetaCode(null)).toBe(true);
    expect(isRetryableMetaCode(131056)).toBe(true);
    expect(isRetryableMetaCode(132001)).toBe(false);
  });
});
