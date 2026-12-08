import "server-only";

import { prisma } from "@/lib/prisma";
import { REALTIME_EVENTS } from "@/lib/realtime/events";
import { kickUser, publishToUsers } from "@/lib/realtime/publish";
import { logError } from "@/lib/log-error";

/** Refresh the affected staff member and their existing conversations after a committed access change. */
export async function refreshChatAccess(userId: string) {
  await kickUser(userId);
  try {
    const chats = await prisma.chatConversation.findMany({
      where: { OR: [{ userAId: userId }, { userBId: userId }] }, select: { userAId: true, userBId: true },
    });
    const partners = chats.map((row) => row.userAId === userId ? row.userBId : row.userAId);
    for (let i = 0; i < partners.length; i += 200) {
      await publishToUsers(partners.slice(i, i + 200), REALTIME_EVENTS.chatAccess, {});
    }
  } catch (error) {
    logError("chat.refresh_access", error);
  }
}
