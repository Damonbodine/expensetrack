import { MutationCtx, QueryCtx } from "./_generated/server";
import { Id, Doc } from "./_generated/dataModel";

type ConvexCtx = { auth: { getUserIdentity: () => Promise<{ subject?: string; tokenIdentifier?: string } | null> }; db: any };

// Users are stored by the Clerk user id (the part after "|" in tokenIdentifier).
// Every lookup and insert goes through this so both sides stay consistent.
export function clerkIdFromIdentity(identity: { subject?: string; tokenIdentifier?: string }): string {
  const clerkId = identity.tokenIdentifier ?? identity.subject ?? "";
  // tokenIdentifier is typically "https://clerk.xxx|user_xxx" -- we store just the user_xxx part
  return clerkId.includes("|") ? clerkId.split("|").pop()! : clerkId;
}

async function findCurrentUser(ctx: ConvexCtx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const subjectPart = clerkIdFromIdentity(identity);
  return await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q: any) => q.eq("clerkId", subjectPart))
    .unique();
}

/** The signed-in user's record, only if an Admin has activated it. */
export async function getActiveUser(ctx: ConvexCtx): Promise<Doc<"users"> | null> {
  const user = await findCurrentUser(ctx);
  if (!user || !user.isActive) return null;
  return user;
}

export async function getCurrentUserOrThrow(ctx: ConvexCtx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Authentication required. Please sign in to continue.");
  const user = await findCurrentUser(ctx);
  if (!user) throw new Error("User profile not found. Please complete registration.");
  // New sign-ups are inactive until an Admin activates them on the Users page.
  if (!user.isActive) throw new Error("Your account is waiting for an Admin to activate it.");
  return user;
}

export async function requireRole(ctx: ConvexCtx, ...roles: string[]): Promise<Doc<"users">> {
  const user = await getCurrentUserOrThrow(ctx);
  if (!roles.includes(user.role)) {
    throw new Error("You do not have permission to perform this action.");
  }
  return user;
}

export async function createAuditLog(
  ctx: { db: any },
  userId: Id<"users">,
  action: "Create" | "Update" | "Delete" | "StatusChange" | "Approve" | "Reject" | "Reimburse" | "Login",
  entityType: string,
  entityId: string,
  details?: string
) {
  await ctx.db.insert("auditLogs", {
    userId,
    action,
    entityType,
    entityId,
    details,
    createdAt: Date.now(),
  });
}

export async function createNotification(
  ctx: { db: any },
  userId: Id<"users">,
  type: "ReportSubmitted" | "ReportApproved" | "ReportRejected" | "ExpenseReimbursed" | "BudgetWarning" | "BudgetExceeded" | "SystemAlert",
  title: string,
  message: string,
  link?: string
) {
  await ctx.db.insert("notifications", {
    userId,
    type,
    title,
    message,
    link,
    isRead: false,
    createdAt: Date.now(),
  });
}
