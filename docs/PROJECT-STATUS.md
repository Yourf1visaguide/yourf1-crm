# YourF1 CRM — what is done, what is left

Last updated: **7 Dec 2026**. Updated at the end of every phase.

**Sources:**
1. **The owner's requirements** (Finance CRM, Customer Relations, Teaching, Filing), given 2 Dec 2026, quoted in short below.
2. The owner's workflow (Phases 11–23, `../project-workflow/` screenshots).
3. The client-profile specification (`../client-profile process/`).
4. Decisions made during development.

**Legend:** ✅ done · 🟡 partly done · ⬜ not started · 🔒 needs a decision or setup from the owner/you

---

## At a glance

| Department | Done | Left |
|---|---|---|
| Foundations (sign-in, roles, branches, users, audit, notifications) | ✅ most | attendance/payroll, partner role |
| Customer Relations (leads, intake, inbox, follow-ups, SLA, post-visa) | 🟡 | tablet intake, 48 h task, inbox routing, SLA, post-visa |
| Filing | 🟡 | student WhatsApp document reminders, Action center, urgent prep |
| Teaching | ⬜ | everything (10-day sprint, attendance, flags, progress, exam, tourist prep) |
| Finance (invoices, payments, commissions, expenses, partner dashboard) | ⬜ | everything |
| HR payroll (biometric, salary) | ⬜ | everything |
| Going live | 🔒 | hosting, scheduler, Meta, secrets |

---

## 1. Foundations (shared by every department)

| Requirement | Status | Notes |
|---|---|---|
| Sign-in (email or username), no public sign-up | ✅ | Accounts are created by HR/Admin |
| Role-based access (RBAC) on API, pages and buttons | ✅ | Admin, Reception, Telecaller, Counsellor, Filing, Teacher, Finance, Marketing, HR |
| Field-level access on the client profile | ✅ | e.g. passport hidden from telecaller/counsellor; credentials Filing + Admin only |
| Branches: selector, per-user access, inactive = read-only | ✅ | |
| Users / employees: create, edit, roles, deactivate, password reset, salary history, work schedule | ✅ | Usernames from email for @mentions |
| Audit of every change + Activity page (Admin) | ✅ | Sign-ins and failed sign-ins too |
| Notifications: bell, page, sidebar counts, configurable recipients | ✅ | Settings → Notifications |
| Background jobs (reminders, retries) + `npm run jobs` | ✅ | Needs a scheduler when hosted 🔒 |
| Office reports: **morning + evening** per branch, evening starts from the morning, same-day correction (audited), never deleted | ✅ | Needs migration `office_report_sessions_issues` |
| Office **open issues**: carry into every next report until marked OK or resolved with a note; number on **Reports** in the sidebar (no notifications) | ✅ | Reception handles; Admin sees, adds, resolves |
| QA fixes (3 Dec): deactivated users cannot sign in, admin creates leads in any branch, duplicate phone names the client, closed leads locked, visit → Interested, no notification delete, instant read/archive, Users "All time" + cards = table, page/sidebar loaders | ✅ | |
| **Settings per branch** (Settings → General): office hours, weekly off, call-alert timings, registration fee, GST %, commissions | ✅ | Company default + any value different per branch (branch → company → default). New branch: company defaults or copy another branch. New settings need no database change; every change audited; amounts are copied onto records so history never changes |
| Working time per person: weekly off → biometric attendance → own schedule → default shift | ✅ | Uses biometric punches automatically once attendance is connected |
| **Partner role** (owner + partners only) | ⬜ | Needed for the Partner Dashboard; permission `PARTNER_PROFIT_READ` already exists |
| Staff see only their own leads | ✅ | Telecaller/counsellor: assigned leads; Filing: converted leads of the branch |
| **Action center** (7 Dec): one sidebar page + number for everything a person must do. Calls due (telecaller: own; Reception: escalated; Admin: all), Documents of converted clients (Reception: missing alert documents; Filing: + files to check; Admin: all), Follow-ups (own, "Done" button; Admin: everyone's), Office issues (Reception + Admin) | ✅ | Follows the branch selector; items leave the list when the work is done where it belongs. Later tabs: payments, teaching, post-visa, 48 h follow-up, SLA |
| **Staff chat** (7 Dec): one-to-one with colleagues of the same branch (Admin with everyone); text, emoji, photo/PDF (10 MB), edit (24 h) / delete for both, seen ticks, online dot, unread number in the sidebar, sound + desktop pop-up (per device), @mentions highlighted, pasted client links show a card (only if the reader may open that client) | ✅ | Own **Socket.IO** server (`realtime/`, runs next to Next.js; see `realtime/README.md`). Database first; the socket only carries ids; without it chat refreshes every 3 minutes. Needs migration `staff_chat` + `REALTIME_SECRET` |

---

## 2. Customer Relations

| Requirement (owner) | Status | What exists / what is left |
|---|---|---|
| Lead pipeline: enquiry → telecalling → visit → counselling → convert | ✅ | Queues, call outcomes, visits with reminders, reject/cold/convert, registration created |
| WhatsApp / Facebook / Instagram / IVR leads auto-created | ✅ 🔒 | Built; real test needs the Meta setup |
| **Tablet intake & auto-routing:** tablet-friendly form creates the lead and assigns the **primary counsellor**, **fallback to partners** if busy | 🟡 | Profile captures everything and Reception can assign. Left: a tablet intake form (big, simple, kiosk-style), primary-counsellor rule and fallback to partners. 🔒 Define "busy" (e.g. in a session, or more than N open leads?) |
| **48-hour follow-up:** walk-in not converted on day one → follow-up task for the counsellor 48 h later | 🟡 | Follow-ups with reminders exist (from notes). Left: create it **automatically** for walk-ins not converted the same day |
| **Unified WhatsApp inbox (Helpdesk)** | 🟡 | Inbox exists (one inbox per branch, replies, attachments, close/reopen). Left: **internal tags and routing** to Filing, Teaching or Finance, invisible to the student |
| **SLA escalation:** enquiry not "Resolved" within e.g. 24 h → escalate to Admin | ⬜ | Needs a "resolved" state per enquiry, a configurable time, and an escalation job + notification |
| **Post-visa automation:** "Visa stamped" → auto **€1,100 invoice** (study visa) + checklist for **Flights, Forex, Accommodation** | ⬜ | `PostVisaTask` table exists. Needs the Finance invoices (EUR) |
| Client profile: one shared record, per-role sections, notes & @mentions, follow-ups, timeline, re-enquiry | ✅ | Phase 4a |
| **Call backs & visit confirmations the telecaller cannot ignore** | ✅ | Call back with date/time; "call due" bar on every page (clears only by logging the call, 2 short snoozes); "Due now" list + Call back tab in Telecalling; confirm-visit call the day before; missed visit → call to reschedule; **escalation to Reception + Admin after 1 working hour** of her shift (absent → at office opening). Biometric-ready |
| **Call performance** (sidebar): telecaller sees own numbers; Admin sees team table → one telecaller. Cards: leads assigned, calls made, alerts sent to Admin; plus reached %, on-time %, first-call time, visits, sent to counsellor; lists of call alerts and calls | ✅ | Follows branch + dates. Needs migration `call_proof_and_source` |
| **Call screenshot proof** when clearing a due alert (required on screen, optional in DB), opens in a popup, exact reused image flagged | ✅ | Later: phone call-log app / telephony can replace it |
| Lead form: **Send to** Telecaller or Counsellor; new source **Call** (client phoned the office) | ✅ | |
| Reception hands a walk-in to a counsellor | ✅ | Allowed without the telecaller's update; the telecaller is notified; her open calls are closed |
| Notifications open the lead's profile | ✅ | Not a list |
| "My follow-ups" page across all clients | ⬜ | Sidebar item is "soon" |
| Dashboard per role (today's calls, visits, follow-ups, conversions) | ⬜ | Page is a placeholder |
| Marketing report: conversion rate by lead source | ⬜ | Marketing role |

---

## 3. Filing

| Requirement (owner) | Status | What exists / what is left |
|---|---|---|
| **Digital intake form** (tablet) with in-depth data incl. **past visa refusals**, synced to the profile | 🟡 | All sections are on the profile and editable by role. Left: the tablet intake form, and a **travel history** section |
| **Credential vault**: student email + password, USA **CGI / DS-160**, other; Admin + Filing only | ✅ | Profile → Credentials: unlimited accounts per application, AES-256-GCM encrypted, reveal 30 s (no password prompt, every reveal audited, rate-limited), copy, add/edit/delete |
| Application status (intake → … → visa stamped / denied / cancelled) | ✅ | |
| **Document checklist** per visa type (Study / Tourist, not per country) | ✅ | **Settings → Documents** (Admin): list per visa type, add / edit / remove / switch off / reorder, "Alert when missing" toggle, suggested starting list. Every converted client gets a checklist (on convert; older ones when first opened or by the job). Profile → **Documents**: upload (PDF/JPG/PNG/WebP, 15 MB), view (image popup, PDF in a new tab), download, file history. Only **Filing (+Admin) verifies** / rejects with a reason / marks missing / not required (reason) / reopens |
| **Missing document "Other" needs a reason** | ✅ | "Other document" asks what it is and why it is needed |
| **5-day stagnation:** document still missing → WhatsApp reminder to student + internal alert to Filing every 5 days (interval configurable) | 🟡 | Internal alerts done: "Alert when missing" items still waiting → Filing (high priority, Filing badge), Reception and Admin, every N days (Settings → General → Documents, per branch), office hours only, one reminder per application. Left: the WhatsApp message to the student (needs approved templates 🔒) and the **Action center** Documents tab for Reception |
| **Urgent prep ping** to Teaching when only the language score blocks submission | ⬜ | Teacher sees "Student is blocking file submission". Needs Teaching |
| IELTS/PTE result: **exactly one file**; a new upload replaces the old one | ✅ | A new upload becomes the current file; older ones stay only as history |

---

## 4. Teaching

| Requirement (owner) | Status | Notes |
|---|---|---|
| **10-day free language sprint** (IELTS/PTE) per study-visa student, strict limit | ⬜ | Tables exist: TeachingEnrollment, TeachingDailyRecord |
| Daily toggles: **Online/Offline**, **Group / Special attention** | ⬜ | |
| **Attendance**; **2 absences in a row → Reception task "call parents/guardian"** | ⬜ | |
| **One-click discipline flag** → Reception notified to contact parents | ⬜ | |
| **Private teacher log** (daily strategy, weak/strong areas, days to exam readiness): **only that teacher + Admin** | ⬜ | Table exists: TeacherDailyProgress |
| **Exam booking broadcast:** exam date logged → notify Counsellor, Reception, Filing; Reception task "collect exam fee" | ⬜ | |
| **Tourist visa:** skip the sprint → **Tourist Prep Queue**; worksheet with **Itinerary Builder** + **Interview Q&A**; complete → itinerary attached to profile + Filing notified | ⬜ | Table exists: TouristPrep. Visa type (study/tourist) already chosen per lead ✅ |

---

## 5. Finance

| Requirement (owner) | Status | Notes |
|---|---|---|
| **Smart invoice ₹36,000**; **18% GST only if paid online / bank transfer** | ⬜ | Tables exist: Invoice, Payment, Refund. 🔒 Confirm: is GST added on top (₹42,480) or included in ₹36,000? |
| **Partial payments** (e.g. ₹10k / ₹15k) with balance tracked as **Due** | ⬜ | |
| **WhatsApp payment reminders** at set intervals (e.g. day 3) + notify the assigned staff | ⬜ | Uses the same WhatsApp connection; needs approved templates 🔒 |
| **Revenue vs pass-through:** blocked account (₹12 L), embassy fees = non-revenue pipeline steps; university commission, flight margin = company revenue | ⬜ | Table exists: FinancialEntry |
| Staff see only their leads and the **₹36k invoice**, never company revenue or expenses | ⬜ | Rule decided; applies when Finance is built |
| **Hidden commissions:** ₹1,000 telecaller + ₹4,000 counsellor credited **when the registration payment is logged**; **reversed if the client backs out** | ⬜ | Table exists: CommissionEntry. (Earlier note said "on convert"; the owner's wording is "registration payment logged", which is followed.) |
| **Partner dashboard** (owner + partners only): **Net Profit** by default, toggle to show Gross Revenue vs Total Expenses | ⬜ | Needs the Partner role |
| **Credit-card feeds** (IDFC, ICICI): statement upload, auto-categorise Meta ads and subscriptions | ⬜ | 🔒 Direct bank feeds in India need a licensed aggregator; **statement upload (CSV/PDF)** is the practical start |
| **Quick misc expense** on the Partner Dashboard (lunch, repairs) | ⬜ | Table exists: Expense |
| Post-visa **€1,100 invoice** (study visa) | ⬜ | Needs EUR invoices (see Customer Relations) |

---

## 6. HR & payroll

| Requirement (owner) | Status | Notes |
|---|---|---|
| **Biometric integration:** pull attendance from the office machine | ⬜ | 🔒 Confirm the device model (there is a `hik vision` folder: Hikvision devices offer an API / ISAPI). Table exists: EmployeeAttendance |
| **Automatic month-end salary:** attendance + **late fines by shift rules** − **advances** | ⬜ | Work schedules ✅ and salary history ✅ exist; tables PayrollEntry, EmployeeSalaryAdvance exist. 🔒 Late-fine rules needed |

---

## 🔒 Decisions needed from the owner

1. **GST:** added on top of ₹36,000 or included? And is the GST invoice numbered separately?
2. **"Busy" counsellor** for tablet auto-routing, and which partners are the fallback.
3. **SLA:** the time limit (24 h?), whether it counts office hours only, and what counts as "Resolved".
4. **Payment reminder** schedule (day 3, then?) and the WhatsApp **message templates** (Meta must approve them).
5. **Late-fine rules** per shift, and the **biometric device model**.
6. **Commission reversal:** what "backs out" means (registration cancelled? refund issued?).

## 🔒 Before going live

- [ ] **Hostinger VPS** (decided 7 Dec, replacing Vercel): Node + PM2 running `npm start` and `npm run realtime`; nginx with HTTPS forwarding `/socket.io/` to 127.0.0.1:3001 (port 3002 never exposed); system cron calling `/api/internal/jobs/tick` every minute with `Authorization: Bearer <CRON_SECRET>`; uploads stay in `storage/` (back it up). `vercel.json` can then be removed.
- [ ] Production env: `REALTIME_SECRET`, `REALTIME_ALLOWED_ORIGINS=https://<crm domain>`, `REALTIME_TRUST_PROXY=1`, `REALTIME_PUBLIC_URL` empty.
- [ ] **Meta setup:** business verification, Blue Tick WhatsApp number, app with WhatsApp + Lead Ads, approved templates.
- [ ] New random **CRON_SECRET** on the server; rotate the **Sukam token** (both appeared in chat).
- [ ] Change the admin credentials in `scripts/create-admin.ts` (they are in git) and reset the database.
- [ ] Secrets only in the host's environment settings; database backups.
- [ ] Clean-up: `app/test/page.tsx`, the old demo profile files (`features/clients/components/profile/`), and the older lint errors.
- [ ] Optional: instant notifications (the chat's real-time server can carry them too).

---

## Suggested order from here

3. **Finance core**: Partner role, ₹36k invoice with GST rule, partial payments and Due, **hidden commissions** (credit/reverse), payment reminders
4. **Customer Relations automations**: tablet intake + routing, 48 h follow-up, inbox tags/routing, SLA escalation
5. **Teaching**: sprint, attendance, flags, private log, exam booking; then **Tourist prep**; then the **urgent prep** ping
6. **Post-visa**: €1,100 invoice + flights/forex/accommodation checklist
7. **Partner dashboard & expenses**: net profit toggle, quick expense, card statement upload
8. **HR payroll**: biometric attendance, salary run
9. Dashboard per role, follow-ups page, marketing report
10. Going live

## Security and performance review, 8 December 2026

| Severity | Finding and consequence | Change |
| --- | --- | --- |
| High | Terminated staff could sign in and disabled staff could keep using an existing session. Reactivated staff could remain locked out. | Sign-in and protected requests check current account and employment status. Staff updates synchronize the two records and revoke sessions. Apply the historical session cleanup migration before release. |
| High | Removing extra branch access could leave old conversations or files accessible. | Check current chat partner access and refresh realtime permissions. Preserve the primary branch, message history and attachments. An unavailable historical contact appears offline and disabled. |
| Medium | A related website could submit a change with a signed-in employee's browser credentials. | The CRM checks its own configured origin on browser mutations alongside server-side permission checks. |
| Medium | Large uploads could consume server memory before rejection. | Check the chosen file in the UI and count bytes during the server read, including when the size header is missing. |
| Medium | An uncertain WhatsApp send result could cause a duplicate message. Provider media retrieval also needed tighter boundaries. | Bind each send attempt to its content and destination, reconcile signed receipts and retain pending status for uncertain sends. Restrict media hosts, redirects and response sizes. |
| Medium | Account editing permitted shorter passwords than account creation. | Enforce the same eight-character minimum on both paths. An empty edit keeps the saved password. |
| Medium | Console errors could expose request or provider details. | Log an operation and error category. The Activity feed keeps its existing behavior. |

Next.js and its ESLint configuration were updated to 16.5.0. The post-update npm audit still reported one critical, 15 high and 14 moderate advisories across the dependency tree. Review the dependency paths and production reachability before release.

The lead summary reuses status totals and computes the unassigned count in the same database snapshot. This reduces seven database operations to five. Primary branch and additional branch memberships are distinct relationships. Changing extra access does not require moving the employee or deleting message records. Profile timeline reads still need pagination assessment against realistic client histories. Capture query plans and response times on staging before deciding which indexes to add.

Chat loads the socket client on demand, avoids duplicate presence updates and reuses the sorted thread during unrelated renders. Browser timing and database timings have yet to be measured. On staging, measure initial chat loading and typing with a long thread, and verify that losing and regaining branch access hides and restores history and files across two browser sessions.

Before launch, verify sign-in, revocation and reactivation with a real database, reconcile a delayed WhatsApp receipt in a test integration, and exercise near-limit uploads through the deployment proxy. A send with an uncertain outcome can remain pending if no receipt arrives. Confirm delivery with the provider before sending it again. Salary concurrency review is deferred until salary development resumes.

### Additional review coverage

Checks against the OWASP web and API risk categories covered sign-in, object and branch permissions, request validation, resource limits, configuration, dependencies, logging and third-party API responses. A source search of app, features and lib found no use of Prisma's unsafe raw-query methods, direct child-process calls, eval, or React's raw HTML insertion API. The credential and integration vaults use AES-256-GCM. These checks cannot establish production key quality, validate every role combination or account for external proxy settings.

**Medium, conditional on deployment topology.** Webhook and credential-reveal limits use process-local counters. Multiple replicas have separate budgets and restarting a process clears its budget. For a multi-instance deployment, enforce a shared limit in the reverse proxy or a shared store. A per-file upload cap also needs an operational storage budget. Verify the trusted proxy boundary, per-user limits on repeated uploads, and disk monitoring before launch.

**Remaining acceptance checks.** Test every privileged mutation with an allowed role, a denied role and a user in another branch. Check session revocation with two open browsers, simultaneous sign-in and status edits, and two concurrent sends with the same WhatsApp request key. Exercise provider timeouts and late receipts in a test Meta integration. The automated attachment and receipt tests cover the application logic with database doubles.

Verification after resuming on 8 December 2026: the production build and TypeScript passed. A local production server served the login page with HTTP 200 and rejected an anonymous account request with HTTP 401. The full test suite had 157 passes and seven failures in the demo sidebar expectations. All 14 added tests passed. Repository lint reported 11 errors and 43 warnings. The tracked README and project status and the local project guide have been updated. The migration has not been applied. Staging acceptance checks and remaining dependency advisories are listed in docs/PROJECT-STATUS.md.

Account access follow-up. The login screen verifies the CRM session before opening the dashboard. Open CRM tabs check again when the realtime server disconnects them, when the tab regains focus or connectivity, and every 15 seconds while visible. A confirmed loss of access returns the employee to login. A temporary network error is retried. The sign-in regression test uses the real Better Auth email handler with isolated in-memory records and covers both disabled statuses, inconsistent historical records, and fresh sign-in after reactivation. Production browsers must load the updated app to receive the tab monitor.

### Staff status and CRM access

| Status selected on the employee | Meaning | Login |
| --- | --- | --- |
| Active | The employee works for the company and should have CRM access. | Enables the linked user login. After reactivation the employee signs in again. |
| Inactive | The employee is still employed. CRM access is temporarily suspended. | Disables login and revokes sessions. Select Active to restore access. |
| Terminated | Employment has ended. The employee record and work history are retained. | Disables login and revokes sessions. Restoring Active also restores login, so use it only for an authorized return to work or to correct a mistake. |

In the CRM, save the status in Edit Employee. The status save and login update commit together. The database migration `20261209090000_sync_employee_status_to_login` also synchronizes explicit updates to the Employee employmentStatus column, including saving Active again to repair a historical disabled login. Installing the migration alone does not enable any accounts. Direct database edits bypass CRM permissions, activity logging and immediate socket notifications. Use the CRM for normal staff changes.

These statuses control CRM access and eligibility for work such as new lead assignments. Changing status does not calculate salary deductions, mark attendance, end a compensation record, or delete a schedule. Payroll policy is a separate decision.
