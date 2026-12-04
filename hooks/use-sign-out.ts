"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { authClient } from "@/lib/auth-client";

/**
 * One sign-out for the whole app (sidebar footer and header menu). Show a full-screen loader while
 * `signingOut` is true. Every cached response is dropped, so the next person on this browser sees
 * none of this user's data.
 */
export function useSignOut() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = React.useState(false);

  const signOut = React.useCallback(async () => {
    setSigningOut(true);
    try {
      await authClient.signOut();
    } finally {
      queryClient.clear();
      router.replace("/login");
      router.refresh();
    }
  }, [queryClient, router]);

  return { signOut, signingOut };
}
