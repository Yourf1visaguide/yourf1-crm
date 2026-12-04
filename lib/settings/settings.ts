import "server-only";

import { ApiError } from "@/lib/api-error";
import { writeAudit } from "@/lib/audit/audit";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client";

import { SETTINGS, SETTING_KEYS, isSensitiveSetting, type SettingKey, type SettingValue } from "./registry";

/**
 * Company settings with per-branch values.
 *   Lookup order: this branch's value → the company value → the default in the registry.
 * Stored rows: scope "" = company, scope <branchId> = that branch. A branch without its own value
 * follows the company value, so changing the company value changes every such branch.
 */

type Db = Prisma.TransactionClient | typeof prisma;
type Values<K extends SettingKey> = { [P in K]: SettingValue<P> };

const COMPANY = "";
const scopeOf = (branchId: string | null | undefined) => branchId ?? COMPANY;

/** A stored value that no longer fits its rules (e.g. a range changed) is ignored. */
function parse<K extends SettingKey>(key: K, stored: unknown): SettingValue<K> | undefined {
  const result = SETTINGS[key].schema.safeParse(stored);
  return result.success ? (result.data as SettingValue<K>) : undefined;
}

type Rows = Map<string, unknown>; // `${scope}|${key}` -> value

function resolve<K extends SettingKey>(rows: Rows, key: K, branchId: string | null | undefined): SettingValue<K> {
  const branchValue = branchId ? parse(key, rows.get(`${branchId}|${key}`)) : undefined;
  return branchValue ?? parse(key, rows.get(`${COMPANY}|${key}`)) ?? (SETTINGS[key].default as SettingValue<K>);
}

async function loadRows(db: Db, keys: readonly SettingKey[], scopes: string[] | null): Promise<Rows> {
  const rows = await db.appSetting.findMany({
    where: { key: { in: [...keys] }, ...(scopes ? { scope: { in: scopes } } : {}) },
    select: { key: true, scope: true, value: true },
  });
  return new Map(rows.map((row) => [`${row.scope}|${row.key}`, row.value]));
}

/** Settings as they apply in one branch (null = company-wide value). */
export async function getSettings<K extends SettingKey>(
  keys: readonly K[],
  options: { branchId?: string | null; db?: Db } = {},
): Promise<Values<K>> {
  const db = options.db ?? prisma;
  const scopes = options.branchId ? [COMPANY, options.branchId] : [COMPANY];
  const rows = await loadRows(db, keys, scopes);
  return Object.fromEntries(keys.map((key) => [key, resolve(rows, key, options.branchId)])) as Values<K>;
}

export async function getSetting<K extends SettingKey>(key: K, options: { branchId?: string | null; db?: Db } = {}): Promise<SettingValue<K>> {
  return (await getSettings([key], options))[key];
}

/**
 * For jobs that handle many branches at once: one query, then a lookup per branch.
 *   const settingsFor = await settingsResolver(["telecalling.escalateAfterMinutes"]);
 *   settingsFor(lead.branchId)["telecalling.escalateAfterMinutes"]
 */
export async function settingsResolver<K extends SettingKey>(keys: readonly K[], db: Db = prisma) {
  const rows = await loadRows(db, keys, null);
  const cache = new Map<string, Values<K>>();
  return (branchId: string | null | undefined): Values<K> => {
    const scope = scopeOf(branchId);
    let values = cache.get(scope);
    if (!values) {
      values = Object.fromEntries(keys.map((key) => [key, resolve(rows, key, branchId)])) as Values<K>;
      cache.set(scope, values);
    }
    return values;
  };
}

export type SettingSource = "branch" | "company" | "default";

export type SettingView = {
  key: SettingKey;
  value: unknown; // what applies here
  source: SettingSource; // where that value comes from
  companyValue: unknown; // what a branch falls back to
  defaultValue: unknown;
  updatedAt: string | null; // of the value stored at this level
};

/** Every setting as it applies to the company (branchId null) or to one branch. */
export async function listSettings(branchId: string | null): Promise<SettingView[]> {
  const scopes = branchId ? [COMPANY, branchId] : [COMPANY];
  const rows = await prisma.appSetting.findMany({ where: { scope: { in: scopes } }, select: { key: true, scope: true, value: true, updatedAt: true } });
  const map: Rows = new Map(rows.map((row) => [`${row.scope}|${row.key}`, row.value]));
  const updated = new Map(rows.map((row) => [`${row.scope}|${row.key}`, row.updatedAt]));
  const here = scopeOf(branchId);

  return SETTING_KEYS.map((key) => {
    const companyStored = parse(key, map.get(`${COMPANY}|${key}`));
    const branchStored = branchId ? parse(key, map.get(`${branchId}|${key}`)) : undefined;
    const companyValue = companyStored ?? SETTINGS[key].default;
    const source: SettingSource = branchStored !== undefined ? "branch" : companyStored !== undefined ? "company" : "default";
    return {
      key,
      value: branchStored ?? companyValue,
      source,
      companyValue,
      defaultValue: SETTINGS[key].default,
      updatedAt: updated.get(`${here}|${key}`)?.toISOString() ?? null,
    };
  });
}

async function assertBranch(db: Db, branchId: string | null) {
  if (!branchId) return null;
  const branch = await db.branch.findUnique({ where: { id: branchId }, select: { id: true, name: true } });
  if (!branch) throw new ApiError("NOT_FOUND", "Branch not found.", 404);
  return branch;
}

/** Saves one setting for the company or one branch (validated, audited before → after). */
export async function saveSetting(key: SettingKey, input: unknown, actorId: string, branchId: string | null) {
  const parsed = SETTINGS[key].schema.safeParse(input);
  if (!parsed.success) throw new ApiError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Invalid value.", 400);
  const value = parsed.data as Prisma.InputJsonValue;
  const scope = scopeOf(branchId);

  await prisma.$transaction(async (tx) => {
    const branch = await assertBranch(tx, branchId);
    const before = await getSetting(key, { branchId, db: tx });
    await tx.appSetting.upsert({
      where: { key_scope: { key, scope } },
      create: { key, scope, value, updatedById: actorId },
      update: { value, updatedById: actorId },
    });
    await writeAudit(tx, {
      actorId,
      action: "SETTING_UPDATED",
      entityType: "AppSetting",
      entityId: key,
      branchId: branch?.id ?? null,
      metadata: { label: SETTINGS[key].label, sensitive: isSensitiveSetting(key), branchName: branch?.name ?? null, before, after: parsed.data },
    });
  });
}

/** Company: back to the default. Branch: back to following the company value. Audited. */
export async function resetSetting(key: SettingKey, actorId: string, branchId: string | null) {
  await prisma.$transaction(async (tx) => {
    const branch = await assertBranch(tx, branchId);
    const before = await getSetting(key, { branchId, db: tx });
    const removed = await tx.appSetting.deleteMany({ where: { key, scope: scopeOf(branchId) } });
    if (removed.count === 0) return;
    const after = await getSetting(key, { branchId, db: tx });
    await writeAudit(tx, {
      actorId,
      action: "SETTING_UPDATED",
      entityType: "AppSetting",
      entityId: key,
      branchId: branch?.id ?? null,
      metadata: { label: SETTINGS[key].label, sensitive: isSensitiveSetting(key), branchName: branch?.name ?? null, before, after, reset: true },
    });
  });
}

/**
 * New branch "copy settings from another branch": copies only that branch's OWN values. Whatever
 * it takes from the company keeps following the company in the new branch too.
 */
export async function copyBranchSettings(tx: Prisma.TransactionClient, fromBranchId: string, toBranchId: string, actorId: string) {
  const rows = await tx.appSetting.findMany({ where: { scope: fromBranchId }, select: { key: true, value: true } });
  const valid = rows.filter((row): row is { key: SettingKey; value: Prisma.JsonValue } => SETTING_KEYS.includes(row.key as SettingKey));
  if (valid.length === 0) return 0;
  await tx.appSetting.createMany({
    data: valid.map((row) => ({ key: row.key, scope: toBranchId, value: row.value as Prisma.InputJsonValue, updatedById: actorId })),
    skipDuplicates: true,
  });
  return valid.length;
}

/** A deleted branch leaves no settings behind. */
export async function deleteBranchSettings(tx: Prisma.TransactionClient, branchId: string) {
  await tx.appSetting.deleteMany({ where: { scope: branchId } });
}
