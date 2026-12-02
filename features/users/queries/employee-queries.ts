import "server-only";

import { prisma } from "@/lib/prisma";
import { Prisma, ROLES } from "@/prisma/generated/prisma/client";
import { getAccessibleBranchIds } from "@/lib/auth/branch-access";

import type { EmployeeListQuery } from "@/features/users/schemas/employee-list-schema";


function officeDateStart(value: string) {
  return new Date(`${value}T00:00:00.000+05:30`);
}

function officeDateEndExclusive(value: string) {
  const date = officeDateStart(value);
  date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function getOrderBy(
  sortBy: EmployeeListQuery["sortBy"],
  sortOrder: EmployeeListQuery["sortOrder"],
): Prisma.EmployeeOrderByWithRelationInput {
  switch (sortBy) {
    case "employeeCode":
      return {
        employeeCode: sortOrder,
      };

    case "department":
      return {
        department: sortOrder,
      };

    case "designation":
      return {
        designation: sortOrder,
      };

    case "joiningDate":
      return {
        joiningDate: sortOrder,
      };

    case "employmentStatus":
      return {
        employmentStatus: sortOrder,
      };

    case "name":
    default:
      return {
        user: {
          name: sortOrder,
        },
      };
  }
}


type EmployeeListActor = {
  id: string;
  email: string;
  employeeId: string | null;
  roles: ROLES[];
  branchId: string | null;
  branchAccesses: {
    branchId: string;
  }[];
};


export async function getEmployees(
  query: EmployeeListQuery,
  actor: EmployeeListActor,
  /** Selected branch; null = all branches the actor can access. */
  selectedBranchId: string | null = null,
) {
  const {
    page,
    limit,
    search,
    sortBy,
    sortOrder,
    from,
    to,
  } = query;

  const normalizedSearch = search?.trim();

const accessibleBranchIds = getAccessibleBranchIds(actor);

const branchWhere: Prisma.EmployeeWhereInput =
  accessibleBranchIds === null
    ? {}
    : {
        user: {
          is: {
            branchId: {
              in: accessibleBranchIds,
            },
          },
        },
      };

const searchWhere: Prisma.EmployeeWhereInput =
  normalizedSearch
    ? {
        OR: [
          {
            employeeCode: {
              contains: normalizedSearch,
              mode: "insensitive",
            },
          },
          {
            user: {
              is: {
                email: {
                  contains: normalizedSearch,
                  mode: "insensitive",
                },
              },
            },
          },
          {
            user: {
              is: {
                name: {
                  contains: normalizedSearch,
                  mode: "insensitive",
                },
              },
            },
          },
        ],
      }
    : {};

// Employees working in the selected branch: primary or additional access.
const selectedBranchWhere: Prisma.EmployeeWhereInput = selectedBranchId
  ? {
      user: {
        is: {
          OR: [
            { branchId: selectedBranchId },
            { branchAccesses: { some: { branchId: selectedBranchId } } },
          ],
        },
      },
    }
  : {};

// Account created date, office-day boundaries (IST): [from 00:00, day after `to` 00:00).
const createdAtRange: Prisma.DateTimeFilter = {};
if (from) createdAtRange.gte = officeDateStart(from);
if (to) createdAtRange.lt = officeDateEndExclusive(to);

const dateWhere: Prisma.EmployeeWhereInput =
  from || to ? { user: { is: { createdAt: createdAtRange } } } : {};

const where: Prisma.EmployeeWhereInput = {
  AND: [branchWhere, selectedBranchWhere, dateWhere, searchWhere],
};

  const orderBy = getOrderBy(sortBy, sortOrder);

  const [employees, total] = await prisma.$transaction([
    prisma.employee.findMany({
      where,

      select: {
        id: true,
        employeeCode: true,
        department: true,
        designation: true,
        joiningDate: true,
        employmentStatus: true,

        user: {
          select: {
            id: true,
            email: true,
            isActive: true,
            roles: true,
            name: true,
            branchId: true,
            branch: {
              select: {
                id: true,
                name: true,
                branchCode: true,
              },
            },
            branchAccesses: { select: { branchId: true } },
          },
        },
      },

      orderBy: [
        orderBy,
        {
          id: "asc",
        },
      ],

      skip: (page - 1) * limit,
      take: limit,
    }),

    prisma.employee.count({
      where,
    }),
  ]);

  return {
    employees: employees.map((employee) => ({
      id: employee.id,
      employeeCode: employee.employeeCode,
      name: employee.user.name,
      department: employee.department,
      designation: employee.designation,
      joiningDate: employee.joiningDate,
      employmentStatus: employee.employmentStatus,

      user: {
        id: employee.user.id,
        email: employee.user.email,
        isActive: employee.user.isActive,
        roles: employee.user.roles,
        branchId: employee.user.branchId,
        branch: employee.user.branch,
        additionalBranchIds: employee.user.branchAccesses.map((access) => access.branchId),
      },
    })),

    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}
