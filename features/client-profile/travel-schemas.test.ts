import { describe, expect, it } from "vitest";

import { refusalsSectionSchema, travelSectionSchema } from "./schemas";

const trip = { country: "UNITED_STATES", purpose: "TOURIST", fromDate: "2024-05-01", toDate: "2024-05-20" };
const refusal = { country: "CANADA", purpose: "STUDY", refusalYear: 2023, reason: "Financial documents" };

describe("travel history", () => {
  it("accepts a normal trip", () => {
    expect(travelSectionSchema.safeParse({ records: [trip] }).success).toBe(true);
  });

  it("needs a departure date", () => {
    expect(travelSectionSchema.safeParse({ records: [{ ...trip, fromDate: null }] }).success).toBe(false);
  });

  it("refuses a return before departure", () => {
    const result = travelSectionSchema.safeParse({ records: [{ ...trip, toDate: "2024-04-01" }] });
    expect(result.error?.issues[0]?.path).toEqual(["records", 0, "toDate"]);
  });

  it("needs the country name for Other", () => {
    const result = travelSectionSchema.safeParse({ records: [{ ...trip, country: "OTHER", otherCountry: null }] });
    expect(result.error?.issues[0]?.path).toEqual(["records", 0, "otherCountry"]);
    expect(travelSectionSchema.safeParse({ records: [{ ...trip, country: "OTHER", otherCountry: "Japan" }] }).success).toBe(true);
  });
});

describe("visa refusals", () => {
  it("accepts a refusal", () => {
    expect(refusalsSectionSchema.safeParse({ records: [refusal] }).success).toBe(true);
  });

  it("needs the year, and not in the future", () => {
    expect(refusalsSectionSchema.safeParse({ records: [{ ...refusal, refusalYear: null }] }).success).toBe(false);
    const future = refusalsSectionSchema.safeParse({ records: [{ ...refusal, refusalYear: new Date().getFullYear() + 1 }] });
    expect(future.error?.issues[0]?.path).toEqual(["records", 0, "refusalYear"]);
  });

  it("rejects unknown fields (strict)", () => {
    expect(refusalsSectionSchema.safeParse({ records: [{ ...refusal, clientId: "someone-else" }] }).success).toBe(false);
  });
});
