// lib/api/api-error.ts

export type ApiErrorCode =
  | "UNAUTHENTICATED"
  | "INVALID_PAGINATION"
  | "FORBIDDEN"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL_SERVER_ERROR"
  | "INVALID_JSON"
  | "ROLE_ASSIGNMENT_FORBIDDEN"
  | "BAD_REQUEST"
  | "EMPLOYEE_CODE_EXISTS"
  | "AUTH_USER_CREATE_FAILED"
  | "EMAIL_ALREADY_EXISTS"
  | "EMPLOYEE_EXISTS"
  | "SELF_DEACTIVATION_NOT_ALLOWED"
  | "EMPLOYEE_CREATE_FAILED"
  | "EMPLOYEE_ALREADY_EXISTS"
  // The user's own branch is inactive: no access at all (non-admins).
  | "BRANCH_INACTIVE"
  // Writing to an inactive branch: its data is read-only for everyone.
  | "BRANCH_READ_ONLY"
  // Uploads
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_FILE_TYPE"
  // Client profile
  | "STALE_EDIT" // someone else saved the section first: reload
  | "DUPLICATE_PHONE"
  | "LEAD_STILL_ACTIVE"; // a new lead needs the previous one closed

export class ApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);

    this.name = "ApiError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// throw new ApiError(
//   404,
//   "NOT_FOUND",
//   "Employee not found",
// );

// throw new ApiError(
//   409,
//   "CONFLICT",
//   "An employee with this email already exists",
// );

// throw new ApiError(
//   403,
//   "FORBIDDEN",
//   "You do not have permission to perform this action",
// );