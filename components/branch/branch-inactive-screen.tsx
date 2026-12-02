"use client";

import * as React from "react";
import { Building2, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

// Shown instead of the app when a non-admin's primary branch is inactive.
export function BranchInactiveScreen({ branchName }: { branchName: string | null }) {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await authClient.signOut();
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-xl border bg-card p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-destructive/10">
          <Building2 className="size-6 text-destructive" />
        </div>

        <h1 className="text-lg font-semibold text-foreground">
          Your branch has been deactivated
        </h1>

        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          {branchName ? <>The <span className="font-medium text-foreground">{branchName}</span> branch</> : "Your branch"}{" "}
          is currently inactive, so your account cannot access the CRM. Please contact an administrator.
        </p>

        <Button
          variant="outline"
          className="mt-6"
          onClick={handleSignOut}
          disabled={isSigningOut}
        >
          <LogOut className="mr-2 size-4" />
          {isSigningOut ? "Signing out..." : "Sign out"}
        </Button>
      </div>
    </main>
  );
}
