import { readJson } from "@/lib/http/read-body";
import { NextRequest } from "next/server";

import { handleApiError, successResponse } from "@/lib/api-response";
import { requireConversationAccess } from "@/features/conversations/server/conversation-access";
import { setTags } from "@/features/conversations/server/conversation-internal";
import { setTagsSchema } from "@/features/conversations/schemas/conversation-schemas";
import type { InboxTag } from "@/features/conversations/routing";

type RouteContext = { params: Promise<{ id: string }> };

/** PUT /api/conversations/:id/tags — internal tags (people who can reply). */
export async function PUT(request: NextRequest, { params }: RouteContext) {
  try {
    const { id } = await params;
    const access = await requireConversationAccess(id, "reply");
    const { tags } = setTagsSchema.parse(await readJson(request));
    return successResponse({ tags: await setTags(access, tags as InboxTag[]) });
  } catch (error) {
    return handleApiError(error);
  }
}
