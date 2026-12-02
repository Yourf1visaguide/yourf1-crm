import { describe, expect, it } from "vitest";

import { createLeadSchema } from "@/features/clients/schemas/leads-schema";

import { isPersonName, personName, stripMarkup } from "./text";

describe("person names", () => {
  it("accepts real names in any language", () => {
    for (const name of ["Asha", "Anne-Marie", "O'Brien", "J. R. Singh", "ਅਮਰਦੀਪ", "अमरदीप", "José"]) {
      expect(isPersonName(name), name).toBe(true);
    }
  });

  it("rejects markup, digits and symbols", () => {
    for (const name of ['<img src=x onerror=console.error("QA_XSS")>', "<script>", "Asha123", "a@b", "-Asha"]) {
      expect(isPersonName(name), name).toBe(false);
    }
    expect(personName(100).safeParse("<b>Asha</b>").success).toBe(false);
  });

  it("strips markup from names that arrive from WhatsApp / Facebook", () => {
    expect(stripMarkup("<img src=x>Asha")).toBe("img src=xAsha");
  });
});

describe("lead form", () => {
  const base = {
    branchId: "b1",
    source: "WALK_IN",
    applicationType: "STUDY",
    assignmentType: "TELECALLING",
    assignedToId: "u1",
    givenName: "Asha",
    phone: "9876500011",
    permanentSameAsCurrent: true,
    education: [],
    isPreviousVisaRefusal: false,
  };

  it("refuses a given name with HTML in it", () => {
    const result = createLeadSchema.safeParse({ ...base, givenName: '<img src=x onerror=console.error("QA_XSS")>' });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((issue) => issue.path[0] === "givenName")).toBe(true);
  });

  it("refuses < > in short fields but allows them in notes", () => {
    const city = createLeadSchema.safeParse({ ...base, currentCity: "<b>Ludhiana</b>" });
    expect(city.error?.issues.some((issue) => issue.path[0] === "currentCity")).toBe(true);
    const notes = createLeadSchema.safeParse({ ...base, notes: "IELTS score < 6" });
    expect(notes.error?.issues.some((issue) => issue.path[0] === "notes") ?? false).toBe(false);
  });
});
