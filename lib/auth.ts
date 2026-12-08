import { canUseAccount } from "@/lib/auth/account-status";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { username } from "better-auth/plugins";
import { APIError } from "better-auth/api";
import { prisma } from "@/lib/prisma";
import { authAuditAfter, authAuditBefore } from "@/lib/audit/auth-audit";

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),

  emailAndPassword: {
    enabled: true,
    autoSignIn: false, // Provisioned staff sign in after the employee transaction commits.
  },

  // No public sign-up: accounts are created only by HR/Admin in Users (createEmployee calls
  // auth.api.signUpEmail on the server, which does not go through this HTTP route).
  disabledPaths: ["/sign-up/email"],

  // Sign-in (success and failure), sign-out and password changes go to the audit log.
  hooks: {
    before: authAuditBefore,
    after: authAuditAfter,
  },

  // A deactivated account cannot get a session at all (sign-in is refused, not just later pages).
  // Deactivating someone also deletes their open sessions (employee service).
  databaseHooks: {
    session: {
      create: {
        async before(session) {
          const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { isActive: true, employee: { select: { employmentStatus: true } } } });
          if (!canUseAccount(user)) {
            throw APIError.from("FORBIDDEN", { message: "This account is deactivated. Contact your administrator.", code: "ACCOUNT_DEACTIVATED" });
          }
        },
      },
    },
  },

  plugins: [
    username({
      immutableUsername: true,
      displayUsername: false,
    }),
  ],
});
