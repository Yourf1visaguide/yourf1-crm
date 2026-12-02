/**
 * Converts stored client phone numbers to E.164 ("+919876543210"), the format the app uses since
 * the WhatsApp/IVR work (lib/phone/normalize-phone.ts). Older rows used digits only
 * ("9876543210"), which never match new contacts, so the same person could become two clients.
 *
 * SAFE BY DEFAULT: without --apply it only reports what it would change.
 *   npx tsx scripts/normalize-client-phones.ts           # dry run (no changes)
 *   npx tsx scripts/normalize-client-phones.ts --apply   # write the changes
 *
 * Never merges anything: when two clients in one branch turn out to be the same number, both
 * are left unchanged and listed, so a person can decide which record to keep.
 * Phone numbers are printed masked.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

type Row = { id: string; clientCode: string; branchId: string | null; normalizedPhone: string | null; whatsappPhone: string | null };

async function main() {
  const apply = process.argv.includes("--apply");
  const { prisma } = await import("../lib/prisma");
  const { normalizePhone, maskPhone } = await import("../lib/phone/normalize-phone");

  const clients: Row[] = await prisma.client.findMany({
    select: { id: true, clientCode: true, branchId: true, normalizedPhone: true, whatsappPhone: true },
  });

  type Change = { row: Row; normalizedPhone: string | null; whatsappPhone: string | null };
  const changes: Change[] = [];
  const unparseable: Row[] = [];

  for (const row of clients) {
    const nextNormalized = row.normalizedPhone ? normalizePhone(row.normalizedPhone) : null;
    const nextWhatsApp = row.whatsappPhone ? normalizePhone(row.whatsappPhone) : null;
    if ((row.normalizedPhone && !nextNormalized) || (row.whatsappPhone && !nextWhatsApp)) {
      unparseable.push(row);
      continue;
    }
    if (nextNormalized !== row.normalizedPhone || nextWhatsApp !== row.whatsappPhone) {
      changes.push({ row, normalizedPhone: nextNormalized, whatsappPhone: nextWhatsApp });
    }
  }

  // Final value per client (changed or unchanged), to detect two clients ending up identical.
  const finalOf = new Map(clients.map((row) => [row.id, { normalizedPhone: row.normalizedPhone, whatsappPhone: row.whatsappPhone }]));
  for (const change of changes) finalOf.set(change.row.id, { normalizedPhone: change.normalizedPhone, whatsappPhone: change.whatsappPhone });

  const conflicts = new Set<string>();
  for (const field of ["normalizedPhone", "whatsappPhone"] as const) {
    const seen = new Map<string, string>();
    for (const row of clients) {
      const value = finalOf.get(row.id)?.[field];
      if (!value || !row.branchId) continue;
      const key = `${row.branchId}|${value}`;
      const other = seen.get(key);
      if (other) {
        conflicts.add(row.id);
        conflicts.add(other);
      } else seen.set(key, row.id);
    }
  }

  const safe = changes.filter((change) => !conflicts.has(change.row.id));

  console.log(`Clients: ${clients.length}`);
  console.log(`Need conversion: ${changes.length} (safe: ${safe.length}, skipped as duplicates: ${changes.length - safe.length})`);
  for (const change of safe) {
    console.log(`  ${change.row.clientCode}: ${maskPhone(change.row.normalizedPhone)} -> ${maskPhone(change.normalizedPhone)}`);
  }
  if (conflicts.size > 0) {
    console.log(`\nSame number twice in one branch (merge by hand, left unchanged):`);
    for (const row of clients.filter((item) => conflicts.has(item.id))) {
      console.log(`  ${row.clientCode} (branch ${row.branchId}): ${maskPhone(finalOf.get(row.id)?.normalizedPhone ?? null)}`);
    }
  }
  if (unparseable.length > 0) {
    console.log(`\nNot a valid phone number (left unchanged, fix by hand):`);
    for (const row of unparseable) console.log(`  ${row.clientCode}`);
  }

  if (!apply) {
    console.log(`\nDry run: nothing changed. Run again with --apply to write the ${safe.length} safe change(s).`);
    return;
  }

  // One transaction: all safe changes or none.
  await prisma.$transaction([
    ...safe.map((change) =>
      prisma.client.update({
        where: { id: change.row.id },
        data: { normalizedPhone: change.normalizedPhone, whatsappPhone: change.whatsappPhone },
      }),
    ),
    // Audit (system change): one summary row, in the same transaction.
    prisma.auditLog.create({
      data: { actorId: null, action: "CLIENT_PHONES_NORMALIZED", entityType: "Client", entityId: "bulk", metadata: { changed: safe.length } },
    }),
  ]);
  console.log(`\nApplied ${safe.length} change(s).`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    const { prisma } = await import("../lib/prisma");
    await prisma.$disconnect();
  });
