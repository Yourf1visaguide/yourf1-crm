import { notFound } from "next/navigation";

import { requirePermission } from "@/lib/auth/require-permission";
import { assertEmployeesInActorBranches } from "@/features/users/services/employee-access";

import {
  getEmployeeProfile,
} from "@/features/users/queries/employee-profile-queries";

import {
  EmployeeProfile,
} from "@/features/users/components/employee-profile";

type EmployeeProfilePageProps = {
  params: Promise<{
    employeeId: string;
  }>;
};

export const metadata = { title: "Employee profile" };

export default async function EmployeeProfilePage({
  params,
}: EmployeeProfilePageProps) {
  const actor = await requirePermission("EMPLOYEE_READ");

  const { employeeId } = await params;

  // Employees outside the viewer's branches show as "not found".
  try {
    await assertEmployeesInActorBranches(actor, [employeeId], "read");
  } catch {
    notFound();
  }

  const employee = await getEmployeeProfile(employeeId);

  if (!employee) {
    notFound();
  }

  return (
    <EmployeeProfile
      employee={employee}
      backHref="/users"
      backLabel="Employees"
    />
  );
}
