# YourF1 CRM — what is done, what is left

Last updated: **15 Dec 2026**. Updated at the end of every phase.

**Sources:**
1. **The owner's requirements** (Finance CRM, Customer Relations, Teaching, Filing), given 2 Dec 2026, quoted in short below.
2. The owner's workflow (Phases 11–23, `../project-workflow/` screenshots).
3. The client-profile specification (`../client-profile process/`).
4. Decisions made during development.

**Legend:** ✅ done · 🟡 partly done · ⬜ not started · 🔒 needs a decision or setup from the owner/you

---

## At a glance

Workspace pages have individual browser tab titles. Settings pages identify their section, and profile titles use generic labels to keep personal names out of tabs.

| Department | Done | Left |
|---|---|---|
| Foundations (sign-in, roles, branches, users, audit, notifications) | ✅ most | attendance/payroll |
| Customer Relations (leads, intake, inbox, follow-ups, SLA, post-visa) | 🟡 | post-visa; inbox to be tested once WhatsApp is connected |
| Filing | 🟡 | student WhatsApp document reminders (needs templates) |
| Teaching | ✅ study visas | Tourist Prep skipped (owner decision, 15 Dec); public-holiday calendar later |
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
| Audit of every change + Activity page (Admin) | ✅ | Sign-ins and failed sign-ins too. **By date (21 Dec):** the list has one heading per day (India time). Header date picker, on every page that has it: one click = that one day, a second click = a range, and the button shows only the dates that are applied. Type "Teaching" no longer fails |
| Notifications: bell, page, sidebar counts, configurable recipients | ✅ | Settings → Notifications |
| Background jobs (reminders, retries) + `npm run jobs` | ✅ | Needs a scheduler when hosted 🔒 |
| Office reports: **morning + evening** per branch, evening starts from the morning, same-day correction (audited), never deleted | ✅ | Needs migration `office_report_sessions_issues` |
| Office **open issues**: carry into every next report until marked OK or resolved with a note; number on **Reports** in the sidebar (no notifications) | ✅ | Reception handles; Admin sees, adds, resolves |
| QA fixes (3 Dec): deactivated users cannot sign in, admin creates leads in any branch, duplicate phone names the client, closed leads locked, visit → Interested, no notification delete, instant read/archive, Users "All time" + cards = table, page/sidebar loaders | ✅ | |
| **Settings per branch** (Settings → General): office hours, weekly off, call-alert timings, registration fee, GST %, commissions | ✅ | Company default + any value different per branch (branch → company → default). New branch: company defaults or copy another branch. New settings need no database change; every change audited; amounts are copied onto records so history never changes |
| Working time per person: weekly off → biometric attendance → own schedule → default shift | ✅ | Uses biometric punches automatically once attendance is connected |
| **Partner view** | ✅ decided | **Admin is the partner** (user, 15 Dec): financial details (revenue, profit, expenses) go to Admin only; no separate Partner role for now |
| Staff see only their own leads | ✅ | Telecaller/counsellor: assigned leads; Filing: converted leads of the branch |
| **Action center** (7 Dec): one sidebar page + number for everything a person must do. Calls due (telecaller: own; Reception: escalated; Admin: all), Documents of converted clients (Reception: missing alert documents; Filing: + files to check; Admin: all), Follow-ups (own, "Done" button; Admin: everyone's), Office issues (Reception + Admin) | ✅ | Follows the branch selector; items leave the list when the work is done where it belongs. Teaching tasks are also available. Counselling check-ins added 15 Dec. Later tabs: payments, post-visa, SLA. **Rule (user, 15 Dec):** anything needing action goes here, news goes to notifications; no separate "My follow-ups" page |
| **Staff chat** (7 Dec): one-to-one with colleagues of the same branch (Admin with everyone); text, emoji, photo/PDF (10 MB), edit (24 h) / delete for both, seen ticks, online dot, unread number in the sidebar, sound + desktop pop-up (per device), @mentions highlighted, pasted client links show a card (only if the reader may open that client) | ✅ | Own **Socket.IO** server (`realtime/`, runs next to Next.js; see `realtime/README.md`). Database first; the socket only carries ids; without it chat refreshes every 10 minutes. Needs migration `staff_chat` + `REALTIME_SECRET` |

---

## 2. Customer Relations

| Requirement (owner) | Status | What exists / what is left |
|---|---|---|
| Lead pipeline: enquiry → telecalling → visit → counselling → convert | ✅ | Queues, call outcomes, visits with reminders, reject/cold/convert, registration created |
| WhatsApp / Facebook / Instagram / IVR leads auto-created | ✅ 🔒 | Built; real test needs the Meta setup |
| **Tablet intake & auto-routing:** walk-in details entered at the office, lead assigned to a counsellor (or telecaller) | ✅ | Done (user, 15 Dec): Reception enters the walk-in as a manual lead (source Walk-in/Call) and sends it to a counsellor or telecaller; the same profile data reaches Filing after conversion. No separate kiosk form or automatic "busy counsellor" routing is needed |
| **48-hour follow-up:** walk-in not converted on day one → follow-up task for the counsellor 48 h later | ✅ | Built 15 Dec as the **counselling check-in** (Action center → Counselling). The clock starts when Reception/Admin assigns a counsellor, and again on every status change. After **48 clock hours** (weekly off days skipped; Settings → General → Counselling alerts) the counsellor is asked: Start counselling / **Continue** (restarts the clock, optional note, shown as "Check-in" on the timeline) · Mark cold · Reject · Convert (these end it). It repeats every 48 h. Admin sees everyone's. No notification (it is an action). No migration |
| **Unified WhatsApp inbox (Helpdesk)** | ✅ | 15 Dec: **internal notes** (yellow, staff only, never sent, never count as a reply), **tags** (Documents, Fees, Exam, Visa status, Classes, Urgent, Complaint), **routing** to Filing, Teaching or Finance only (Reception + Admin route with a question). The department's staff of that branch are notified and get Action center → Inbox until one of them answers with an internal note; then the router is told to reply. Filing/Teacher/Finance see **only** chats routed to them and can't message the student. "Routed" filter; clearing the routing removes their access. All audited. Migration `inbox_notes_routing` |
| **SLA escalation:** enquiry not "Resolved" within e.g. 24 h → escalate to Admin | ✅ | 15 Dec: the clock starts at the student's first unanswered WhatsApp message; **24 clock hours, Sundays (weekly off) not counted** (Settings → General → Inbox reply time). A **staff reply** (or closing the chat, e.g. after "thanks") stops it; automatic messages and internal notes don't. Past the time: **urgent notification to Admin** + Action center → Inbox ("waiting for a reply"), once per wait, cleared by the reply. Chat header shows "Reply due in …" / "Reply overdue". Applies to messages arriving after the update |
| **Post-visa automation:** "Visa stamped" → auto **€1,100 invoice** (study visa) + checklist for **Flights, Forex, Accommodation** | ⬜ | `PostVisaTask` table exists. Needs the Finance invoices (EUR) |
| Client profile: one shared record, per-role sections, notes & @mentions, follow-ups, timeline, re-enquiry | ✅ | Phase 4a |
| **Call backs & visit confirmations the telecaller cannot ignore** | ✅ | Call back with date/time; "call due" bar on every page (clears only by logging the call, 2 short snoozes); "Due now" list + Call back tab in Telecalling; confirm-visit call the day before; missed visit → call to reschedule; **escalation to Reception + Admin after 1 working hour** of her shift (absent → at office opening). Biometric-ready |
| **Call performance** (sidebar): telecaller sees own numbers; Admin sees team table → one telecaller. Cards: leads assigned, calls made, alerts sent to Admin; plus reached %, on-time %, first-call time, visits, sent to counsellor; lists of call alerts and calls | ✅ | Follows branch + dates. Needs migration `call_proof_and_source` |
| **Call screenshot proof** when clearing a due alert (required on screen, optional in DB), opens in a popup, exact reused image flagged | ✅ | Later: phone call-log app / telephony can replace it |
| Lead form: **Send to** Telecaller or Counsellor; new source **Call** (client phoned the office) | ✅ | |
| Reception hands a walk-in to a counsellor | ✅ | Allowed without the telecaller's update; the telecaller is notified; her open calls are closed |
| Notifications open the lead's profile | ✅ | Not a list |
| ~~"My follow-ups" page across all clients~~ | — | Dropped (user, 15 Dec): the Action center covers anything needing action; notifications cover news |
| Dashboard per role (today's calls, visits, follow-ups, conversions) | ⬜ | Page is a placeholder. **Build LAST**, after a detailed discussion (user, 15 Dec) |
| Marketing report: conversion rate by lead source | ⬜ | Marketing role |

---

## 3. Filing

| Requirement (owner) | Status | What exists / what is left |
|---|---|---|
| **Digital intake form** (tablet) with in-depth data incl. **past visa refusals**, synced to the profile | ✅ | Done through the manual lead + profile (same data for Filing after conversion). 15 Dec: **Travel history** (country, purpose, visa type, departure/return, notes) and **Visa refusals** (country, year, visa type, reason) as lists on the profile Overview. Edited by whoever edits Background; audited. Migration `client_travel_history`. The old yes/no "previous refusal" in Personal details stays; the empty Refusals card shows its text as a reminder |
| **Credential vault**: student email + password, USA **CGI / DS-160**, other; Admin + Filing only | ✅ | Profile → Credentials: unlimited accounts per application, AES-256-GCM encrypted, reveal 30 s (no password prompt, every reveal audited, rate-limited), copy, add/edit/delete |
| Application status (intake → … → visa stamped / denied / cancelled) | ✅ | |
| **Document checklist** per visa type (Study / Tourist, not per country) | ✅ | **Settings → Documents** (Admin): list per visa type, add / edit / remove / switch off / reorder, "Alert when missing" toggle, suggested starting list. Every converted client gets a checklist (on convert; older ones when first opened or by the job). Profile → **Documents**: upload (PDF/JPG/PNG/WebP, 15 MB), view (image popup, PDF in a new tab), download, file history. Only **Filing (+Admin) verifies** / rejects with a reason / marks missing / not required (reason) / reopens |
| **Missing document "Other" needs a reason** | ✅ | "Other document" asks what it is and why it is needed |
| **5-day stagnation:** document still missing → WhatsApp reminder to student + internal alert to Filing every 5 days (interval configurable) | 🟡 | Internal alerts done: "Alert when missing" items still waiting → Filing (high priority, Filing badge), Reception and Admin, every N days (Settings → General → Documents, per branch), office hours only, one reminder per application. Left: the WhatsApp message to the student (needs approved templates 🔒). Reception already has a Documents tab in Action Center. |
| **Urgent prep ping** to Teaching when only the language score blocks submission | ✅ | Filing: profile → "Urgent prep (alert teacher)" with what is needed. The teacher gets an urgent notification + a task in Action Center → Teaching; the student page shows a red banner. One open request per student |
| IELTS/PTE result: **exactly one file**; a new upload replaces the old one | ✅ | A new upload becomes the current file; older ones stay only as history |

---

## 4. Teaching

| Requirement (owner) | Status | Notes |
|---|---|---|
| **10-day free language sprint** (IELTS/PTE) per study-visa student, strict limit | ✅ | Tables exist: TeachingEnrollment, TeachingDailyRecord |
| Daily toggles: **Online/Offline**, **Group / Special attention** | ✅ | Available when recording attendance. |
| **Attendance**; **2 absences in a row → Reception task "call parents/guardian"** | ✅ | |
| **One-click discipline flag** → Reception notified to contact parents | ✅ | |
| **Private teacher log** (daily strategy, weak/strong areas, days to exam readiness): **only that teacher + Admin** | ✅ | Table exists: TeacherDailyProgress |
| **Exam booking broadcast:** exam date logged → notify Counsellor, Reception, Filing; Reception task "collect exam fee" | ✅ | The student's own counsellor (not every counsellor) + Reception + Filing of the branch |
| **Tourist visa:** skip the sprint → **Tourist Prep Queue**; worksheet with **Itinerary Builder** + **Interview Q&A**; complete → itinerary attached to profile + Filing notified | — | Not built: the owner/user decided on 15 Dec to skip it for now. Table exists: TouristPrep |
| **Today's class** (15 Dec): one screen with every sprint running today; Present/Absent in one tap, Online/Offline and Group/1-on-1 toggles, one-click discipline flag | ✅ | Default Teaching view. Flag and 2 absences → a Reception task on the **shared Reception list of the student's branch** (every active receptionist whose primary branch it is sees it and can mark it done; one is named as responsible) + an alert to **all of them**. Flagging again re-opens the task and alerts again. Exam booked → the student's counsellor + Reception and Filing of that primary branch. **Attendance and flags lock when the day ends**: teachers mark today only; Admin can correct a past day (audited) |
| **No class (off day)** (15 Dec): a past working day nobody marked can only be set to "No class" (never Present/Absent); a holiday today via "No class today" | ✅ | Migration `teaching_off_day`. Left out of attendance %, "not marked" and the absence streak (like the weekly off). Today's class lists earlier days not marked with one "Mark as no class" button. After that only Admin can change it. Audited |
| **Teacher actions in Action center → Teaching** (15 Dec) | ✅ | Worked out live, no "Mark done": "Attendance not marked today" (one item per teacher) and "Exam not booked" from Day 9 until logged (up to 30 days after the sprint). Teacher: own students; Admin: all teachers; Reception doesn't see them |
| **Change teacher / sprint, Stop sprint** (15 Dec) | ✅ | Migration `teaching_sprint_stop`. **Change teacher** (Reception + Admin, profile → More): the new teacher gets all history and any open urgent prep; old teacher loses access; both + Admin told. **Start date / course**: same people, only before any attendance. **Stop sprint** (the teacher or Admin, with a reason): no more recording, parent-call and urgent prep tasks cancelled (exam fee stays), teacher + counsellor + Admin told; shows "Stopped". **Resume**: Admin only. All audited |
| **Mock tests & target score** (15 Dec): per-section scores (IELTS bands auto-averaged to the overall; PTE 10–90), trend chart against the target, roster shows latest vs target | ✅ | Migration `teaching_mock_tests`. Teacher + Admin only |
| Roster & student page (15 Dec): cards (students, need attention, exams this week), Day X of 10, attendance %, exam countdown, alert badges; 10-day tile strip, private log timeline, "sprint completed" summary | ✅ | Date limits: start −7 / +60 days (never before conversion), exam today → 1 year |

---

## 5. Finance

| Requirement (owner) | Status | Notes |
|---|---|---|
| **Smart invoice ₹36,000**; **18% GST only if paid online / bank transfer** | ⬜ | Tables exist: Invoice, Payment, Refund. **Decided (15 Dec):** GST is **on top** (₹36,000 + 18% = ₹42,480). Staff choose the **payment mode**: online → "Add GST" ticked, offline/cash → unticked, but the box stays **visible and changeable** either way (their choice, audited) |
| **Partial payments** (e.g. ₹10k / ₹15k) with balance tracked as **Due** | ⬜ | |
| **WhatsApp payment reminders** at set intervals (e.g. day 3) + notify the assigned staff | ⬜ | Uses the same WhatsApp connection; needs approved templates 🔒 |
| **Revenue vs pass-through:** blocked account (₹12 L), embassy fees = non-revenue pipeline steps; university commission, flight margin = company revenue | ⬜ | Table exists: FinancialEntry |
| Staff see only their leads and the **₹36k invoice**, never company revenue or expenses | ⬜ | Rule decided; applies when Finance is built |
| **Hidden commissions:** ₹1,000 telecaller + ₹4,000 counsellor credited **when the registration payment is logged**; **reversed if the client backs out** | ⬜ | Table exists: CommissionEntry. **Decided (15 Dec):** "backs out" = the client asks for the money back / stops → refund + **reverse** the commissions. **Counsellor changed** → commission moves (deduct from the old, credit the new), visible in a **Commission section**. Admin/HR can adjust there (e.g. wrong telecaller/counsellor); **HR validates as final**, then marks it paid out. Kept as a ledger (credits, reversals, adjustments), never edited in place |
| **Partner dashboard** (owner + partners only): **Net Profit** by default, toggle to show Gross Revenue vs Total Expenses | ⬜ | Shown to **Admin** (Admin is the partner) |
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

Answered on 15 Dec: ~~GST~~ (on top, checkbox by payment mode), ~~"busy" counsellor / tablet routing~~ (not needed, tablet intake done), ~~commission reversal~~ (client asks for money back / stops), ~~partner~~ (Admin is the partner).

Still open:
1. ~~SLA~~: decided 15 Dec (24 h excluding Sunday, setting; a staff reply stops the clock).
2. **Payment reminder** schedule (day 3, then?) and the WhatsApp **message templates** (Meta must approve them).
3. **Late-fine rules** per shift, and the **biometric device model**.
4. **Invoice numbering:** one series for all invoices, or a separate series for GST invoices? (to check with the accountant)

## 🔒 Before going live

- [ ] **Hostinger VPS** (decided 7 Dec, replacing Vercel): Node + PM2 running `npm start` and `npm run realtime`; nginx with HTTPS forwarding `/socket.io/` to 127.0.0.1:3001 (port 3002 never exposed); system cron calling `/api/internal/jobs/tick` every minute with `Authorization: Bearer <CRON_SECRET>`; uploads stay in `storage/` (back it up). `vercel.json` can then be removed.
- [ ] Production env: `REALTIME_SECRET`, `REALTIME_ALLOWED_ORIGINS=https://<crm domain>`, `REALTIME_TRUST_PROXY=1`, `REALTIME_PUBLIC_URL` empty.
- [ ] **Meta setup:** business verification, Blue Tick WhatsApp number, app with WhatsApp + Lead Ads, approved templates.
- [ ] New random **CRON_SECRET** on the server; rotate the **Sukam token** (both appeared in chat).
- [ ] Change the admin credentials in `scripts/create-admin.ts` (they are in git) and reset the database. **Needed:** a production-safe first-admin step (asks for email + strong password on the server; nothing in code), since `create-admin` is development-only.
- [ ] **Client starts 20 Dec 2026** (user, 15 Dec): Hostinger KVM 2 (2 vCPU, 8 GB, measured need ~1.2 GB running, ~3.5 GB while building), Singapore/Mumbai near the Neon database. Step-by-step setup notes: `local-docs/PRODUCTION-GUIDE.md` (kept out of git).
- [ ] Secrets only in the host's environment settings; database backups.
- [ ] Clean-up: `app/test/page.tsx`, the old demo profile files (`features/clients/components/profile/`), and any remaining demo routes.
- [x] Notification refresh signals use the existing real-time server. Restart both processes together.

---

## Suggested order from here

3. **Now:** ~~48 h follow-up~~ (counselling check-in, 15 Dec) → ~~travel history + visa refusals~~ (15 Dec) → ~~inbox internal notes, tags, routing + SLA~~ (15 Dec). ("My follow-ups" page dropped: the Action center covers it.)
4. **Finance core**: ₹36k invoice with the GST checkbox, partial payments and Due, commission ledger (credit / move on counsellor change / reverse on back-out / HR validates / paid), payment reminders; financial view for Admin
4b. ~~SLA escalation~~ → moved into step 3 with the inbox
5. ~~Teaching~~: done 15 Dec (Tourist prep skipped)
6. **Post-visa**: €1,100 invoice + flights/forex/accommodation checklist
7. **Partner dashboard & expenses**: net profit toggle, quick expense, card statement upload
8. **HR payroll**: biometric attendance, salary run
9. Marketing report
10. Going live
11. **Dashboard per role: LAST** (user, 15 Dec): discuss it in detail first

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

Account access follow-up. The login screen verifies the CRM session before opening the dashboard. Open CRM tabs check again when the realtime server disconnects them, when connectivity returns, and every minute while visible. A confirmed loss of access returns the employee to login. A temporary network error is retried. The sign-in regression test uses the real Better Auth email handler with isolated in-memory records and covers both disabled statuses, inconsistent historical records, and fresh sign-in after reactivation. Production browsers must load the updated app to receive the tab monitor.

### Staff status and CRM access

| Status selected on the employee | Meaning | Login |
| --- | --- | --- |
| Active | The employee works for the company and should have CRM access. | Enables the linked user login. After reactivation the employee signs in again. |
| Inactive | The employee is still employed. CRM access is temporarily suspended. | Disables login and revokes sessions. Select Active to restore access. |
| Terminated | Employment has ended. The employee record and work history are retained. | Disables login and revokes sessions. Restoring Active also restores login, so use it only for an authorized return to work or to correct a mistake. |

In the CRM, save the status in Edit Employee. The status save and login update commit together. The database migration `20261209090000_sync_employee_status_to_login` also synchronizes explicit updates to the Employee employmentStatus column, including saving Active again to repair a historical disabled login. Installing the migration alone does not enable any accounts. Direct database edits bypass CRM permissions, activity logging and immediate socket notifications. Use the CRM for normal staff changes.

These statuses control CRM access and eligibility for work such as new lead assignments. Changing status does not calculate salary deductions, mark attendance, end a compensation record, or delete a schedule. Payroll policy is a separate decision.

### Teaching sprint

- After Counselling converts a study-visa lead, Reception, the assigned Counsellor, the assigned Telecaller, or Admin can open its profile and choose **Assign teacher**. Select an active teacher with access to the branch, IELTS or PTE, and the start date. One sprint is allowed per converted study application.
- **Teaching** uses the shared header branch and date filters. The roster shows assignments whose sprint overlaps the selected dates. Teachers see their own students. Admin can review the branch roster. A student link in a notification opens the individual assignment after the server checks access.
- The start date is Day 1 and the sprint ends on Day 10 on the calendar. Weekly off days come from **Settings → General** for the application branch. Attendance cannot be recorded on an off day or in the future. Two consecutive marked absences generate one Reception action per streak, even when an off day falls between them. A present or unmarked working day breaks the streak. Discipline flags create their own Reception action.
- **Action Center → Teaching** gives Reception parent-contact tasks and exam-fee tasks. Parent contact uses the phone numbers on the profile's family records. The WhatsApp button opens the selected parent's chat for Reception to send manually. Staff mark the action done after handling it. Exam-fee tasks record the handoff, while Finance will handle payment records.
- **Settings → Notifications** includes **Student assigned to Teaching** and **Language exam booked**. Admin can switch either off or choose the recipient roles. The assignment defaults to the selected teacher and the exam update defaults to Counselling, Reception and Filing. Action Center tasks remain available independently of those settings.
- Daily progress notes: one log per student per day, private to the student's teacher and Admin (both can create or edit it; the last save is kept). They are excluded from other users' responses and from audit metadata. The profile keeps its existing permissions for sensitive sections.
- Tourist Prep (skipped by the owner) and holiday dates beyond the configured weekly off days remain separate work.

The Teaching roster uses the same summary cards, table, pagination, and page layout as Call Performance. Select a student row to open the daily records table. The forms use the shared dialogs and fields, and Reception actions use the same row layout as the other Action Center tabs.

The Teaching roster's shared search matches student names and application codes across all pages within the selected branch and dates. The summary counts follow the search.

While Teaching loads, the roster shows its three summary cards and a seven-column table skeleton. Opening a student shows the student header and ten daily attendance row placeholders.

### Live inbox updates

The inbox uses the existing staff Socket.IO connection. The server signals conversation readers after it saves an incoming message, accepts a reply, records a delivery update, or closes or reopens a conversation. The signal contains the conversation ID and which inbox queries to refresh. Inbox APIs still check permissions when serving data. Delivery receipts refresh the thread. New messages and conversation changes refresh the list, thread, and header. The inbox refreshes again on reconnect.

The list, thread and header have a ten-minute backup refresh. The header also refreshes when the WhatsApp reply window expires. Deployment needs the Next.js and realtime processes restarted together so both use the same event catalogue.

### Production readiness checks, 13 December 2026

All 184 automated tests, TypeScript, repository lint, Prisma validation, the production build and four signed-out Chrome checks passed.

- The bell and sidebar share one scheduled summary refresh. Notifications refresh after commit and on reconnect. Notifications, call tasks, Action Center and Inbox use a ten-minute safety refresh. Switching tabs no longer triggers TanStack Query refetches. Visible online tabs check the session every minute.
- The Reports and Action Center badges share a branch lookup. Teaching requests daily attendance, private notes and weekly settings only for a selected student. Call performance includes table placeholders on both screens.
- All 25 SQL migrations replayed on an empty disposable PostgreSQL 17 instance. The existing Notification_userId_readAt_idx served the sample unread-count query. With 30 fake users and 30,000 notifications, 30 concurrent readers completed 300 count queries in 1.04 seconds on the local machine. This measures database reads only. The deployed migration history and full staff traffic still need verification.
- Run `npm test` for role and branch checks and notification delivery tests. With the local server running, `node scripts/check-browser.mjs` checks the sign-in form on Login, Teaching, Users and Settings with an isolated Chrome profile. Set CHROME_PATH if needed.
- Production request failures log the route pattern, request type and error category. Set up log collection and alert delivery on the host. The loader demo returns 404 in production. The admin setup script blocks NODE_ENV=production. Retire development credentials and rotate exposed secrets before launch.
- Pending checks include real signed-in sessions across departments, each endpoint's permissions, simultaneous staff workflows with background jobs, slow-network page transitions and interrupted saves. Review the schedule edit sheet before enabling it, as its submit handler currently only closes the sheet.

### Security headers and cross-site protection, 15 December 2026

- `proxy.ts` checks the Origin of every POST / PUT / PATCH / DELETE to `/api` against `BETTER_AUTH_URL` (webhooks, the job tick and Better Auth are exempt). **On every host, `BETTER_AUTH_URL` must be the exact public address of the CRM**, or every save is refused.
- `next.config.ts` adds Strict-Transport-Security (production), Permissions-Policy, Cross-Origin-Opener-Policy and `form-action 'self'` to the existing frame, nosniff and referrer headers.
- Still to do: a strict script Content-Security-Policy with a per-request nonce (Next.js guide `content-security-policy.md`). Test it first in Report-Only mode on the VPS: next-themes and the UI components need checking.
