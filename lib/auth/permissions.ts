export const PERMISSIONS = {
  // Employee
  EMPLOYEE_READ: "EMPLOYEE_READ",
  EMPLOYEE_CREATE: "EMPLOYEE_CREATE",
  EMPLOYEE_UPDATE: "EMPLOYEE_UPDATE",
  EMPLOYEE_DEACTIVE: "EMPLOYEE_DEACTIVE",
  EMPLOYEE_ROLE_MANAGE: "EMPLOYEE_ROLE_MANAGE",

  // Salary / compensation
  SALARY_READ: "SALARY_READ",
  SALARY_UPDATE: "SALARY_UPDATE",

  // Attendance
  ATTENDANCE_READ: "ATTENDANCE_READ",
  ATTENDANCE_UPDATE: "ATTENDANCE_UPDATE",

  // Leads
  LEAD_READ_ASSIGNED: "LEAD_READ_ASSIGNED",
  LEAD_READ_ALL: "LEAD_READ_ALL",
  LEAD_CREATE: "LEAD_CREATE",
  LEAD_UPDATE: "LEAD_UPDATE",
  LEAD_ASSIGN: "LEAD_ASSIGN",
  // Counsellor marks the lead converted (creates the registration; lead moves to Filing).
  LEAD_CONVERT: "LEAD_CONVERT",

  // Applications
  APPLICATION_READ_ASSIGNED: "APPLICATION_READ_ASSIGNED",
  APPLICATION_READ_ALL: "APPLICATION_READ_ALL",
  APPLICATION_CREATE: "APPLICATION_CREATE",
  APPLICATION_UPDATE: "APPLICATION_UPDATE",

  // Documents
  DOCUMENT_READ: "DOCUMENT_READ",
  DOCUMENT_UPLOAD: "DOCUMENT_UPLOAD",
  DOCUMENT_DELETE: "DOCUMENT_DELETE",
  // Check application documents: verify / reject / mark missing or not required (Filing + Admin).
  DOCUMENT_VERIFY: "DOCUMENT_VERIFY",
  // Staff chat (one-to-one with colleagues of the same branch; Admin with everyone). Every role.
  CHAT_USE: "CHAT_USE",
  // Action center: my required actions (what is inside depends on the other permissions). Every role.
  ACTION_CENTER_READ: "ACTION_CENTER_READ",

  // Finance
  INVOICE_READ: "INVOICE_READ",
  INVOICE_CREATE: "INVOICE_CREATE",
  INVOICE_UPDATE: "INVOICE_UPDATE",

  PAYMENT_READ: "PAYMENT_READ",
  PAYMENT_CREATE: "PAYMENT_CREATE",

  EXPENSE_READ: "EXPENSE_READ",
  EXPENSE_CREATE: "EXPENSE_CREATE",

  FINANCE_REPORT_READ: "FINANCE_REPORT_READ",

  // Partner / confidential finance
  PARTNER_PROFIT_READ: "PARTNER_PROFIT_READ",

  // Commissions
  COMMISSION_READ: "COMMISSION_READ",
  COMMISSION_UPDATE: "COMMISSION_UPDATE",

  // HR
  HR_READ: "HR_READ",
  HR_CREATE: "HR_CREATE",

  // Credentials
  CREDENTIAL_READ: "CREDENTIAL_READ",
  EMPLOYEE_CREDENTIAL_MANAGE: "EMPLOYEE_CREDENTIAL_MANAGE",

  OFFICE_REPORT_READ: "OFFICE_REPORT_READ",
  OFFICE_REPORT_CREATE: "OFFICE_REPORT_CREATE",
  OFFICE_REPORT_UPDATE: "OFFICE_REPORT_UPDATE",
  OFFICE_REPORT_DELETE: "OFFICE_REPORT_DELETE",
  OFFICE_REPORT_SUBMIT: "OFFICE_REPORT_SUBMIT",
  
  BRANCH_READ:"BRANCH_READ",
  BRANCH_CREATE:"BRANCH_CREATE",
  BRANCH_UPDATE:"BRANCH_UPDATE",
  BRANCH_DEACTIVATE:"BRANCH_DEACTIVATE",
  BRANCH_DELETE:"BRANCH_DELETE",
  BRANCH_ACCESS_ALL:"BRANCH_ACCESS_ALL",
  BRANCH_ACCESS_MANAGE:"BRANCH_ACCESS_MANAGE",

  // WhatsApp inbox: see every conversation in accessible branches, or only those whose lead
  // is assigned to you; reply (a write: blocked for inactive branches).
  CONVERSATION_READ_ALL: "CONVERSATION_READ_ALL",
  CONVERSATION_READ_ASSIGNED: "CONVERSATION_READ_ASSIGNED",
  CONVERSATION_REPLY: "CONVERSATION_REPLY",
  // Filing / Teaching / Finance: only chats routed to their department; they answer Reception with
  // internal notes (no messages to the student). Owner's list: these three departments only.
  CONVERSATION_READ_ROUTED: "CONVERSATION_READ_ROUTED",
  // Route a chat to Filing / Teaching / Finance and clear the routing (Reception + Admin).
  CONVERSATION_ROUTE: "CONVERSATION_ROUTE",

  // Work sections (pages). Named *_READ so isReadPermission() treats them as reads.
  TELECALLING_READ: "TELECALLING_READ", // leads assigned to me for calling
  COUNSELLING_READ: "COUNSELLING_READ", // leads assigned to me for counselling
  FILING_READ: "FILING_READ", // converted leads in the filing process
  TEACHING_READ: "TEACHING_READ",
  TEACHING_ASSIGN: "TEACHING_ASSIGN",
  // Change the teacher / start date / course of a sprint (owner's rule, 15 Dec: Reception + Admin).
  TEACHING_REASSIGN: "TEACHING_REASSIGN",
  TEACHING_RECORD: "TEACHING_RECORD",
  TEACHING_CONTACT_PARENT: "TEACHING_CONTACT_PARENT",
  // Filing → Teaching "Urgent prep" ping (the language score is the only thing blocking the file).
  TEACHING_URGENT_PREP: "TEACHING_URGENT_PREP",
  MARKETING_REPORT_READ: "MARKETING_REPORT_READ", // lead success/conversion rates by source
  AUDIT_LOG_READ: "AUDIT_LOG_READ",

  // Change who receives which notification (Settings → Notifications). Admin only.
  NOTIFICATION_RULE_MANAGE: "NOTIFICATION_RULE_MANAGE",
  // Company settings (Settings → General: office hours, call alerts, fees, commissions). Admin only.
  SETTINGS_MANAGE: "SETTINGS_MANAGE",

  // Call performance: a telecaller sees their own; Admin sees every telecaller (team table).
  CALL_PERFORMANCE_READ_OWN: "CALL_PERFORMANCE_READ_OWN",
  CALL_PERFORMANCE_READ_ALL: "CALL_PERFORMANCE_READ_ALL",

  // Client profile. Which leads of the client a person sees is decided by the lead sections above
  // (Clients = branch, Telecalling/Counselling = assigned to me, Filing = converted in branch).
  CLIENT_PROFILE_READ: "CLIENT_PROFILE_READ",
  CLIENT_PERSONAL_UPDATE: "CLIENT_PERSONAL_UPDATE", // identity, contact, addresses, family
  CLIENT_BACKGROUND_UPDATE: "CLIENT_BACKGROUND_UPDATE", // education, tests, work, visa type / study plan
  CLIENT_IDENTITY_READ: "CLIENT_IDENTITY_READ", // passport, national ID, Aadhaar
  CLIENT_IDENTITY_UPDATE: "CLIENT_IDENTITY_UPDATE",
  CLIENT_NOTE_CREATE: "CLIENT_NOTE_CREATE", // notes, @mentions, follow-ups on the profile
  // Credentials vault (university portal, VFS... logins). Filing + Admin.
  CREDENTIAL_MANAGE: "CREDENTIAL_MANAGE",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/**
 * Read permissions still work in an inactive (read-only) branch.
 * Everything else counts as a write, so new permissions are blocked by default.
 */
export function isReadPermission(permission: Permission): boolean {
  return /_READ(_|$)/.test(permission) || permission === PERMISSIONS.BRANCH_ACCESS_ALL;
}
