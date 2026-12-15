// From "enums" (plain constants), NOT ".../client": this file is also bundled for the browser,
// and the Prisma client pulls in server-only Node modules (breaks the client build).
import { ROLES } from "@/prisma/generated/prisma/enums";
import { PERMISSIONS, type Permission } from "./permissions";

/**
 * Who may do what. The APIs, page guards, sidebar and buttons all read this one table,
 * so changing a role here changes the whole app.
 *
 * Lead sections: Clients (every lead) = Admin + Reception; Telecalling / Counselling = leads
 * assigned to that person; Filing = converted leads. Users (employees) = Admin + HR.
 */
export const ROLE_PERMISSIONS: Record<ROLES, readonly Permission[]> = {
  [ROLES.ADMIN]: Object.values(PERMISSIONS),

  [ROLES.RECEPTION]: [
    PERMISSIONS.TEACHING_ASSIGN,
    PERMISSIONS.TEACHING_REASSIGN,
    PERMISSIONS.TEACHING_CONTACT_PARENT,
    PERMISSIONS.CHAT_USE, // staff chat (every role)
    PERMISSIONS.ACTION_CENTER_READ, // my required actions (every role)
    // Clients section: every lead (manual, WhatsApp, Facebook, IVR); manual entry.
    PERMISSIONS.LEAD_READ_ALL,
    PERMISSIONS.LEAD_CREATE,
    PERMISSIONS.LEAD_UPDATE,
    // Walk-in visit: Reception assigns (or reassigns) the counsellor / telecaller.
    PERMISSIONS.LEAD_ASSIGN,

    // Office reports: morning + evening, same-day correction, resolve issues. Never delete.
    PERMISSIONS.OFFICE_REPORT_READ,
    PERMISSIONS.OFFICE_REPORT_CREATE,
    PERMISSIONS.OFFICE_REPORT_UPDATE,
    PERMISSIONS.OFFICE_REPORT_SUBMIT,

    PERMISSIONS.BRANCH_READ,

    // Front desk sees the whole branch inbox.
    PERMISSIONS.CONVERSATION_READ_ALL,
    PERMISSIONS.CONVERSATION_REPLY,
    PERMISSIONS.CONVERSATION_ROUTE, // route chats to Filing / Teaching / Finance

    // Profile: edit personal details, see passport, see/upload documents, notes. No credentials.
    PERMISSIONS.CLIENT_PROFILE_READ,
    PERMISSIONS.CLIENT_PERSONAL_UPDATE,
    PERMISSIONS.CLIENT_IDENTITY_READ,
    PERMISSIONS.DOCUMENT_READ,
    PERMISSIONS.DOCUMENT_UPLOAD,
    PERMISSIONS.CLIENT_NOTE_CREATE,
  ],

  [ROLES.TELECALLER]: [
    PERMISSIONS.TEACHING_ASSIGN,
    PERMISSIONS.CHAT_USE, // staff chat (every role)
    PERMISSIONS.ACTION_CENTER_READ, // my required actions (every role)
    // Telecalling section: leads assigned to them (any status).
    PERMISSIONS.TELECALLING_READ,
    // Their own call numbers (Call performance). Admin sees everyone's.
    PERMISSIONS.CALL_PERFORMANCE_READ_OWN,
    PERMISSIONS.LEAD_UPDATE,
    PERMISSIONS.BRANCH_READ,

    // Only conversations of leads assigned to them.
    PERMISSIONS.CONVERSATION_READ_ASSIGNED,
    PERMISSIONS.CONVERSATION_REPLY,

    // Profile (same as counsellor): personal details, education, visa type, notes.
    // No passport, documents or credentials.
    PERMISSIONS.CLIENT_PROFILE_READ,
    PERMISSIONS.CLIENT_PERSONAL_UPDATE,
    PERMISSIONS.CLIENT_BACKGROUND_UPDATE,
    PERMISSIONS.CLIENT_NOTE_CREATE,
  ],

  [ROLES.COUNSELOR]: [
    PERMISSIONS.TEACHING_ASSIGN,
    PERMISSIONS.CHAT_USE, // staff chat (every role)
    PERMISSIONS.ACTION_CENTER_READ, // my required actions (every role)
    // Counselling section: leads assigned to them.
    PERMISSIONS.COUNSELLING_READ,
    PERMISSIONS.LEAD_UPDATE,
    PERMISSIONS.LEAD_CONVERT,
    PERMISSIONS.APPLICATION_READ_ASSIGNED,
    PERMISSIONS.APPLICATION_UPDATE,

    PERMISSIONS.CONVERSATION_READ_ASSIGNED,
    PERMISSIONS.CONVERSATION_REPLY,

    // Profile (same as telecaller): personal details, education, visa type, notes.
    // No passport, documents or credentials.
    PERMISSIONS.CLIENT_PROFILE_READ,
    PERMISSIONS.CLIENT_PERSONAL_UPDATE,
    PERMISSIONS.CLIENT_BACKGROUND_UPDATE,
    PERMISSIONS.CLIENT_NOTE_CREATE,
  ],

  [ROLES.TEACHER]: [
    PERMISSIONS.CHAT_USE, // staff chat (every role)
    PERMISSIONS.CONVERSATION_READ_ROUTED, // inbox: chats routed to this department (internal notes only)
    PERMISSIONS.ACTION_CENTER_READ, // my required actions (every role)
    PERMISSIONS.TEACHING_READ,
    PERMISSIONS.TEACHING_RECORD,
    PERMISSIONS.APPLICATION_READ_ASSIGNED,
    PERMISSIONS.APPLICATION_UPDATE,
  ],

  [ROLES.FILING]: [
    PERMISSIONS.CHAT_USE, // staff chat (every role)
    PERMISSIONS.CONVERSATION_READ_ROUTED, // inbox: chats routed to this department (internal notes only)
    PERMISSIONS.ACTION_CENTER_READ, // my required actions (every role)
    // "Urgent prep" ping to the student's teacher when the language score blocks the file.
    PERMISSIONS.TEACHING_URGENT_PREP,
    // Filing section: converted leads.
    PERMISSIONS.FILING_READ,
    PERMISSIONS.APPLICATION_READ_ASSIGNED,
    PERMISSIONS.APPLICATION_UPDATE,
    PERMISSIONS.DOCUMENT_READ,
    PERMISSIONS.DOCUMENT_UPLOAD,
    // Only Filing (and Admin) verifies / rejects documents; Reception uploads.
    PERMISSIONS.DOCUMENT_VERIFY,
    PERMISSIONS.CREDENTIAL_READ,
    PERMISSIONS.BRANCH_READ,

    // Profile: Filing handles everything in the end (whole Filing team of the branch).
    PERMISSIONS.CLIENT_PROFILE_READ,
    PERMISSIONS.CLIENT_PERSONAL_UPDATE,
    PERMISSIONS.CLIENT_BACKGROUND_UPDATE,
    PERMISSIONS.CLIENT_IDENTITY_READ,
    PERMISSIONS.CLIENT_IDENTITY_UPDATE,
    PERMISSIONS.CLIENT_NOTE_CREATE,
    PERMISSIONS.CREDENTIAL_MANAGE,
  ],

  [ROLES.FINANCE]: [
    PERMISSIONS.CHAT_USE, // staff chat (every role)
    PERMISSIONS.CONVERSATION_READ_ROUTED, // inbox: chats routed to this department (internal notes only)
    PERMISSIONS.ACTION_CENTER_READ, // my required actions (every role)
    PERMISSIONS.INVOICE_READ,
    PERMISSIONS.INVOICE_CREATE,
    PERMISSIONS.INVOICE_UPDATE,

    PERMISSIONS.PAYMENT_READ,
    PERMISSIONS.PAYMENT_CREATE,

    PERMISSIONS.EXPENSE_READ,
    PERMISSIONS.EXPENSE_CREATE,

    PERMISSIONS.FINANCE_REPORT_READ,
    PERMISSIONS.COMMISSION_READ,
  ],

  [ROLES.MARKETING]: [
    PERMISSIONS.CHAT_USE, // staff chat (every role)
    PERMISSIONS.ACTION_CENTER_READ, // my required actions (every role)
    // No leads or inbox: only success / conversion rates by source (Marketing section).
    PERMISSIONS.MARKETING_REPORT_READ,
    PERMISSIONS.BRANCH_READ,
  ],

  [ROLES.HR]: [
    PERMISSIONS.CHAT_USE, // staff chat (every role)
    PERMISSIONS.ACTION_CENTER_READ, // my required actions (every role)
    // Users (employees): read, add, edit, deactivate, roles.
    PERMISSIONS.EMPLOYEE_READ,
    PERMISSIONS.EMPLOYEE_CREATE,
    PERMISSIONS.EMPLOYEE_UPDATE,
    PERMISSIONS.EMPLOYEE_ROLE_MANAGE,
    PERMISSIONS.EMPLOYEE_DEACTIVE,

    PERMISSIONS.SALARY_READ,
    PERMISSIONS.SALARY_UPDATE,

    PERMISSIONS.ATTENDANCE_READ,
    PERMISSIONS.ATTENDANCE_UPDATE,

    PERMISSIONS.HR_READ,
    PERMISSIONS.HR_CREATE,

    PERMISSIONS.COMMISSION_READ,
    PERMISSIONS.EMPLOYEE_CREDENTIAL_MANAGE,
    PERMISSIONS.BRANCH_READ,
  ],
};
