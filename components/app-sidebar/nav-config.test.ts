import { describe, expect, it } from "vitest";

import { ROLES } from "@/prisma/generated/prisma/enums";

import { visibleNavigation } from "./nav-config";

// "Clients" = working link, "Telecalling" = greyed coming-soon link.
function sidebarFor(role: ROLES): string[] {
  return visibleNavigation([role]).flatMap((section) =>
    section.items.map((item) => (item.status === "soon" ? `${item.title} (soon)` : item.title)),
  );
}

describe("sidebar per role (matches the approved visibility table)", () => {
  it("Admin sees everything", () => {
    const links = sidebarFor(ROLES.ADMIN);
    expect(links).toEqual(
      expect.arrayContaining(["Dashboard", "Clients", "Inbox", "Users", "Reports", "Branches", "Integrations", "Inbound events", "General", "Telecalling", "Marketing (soon)"]),
    );
  });

  it("Reception: Clients, Inbox, Reports; no Users, no Settings (documents are in the client profile)", () => {
    expect(sidebarFor(ROLES.RECEPTION)).toEqual(["Dashboard", "Clients", "Inbox", "Notifications", "Follow-ups (soon)", "Helpdesk (soon)", "Reports"]);
  });

  it("Telecaller: own section + inbox; no Clients", () => {
    expect(sidebarFor(ROLES.TELECALLER)).toEqual(["Dashboard", "Inbox", "Notifications", "Telecalling", "Follow-ups (soon)"]);
  });

  it("Counselor: own section + inbox; no Clients", () => {
    expect(sidebarFor(ROLES.COUNSELOR)).toEqual(["Dashboard", "Inbox", "Notifications", "Counselling", "Follow-ups (soon)", "Students (soon)"]);
  });

  it("HR: Users and HR pages only", () => {
    expect(sidebarFor(ROLES.HR)).toEqual(["Dashboard", "Notifications", "Users", "Attendance (soon)", "Roles & Permissions (soon)"]);
  });

  it("Marketing: no leads, no inbox; only its future report", () => {
    expect(sidebarFor(ROLES.MARKETING)).toEqual(["Dashboard", "Notifications", "Marketing (soon)"]);
  });

  it("Filing, Teacher, Finance see only their parts", () => {
    expect(sidebarFor(ROLES.FILING)).toEqual(["Dashboard", "Notifications", "Filing", "Students (soon)"]);
    expect(sidebarFor(ROLES.TEACHER)).toEqual(["Dashboard", "Notifications", "Students (soon)", "Teaching (soon)"]);
    expect(sidebarFor(ROLES.FINANCE)).toEqual(["Dashboard", "Notifications", "Payments (soon)", "Finance (soon)"]);
  });

  it("nobody but Admin sees Settings", () => {
    for (const role of Object.values(ROLES).filter((item) => item !== ROLES.ADMIN)) {
      expect(sidebarFor(role)).not.toContain("Branches");
      expect(sidebarFor(role)).not.toContain("Integrations");
      expect(sidebarFor(role)).not.toContain("General");
    }
  });
});
