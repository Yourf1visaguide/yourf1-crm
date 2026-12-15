"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpen, BriefcaseBusiness, Compass, FileLock2, FileX2, FolderOpen, GraduationCap, IdCard, KeyRound, Languages, Loader2, Plane, UserRound, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { useClientProfile, type ProfileResponse } from "../api/use-profile";
import {
  EDUCATION_FIELDS,
  FAMILY_FIELDS,
  IDENTITY_FIELDS,
  PERSONAL_GROUPS,
  PLAN_FIELDS,
  REFUSAL_FIELDS,
  TEST_FIELDS,
  TRAVEL_FIELDS,
  WORK_FIELDS,
  cleanObject,
  countryName,
  enumLabel,
  isEmptyObject,
  sectionValues,
  type Values,
} from "../fields";
import type { ProfileLead } from "../types";
import { Eyebrow } from "./field-controls";
import { CredentialsPanel } from "./credentials-panel";
import { DocumentsPanel } from "@/features/documents/components/documents-panel";
import { NotesPanel } from "./notes-panel";
import { ProfileHeader, currentStatus } from "./profile-header";
import { leadSourceLabel } from "@/features/clients/components/lead-source-badge";
import { LockedSection, ProfileSection, SectionCard } from "./profile-section";
import { TimelinePanel } from "./timeline-panel";

type TabId = "overview" | "notes" | "timeline" | "documents" | "credentials";

const PERSONAL_FIELDS = PERSONAL_GROUPS.flatMap((group) => group.fields);

/** Client profile: one shared page; every section and action follows the viewer's rules. */
export function ClientProfilePage({ clientId }: { clientId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const focusNoteId = params.get("note");
  const leadParam = params.get("lead");
  const tab = (params.get("tab") as TabId | null) ?? (focusNoteId ? "notes" : "overview");
  const profile = useClientProfile(clientId, leadParam);

  const setParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  if (profile.isPending) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-[1320px] items-center justify-center rounded-2xl border border-border/80 bg-card text-muted-foreground shadow-sm">
        <Loader2 className="size-5 animate-spin" />
      </div>
    );
  }
  if (profile.isError) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-[1320px] flex-col items-center justify-center gap-3 rounded-2xl border border-border/80 bg-card px-6 text-center shadow-sm">
        <Eyebrow>Client profile</Eyebrow>
        <p className="text-lg font-semibold tracking-tight">This profile is not available</p>
        <p className="text-sm text-muted-foreground">{profile.error.message} It may belong to another branch, or the lead is not assigned to you.</p>
        <Button variant="outline" nativeButton={false} render={<Link href="/clients" />}>
          Back to clients
        </Button>
      </div>
    );
  }

  const data = profile.data;
  const lead = data.leads.find((item) => item.id === data.selectedLeadId) ?? data.leads[0];
  const tabs: { id: TabId; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "notes", label: "Notes & follow-ups" },
    { id: "timeline", label: "Timeline" },
    ...(data.rules.sections.documents.view ? [{ id: "documents" as const, label: "Documents" }] : []),
    ...(data.rules.sections.credentials.view ? [{ id: "credentials" as const, label: "Credentials" }] : []),
  ];
  const active = tabs.some((item) => item.id === tab) ? tab : "overview";

  return (
    // The app shell already pads the page and draws the cover band; content sits in cards over it.
    <div className="mx-auto w-full max-w-[1320px] space-y-6">
      <ProfileHeader profile={data} lead={lead} onSelectLead={(leadId) => setParams({ lead: leadId })} />

      <div className="sticky top-2 z-10 rounded-2xl border border-border/80 bg-card/90 px-5 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-card/75 sm:px-8">
        <nav role="tablist" aria-label="Profile sections" className="flex gap-6 overflow-x-auto">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active === item.id}
              onClick={() => setParams({ tab: item.id === "overview" ? null : item.id, note: null })}
              className={cn(
                "whitespace-nowrap border-b-2 py-3.5 text-sm transition-colors",
                active === item.id ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      <div role="tabpanel">
        {active === "overview" && <Overview data={data} lead={lead} />}
        {active === "notes" && <NotesPanel clientId={clientId} leadId={lead.id} canAdd={data.rules.notes.add} seesAll={data.rules.notes.seeAll} focusNoteId={focusNoteId} />}
        {active === "timeline" && <TimelinePanel clientId={clientId} leadId={lead.id} leadCount={data.leads.length} />}
        {active === "documents" && <DocumentsPanel clientId={clientId} leadId={lead.id} />}
        {active === "credentials" &&
          (lead.application ? (
            <CredentialsPanel clientId={clientId} leadId={lead.id} />
          ) : (
            <ComingNext icon={FileLock2} title="No application yet" text="Credentials belong to the application, which is created when the lead is converted." />
          ))}
      </div>
    </div>
  );
}

function Overview({ data, lead }: { data: ProfileResponse; lead: ProfileLead }) {
  const { rules, versions, client } = data;
  const common = { clientId: client.id };
  const canPersonal = rules.sections.personal.edit;
  const canBackground = rules.sections.background.edit;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-6">
        <ProfileSection
          {...common}
          kind="object"
          section="personal"
          eyebrow="Client"
          title="Personal details"
          icon={UserRound}
          canEdit={canPersonal}
          version={versions.personal}
          values={sectionValues(data, "personal")}
          groups={PERSONAL_GROUPS}
          toPayload={(values: Values) => {
            const cleaned = cleanObject(PERSONAL_FIELDS, values);
            return {
              ...cleaned,
              currentAddress: isEmptyObject(cleaned.currentAddress) ? null : cleaned.currentAddress,
              permanentAddress: isEmptyObject(cleaned.permanentAddress) ? null : cleaned.permanentAddress,
            };
          }}
          isEmpty={() => false}
        />
        <ProfileSection
          {...common}
          kind="object"
          section="plan"
          eyebrow={lead.leadCode}
          title="Visa type & study plan"
          icon={Compass}
          canEdit={canBackground}
          version={versions.plan}
          values={sectionValues(data, "plan")}
          groups={[{ fields: PLAN_FIELDS }]}
          toPayload={(values: Values) => ({ ...cleanObject(PLAN_FIELDS, values), leadId: lead.id })}
          isEmpty={() => false}
        />
        <ProfileSection
          {...common}
          kind="list"
          section="education"
          title="Education"
          icon={GraduationCap}
          canEdit={canBackground}
          version={versions.education}
          values={sectionValues(data, "education")}
          listKey="records"
          fields={EDUCATION_FIELDS}
          addLabel="Add qualification"
          newRow={() => ({ level: "TWELFTH" })}
          rowTitle={(row) => [enumLabel(row.level as string), row.boardUniversity ?? row.institutionName].filter(Boolean).join(" · ")}
          emptyText="No education recorded yet."
        />
        <div className="grid gap-6 lg:grid-cols-2">
          <ProfileSection
            {...common}
            kind="list"
            section="tests"
            title="English tests"
            icon={Languages}
            canEdit={canBackground}
            version={versions.tests}
            values={sectionValues(data, "tests")}
            listKey="records"
            fields={TEST_FIELDS}
            addLabel="Add test"
            newRow={() => ({ testType: "IELTS" })}
            rowTitle={(row) => [enumLabel(row.testType as string), row.overallScore ? `Overall ${String(row.overallScore).replace(/\.00$/, "")}` : null].filter(Boolean).join(" · ")}
            emptyText="No test results yet."
          />
          <ProfileSection
            {...common}
            kind="list"
            section="work"
            title="Work experience"
            icon={BriefcaseBusiness}
            canEdit={canBackground}
            version={versions.work}
            values={sectionValues(data, "work")}
            listKey="records"
            fields={WORK_FIELDS}
            addLabel="Add job"
            newRow={() => ({ currentlyWorking: false })}
            rowTitle={(row) => [row.jobTitle, row.companyName].filter(Boolean).join(" at ")}
            emptyText="No work experience recorded."
          />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <ProfileSection
            {...common}
            kind="list"
            section="travel"
            title="Travel history"
            icon={Plane}
            canEdit={canBackground}
            version={versions.travel}
            values={sectionValues(data, "travel")}
            listKey="records"
            fields={TRAVEL_FIELDS}
            addLabel="Add trip"
            newRow={() => ({ purpose: "TOURIST" })}
            rowTitle={(row) => [row.country ? countryName(row) : null, row.purpose ? enumLabel(row.purpose as string) : null, typeof row.fromDate === "string" ? row.fromDate.slice(0, 4) : null].filter(Boolean).join(" · ")}
            emptyText="No trips abroad recorded."
          />
          <ProfileSection
            {...common}
            kind="list"
            section="refusals"
            title="Visa refusals"
            icon={FileX2}
            canEdit={canBackground}
            version={versions.refusals}
            values={sectionValues(data, "refusals")}
            listKey="records"
            fields={REFUSAL_FIELDS}
            addLabel="Add refusal"
            newRow={() => ({ purpose: "STUDY" })}
            rowTitle={(row) => [row.country ? countryName(row) : null, row.refusalYear ? String(row.refusalYear) : null, row.purpose ? enumLabel(row.purpose as string) : null].filter(Boolean).join(" · ")}
            emptyText={
              data.personal.isPreviousVisaRefusal
                ? `Personal details say there was a refusal${data.personal.previousVisaRefusalDetails ? ` ("${data.personal.previousVisaRefusalDetails}")` : ""}. Add the country and year here.`
                : "No visa refusals recorded."
            }
          />
        </div>
      </div>

      <aside className="min-w-0 space-y-6">
        <ProfileSection
          {...common}
          kind="list"
          section="family"
          title="Family"
          icon={Users}
          canEdit={canPersonal}
          version={versions.family}
          values={sectionValues(data, "family")}
          listKey="members"
          fields={FAMILY_FIELDS}
          addLabel="Add family member"
          newRow={() => ({ relationship: "FATHER" })}
          rowTitle={(row) => [row.name, row.relationship ? enumLabel(row.relationship as string) : null].filter(Boolean).join(" · ")}
          emptyText="No family members added."
        />
        {rules.sections.identity.view ? (
          <ProfileSection
            {...common}
            kind="object"
            section="identity"
            eyebrow="Restricted"
            title="Passport & ID"
            icon={IdCard}
            canEdit={rules.sections.identity.edit}
            version={versions.identity}
            values={sectionValues(data, "identity")}
            groups={[{ fields: IDENTITY_FIELDS }]}
            toPayload={(values: Values) => {
              const cleaned = cleanObject(IDENTITY_FIELDS, values);
              return { ...cleaned, passport: isEmptyObject(cleaned.passport) ? null : cleaned.passport };
            }}
          />
        ) : (
          <LockedSection icon={IdCard} title="Passport & ID" who="Reception, Filing and Admin" />
        )}
        {!rules.sections.credentials.view && <LockedSection icon={KeyRound} title="Credentials" who="Filing and Admin" />}
        <SectionCard icon={BookOpen} title="Leads">
          <ul className="space-y-3">
            {data.leads.map((item, index) => (
              <li key={item.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-mono text-xs">{item.leadCode}</span>
                  <span className="text-xs text-muted-foreground">
                    {leadSourceLabel(item.source)} · {new Date(item.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                </span>
                <span className="shrink-0 text-xs">{index === 0 ? <span className="font-medium">{currentStatus(item).label}</span> : currentStatus(item).label}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
      </aside>
    </div>
  );
}

function ComingNext({ icon: Icon, title, text }: { icon: typeof FolderOpen; title: string; text: string }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-3 rounded-2xl border border-dashed px-8 py-16 text-center">
      <span className="flex size-11 items-center justify-center rounded-xl border border-border/80 text-muted-foreground">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <Eyebrow>Next step</Eyebrow>
      <p className="text-base font-semibold tracking-tight">{title}</p>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
