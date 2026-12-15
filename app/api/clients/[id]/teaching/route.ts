import type { NextRequest } from "next/server";
import { handleApiError, successResponse } from "@/lib/api-response";
import { routeId, readJson } from "@/features/client-profile/server/route-helpers";
import { assignTeacher, getEnrollmentOptions, updateEnrollment } from "@/features/teaching/server/enrollment";
import { enrollmentInput, enrollmentUpdateInput } from "@/features/teaching/schemas";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  try {
    return successResponse(await getEnrollmentOptions(routeId((await params).id), routeId(request.nextUrl.searchParams.get("lead") ?? undefined, "Lead")));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: Context) {
  try {
    const clientId = routeId((await params).id);
    const leadId = routeId(request.nextUrl.searchParams.get("lead") ?? undefined, "Lead");
    const input = enrollmentInput.parse(await readJson(request));
    return successResponse(await assignTeacher(clientId, leadId, input), { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Change the teacher / start date / course (Reception + Admin; checked in updateEnrollment). */
export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const clientId = routeId((await params).id);
    const leadId = routeId(request.nextUrl.searchParams.get("lead") ?? undefined, "Lead");
    const input = enrollmentUpdateInput.parse(await readJson(request));
    return successResponse(await updateEnrollment(clientId, leadId, input));
  } catch (error) {
    return handleApiError(error);
  }
}
