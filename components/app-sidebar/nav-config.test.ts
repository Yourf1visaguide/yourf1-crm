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
      expect.arrayContaining(["Dashboard", "Action center", "Clients", "Inbox (soon)", "Users", "Reports", "Branches", "Integrations", "Inbound events", "General", "Chat", "Telecalling", "Call performance", "Marketing (soon)"]),
    );
  });

  it("Reception: Clients, Inbox, Reports; no Users, no Settings (documents are in the client profile)", () => {
    expect(sidebarFor(ROLES.RECEPTION)).toEqual(["Dashboard", "Action center", "Clients", "Inbox (soon)", "Notifications", "Chat", "Reports"]);
  });

  it("Telecaller: own section + inbox; no Clients", () => {
    expect(sidebarFor(ROLES.TELECALLER)).toEqual(["Dashboard", "Action center", "Inbox (soon)", "Notifications", "Chat", "Telecalling", "Call performance"]);
  });

  it("Counselor: own section + inbox; no Clients", () => {
    expect(sidebarFor(ROLES.COUNSELOR)).toEqual(["Dashboard", "Action center", "Inbox (soon)", "Notifications", "Chat", "Counselling", "Students (soon)"]);
  });

  it("HR: Users and HR pages only", () => {
    expect(sidebarFor(ROLES.HR)).toEqual(["Dashboard", "Action center", "Notifications", "Chat", "Users", "Attendance (soon)", "Commissions (soon)", "Salary (soon)"]);
  });

  it("Marketing: no leads, no inbox; only its future report", () => {
    expect(sidebarFor(ROLES.MARKETING)).toEqual(["Dashboard", "Action center", "Notifications", "Chat", "Marketing (soon)"]);
  });

  it("Filing, Teacher, Finance see only their parts", () => {
    expect(sidebarFor(ROLES.FILING)).toEqual(["Dashboard", "Action center", "Inbox (soon)", "Notifications", "Chat", "Filing", "Students (soon)"]);
    expect(sidebarFor(ROLES.TEACHER)).toEqual(["Dashboard", "Action center", "Inbox (soon)", "Notifications", "Chat", "Teaching", "Students (soon)"]);
    expect(sidebarFor(ROLES.FINANCE)).toEqual(["Dashboard", "Action center", "Inbox (soon)", "Notifications", "Chat", "Payments (soon)", "Commissions (soon)", "Finance (soon)"]);
  });

  it("nobody but Admin sees Settings", () => {
    for (const role of Object.values(ROLES).filter((item) => item !== ROLES.ADMIN)) {
      expect(sidebarFor(role)).not.toContain("Branches");
      expect(sidebarFor(role)).not.toContain("Integrations");
      expect(sidebarFor(role)).not.toContain("General");
    }
  });
});
