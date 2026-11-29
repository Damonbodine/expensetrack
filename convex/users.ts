import { v } from "convex/values";
import { query, mutation, internalMutation } from "./_generated/server";
import { getCurrentUserOrThrow, requireRole, createAuditLog, clerkIdFromIdentity } from "./helpers";

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    // Returned even when inactive, so the app can show "Waiting for access".
    const subjectPart = clerkIdFromIdentity(identity);
    return await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", subjectPart))
      .unique();
  },
});

export const getUser = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    await getCurrentUserOrThrow(ctx);
    const user = await ctx.db.get(args.userId);
    if (!user) throw new Error("The requested resource was not found.");
    return user;
  },
});

export const listUsers = query({
  args: {
    role: v.optional(v.union(v.literal("Admin"), v.literal("Approver"), v.literal("Submitter"))),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const currentUser = await requireRole(ctx, "Admin");
    let usersQuery;
    if (args.role) {
      usersQuery = ctx.db.query("users").withIndex("by_role", (q) => q.eq("role", args.role!));
    } else {
      usersQuery = ctx.db.query("users");
    }
    const users = await usersQuery.collect();
    if (args.isActive !== undefined) {
      return users.filter((u) => u.isActive === args.isActive);
    }
    return users;
  },
});

// Creates the signed-in user's own record on first sign-in. Identity comes from
// the verified session, never the browser. New accounts are Submitters and
// inactive until an Admin activates them on the Users page.
export const upsertCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Authentication required. Please sign in to continue.");
    const clerkId = clerkIdFromIdentity(identity);
    const name = identity.name ?? identity.givenName ?? identity.email ?? "New user";
    const email = identity.email ?? "";
    const now = Date.now();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", clerkId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { lastLoginAt: now });
      return existing._id;
    }
    const userId = await ctx.db.insert("users", {
      clerkId,
      name,
      email,
      role: "Submitter",
      isActive: false,
      createdAt: now,
      updatedAt: now,
    });
    await createAuditLog(ctx, userId, "Create", "users", userId, "User account created");
    return userId;
  },
});

export const updateUser = mutation({
  args: {
    userId: v.id("users"),
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    department: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const currentUser = await getCurrentUserOrThrow(ctx);
    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("The requested resource was not found.");
    if (currentUser._id !== args.userId && currentUser.role !== "Admin") {
      throw new Error("You do not have permission to perform this action.");
    }
    // Department decides which budget lines a user can see, so only an Admin sets it.
    if (args.department !== undefined && args.department !== target.department && currentUser.role !== "Admin") {
      throw new Error("You do not have permission to perform this action.");
    }
    const { userId, ...fields } = args;
    const updates: Record<string, any> = {};
    for (const [key, val] of Object.entries(fields)) {
      if (val !== undefined) updates[key] = val;
    }
    updates.updatedAt = Date.now();
    await ctx.db.patch(args.userId, updates);
    await createAuditLog(ctx, currentUser._id, "Update", "users", args.userId, `Updated fields: ${Object.keys(updates).join(", ")}`);
    return args.userId;
  },
});

export const updateUserRole = mutation({
  args: {
    userId: v.id("users"),
    role: v.union(v.literal("Admin"), v.literal("Approver"), v.literal("Submitter")),
  },
  handler: async (ctx, args) => {
    const currentUser = await requireRole(ctx, "Admin");
    if (args.userId === currentUser._id) throw new Error("You can't change your own role.");
    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("The requested resource was not found.");
    const oldRole = target.role;
    await ctx.db.patch(args.userId, { role: args.role, updatedAt: Date.now() });
    await createAuditLog(ctx, currentUser._id, "Update", "users", args.userId, `Role changed from ${oldRole} to ${args.role}`);
    return args.userId;
  },
});

export const setUserActive = mutation({
  args: { userId: v.id("users"), isActive: v.boolean() },
  handler: async (ctx, args) => {
    const currentUser = await requireRole(ctx, "Admin");
    if (args.userId === currentUser._id) throw new Error("You can't deactivate yourself.");
    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("The requested resource was not found.");
    await ctx.db.patch(args.userId, { isActive: args.isActive, updatedAt: Date.now() });
    await createAuditLog(ctx, currentUser._id, "Update", "users", args.userId, args.isActive ? "User activated" : "User deactivated");
    return args.userId;
  },
});

// Bootstrap the first Admin in a fresh deployment. Not callable from the
// browser; run it from the Convex CLI after that person has signed in once:
//   npx convex run users:activateAdmin '{"email":"admin@example.org"}' --prod
export const activateAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const matches = (await ctx.db.query("users").take(1000)).filter(
      (u) => u.email.toLowerCase() === args.email.toLowerCase()
    );
    if (matches.length !== 1) {
      throw new Error(`Expected one user with that email, found ${matches.length}`);
    }
    await ctx.db.patch(matches[0]._id, { role: "Admin", isActive: true, updatedAt: Date.now() });
    return matches[0]._id;
  },
});
