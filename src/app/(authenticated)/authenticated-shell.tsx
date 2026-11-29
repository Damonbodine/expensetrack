"use client";

import { ReactNode, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { UserButton } from "@clerk/nextjs";
import { api } from "@/convex/_generated/api";
import { Loader2 } from "lucide-react";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { DemoMode } from "@/components/demo-mode";

export function AuthenticatedShell({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const router = useRouter();
  const currentUser = useQuery(api.users.getCurrentUser, isAuthenticated ? {} : "skip");
  const upsertCurrentUser = useMutation(api.users.upsertCurrentUser);

  // Create the user's own record on first sign-in (inactive until an Admin activates it).
  useEffect(() => {
    if (isAuthenticated && currentUser === null) {
      upsertCurrentUser({}).catch(console.error);
    }
  }, [isAuthenticated, currentUser, upsertCurrentUser]);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace("/sign-in");
    }
  }, [authLoading, isAuthenticated, router]);

  if (authLoading || !isAuthenticated || !currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!currentUser.isActive) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="flex max-w-sm flex-col items-center gap-4 text-center">
          <p className="text-base font-semibold">Waiting for access</p>
          <p className="text-sm text-muted-foreground">
            Your account is set up. An Admin needs to activate it on the Users page before you can see expense data.
          </p>
          <UserButton />
        </div>
      </div>
    );
  }

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <main className="flex-1 p-6">{children}</main>
        <DemoMode />
      </SidebarInset>
    </SidebarProvider>
  );
}
