import { readJson } from "@/lib/http/read-body";
import { NextRequest } from "next/server";

import {
  handleApiError,
  successResponse,
} from "@/lib/api-response";

import { requirePermission } from "@/lib/auth/require-permission";
import { assertEmployeesInActorBranches } from "@/features/users/services/employee-access";

import {
  workScheduleSchema,
} from "@/features/users/schemas/user-schema";

import {
  changeEmployeeSchedule,
} from "@/features/users/services/employee-service";

type RouteContext = {
  params: Promise<{
    employeeId: string;
  }>;
};

export async function POST(
  request: NextRequest,
  { params }: RouteContext,
) {
  try {
    const actor = await requirePermission("EMPLOYEE_UPDATE");

    const { employeeId } = await params;

    await assertEmployeesInActorBranches(actor, [employeeId], "write");

    const body = await readJson(request);

    const data = workScheduleSchema.parse(body);

    const schedule =
      await changeEmployeeSchedule(
        employeeId,
        data,
        actor.id,
      );

    return successResponse(schedule, {
      status: 201,
      message: "Schedule updated successfully.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}