/**
 * Who may see whom online: the same rule as who may chat with whom.
 * Admin sees everyone and everyone sees Admin; others see colleagues who share a branch.
 * Pure (unit-tested); used by realtime/server.ts.
 */
export type PresencePerson = { admin: boolean; branches: readonly string[] };

export function canSeePresence(viewer: PresencePerson, target: PresencePerson): boolean {
  if (viewer.admin || target.admin) return true;
  return viewer.branches.some((branch) => target.branches.includes(branch));
}

/** Socket.IO rooms a person joins, so presence reaches exactly the people allowed to see it. */
export function presenceRooms(person: PresencePerson): { listen: string[]; announceTo: string[] } {
  if (person.admin) {
    // Admin hears everyone (non-admins announce to "admins") and is announced to everyone.
    return { listen: ["admins", "everyone"], announceTo: ["everyone"] };
  }
  const branchRooms = person.branches.map((branch) => `branch:${branch}`);
  return { listen: ["everyone", ...branchRooms], announceTo: ["admins", ...branchRooms] };
}
