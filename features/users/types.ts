import type {
  DEPARTMENT,
  ROLES,
  EmploymentStatus,
} from "@/prisma/generated/prisma/client";

export type EmployeeListItem = {
  id: string;
  employeeCode: string;
  name: string;
  department: DEPARTMENT;
  designation: string | null;
  joiningDate: string;
  employmentStatus: EmploymentStatus;

  user: {
    id: string;
    email: string;
    isActive: boolean;
    roles: ROLES[];
    branchId: string | null;
    branch: {
      id: string;
      name: string;
      branchCode: string;
    } | null;
    /** Extra branches this employee can view and work in. */
    additionalBranchIds: string[];
  };
};

export type EmployeeListResponse = {
  employees: EmployeeListItem[];

  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};
