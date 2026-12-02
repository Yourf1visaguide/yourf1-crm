import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { username } from "better-auth/plugins";
import { prisma } from "@/lib/prisma";
import { authAuditAfter, authAuditBefore } from "@/lib/audit/auth-audit";

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),

  emailAndPassword: {
    enabled: true,
  },

  // No public sign-up: accounts are created only by HR/Admin in Users (createEmployee calls
  // auth.api.signUpEmail on the server, which does not go through this HTTP route).
  disabledPaths: ["/sign-up/email"],

  // Sign-in (success and failure), sign-out and password changes go to the audit log.
  hooks: {
    before: authAuditBefore,
    after: authAuditAfter,
  },

  plugins: [
    username({
      immutableUsername: true,
      displayUsername: false,
    }),
  ],
});
