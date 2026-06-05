import { query, mutation } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";

/**
 * Helper to check if a user is a member of an organisation.
 */
async function checkMembership(ctx: any, userId: any, organisationId: any) {
  const member = await ctx.db
    .query("members")
    .withIndex("by_organisation_id_and_user_id", (q: any) =>
      q.eq("organisationId", organisationId).eq("userId", userId)
    )
    .unique();

  if (!member) {
    throw new Error("You are not a member of this organisation");
  }
  return member;
}

/**
 * Lists expenses for an organisation.
 */
export const listExpenses = query({
  args: {
    organisationId: v.id("organisations"),
    categoryId: v.optional(v.id("expenseCategories")),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return [];
    }
    await checkMembership(ctx, userId, args.organisationId);

    let expenses = await ctx.db
      .query("expenses")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .order("desc")
      .take(200);

    // Filter by category or date range if provided
    if (args.categoryId) {
      expenses = expenses.filter((e) => e.categoryId === args.categoryId);
    }
    if (args.startDate !== undefined) {
      expenses = expenses.filter((e) => e.date >= (args.startDate ?? 0));
    }
    if (args.endDate !== undefined) {
      expenses = expenses.filter((e) => e.date <= (args.endDate ?? Infinity));
    }

    // Sort descending by date
    expenses.sort((a, b) => b.date - a.date);

    // Resolve category and cashier name
    const resolved = [];
    for (const e of expenses) {
      const category = await ctx.db.get(e.categoryId);
      const cashier = await ctx.db.get(e.cashierId);
      const cashierName = cashier
        ? (cashier.name || `${cashier.firstName || ""} ${cashier.lastName || ""}`.trim() || "Cashier")
        : "Unknown Cashier";
      resolved.push({
        ...e,
        categoryName: category ? category.name : "Uncategorized",
        cashierName,
      });
    }

    return resolved;
  },
});

/**
 * Lists active (non-archived) expense categories for an organisation.
 */
export const listCategories = query({
  args: {
    organisationId: v.id("organisations"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return [];
    }
    await checkMembership(ctx, userId, args.organisationId);

    const categories = await ctx.db
      .query("expenseCategories")
      .withIndex("by_organisation_id_and_archived", (q) => q.eq("organisationId", args.organisationId).eq("archived", false))
      .take(200);

    return categories;
  },
});

/**
 * Creates an expense category.
 */
export const createCategory = mutation({
  args: {
    organisationId: v.id("organisations"),
    name: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }
    await checkMembership(ctx, userId, args.organisationId);

    const existing = await ctx.db
      .query("expenseCategories")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .take(200);

    const activeDuplicate = existing.find(
      (c) => c.name.toLowerCase() === args.name.toLowerCase() && !c.archived
    );

    if (activeDuplicate) {
      return activeDuplicate._id;
    }

    const archivedDuplicate = existing.find(
      (c) => c.name.toLowerCase() === args.name.toLowerCase() && c.archived
    );

    if (archivedDuplicate) {
      await ctx.db.patch(archivedDuplicate._id, {
        archived: false,
        description: args.description || archivedDuplicate.description,
      });
      return archivedDuplicate._id;
    }

    const categoryId = await ctx.db.insert("expenseCategories", {
      organisationId: args.organisationId,
      name: args.name.trim(),
      description: args.description?.trim(),
      archived: false,
    });

    return categoryId;
  },
});

/**
 * Archives an expense category (soft delete).
 */
export const archiveCategory = mutation({
  args: {
    organisationId: v.id("organisations"),
    categoryId: v.id("expenseCategories"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }
    await checkMembership(ctx, userId, args.organisationId);

    const category = await ctx.db.get(args.categoryId);
    if (!category || category.organisationId !== args.organisationId) {
      throw new Error("Category not found in this organisation");
    }

    await ctx.db.patch(args.categoryId, {
      archived: true,
    });

    return args.categoryId;
  },
});

/**
 * Updates (renames) an expense category.
 */
export const updateCategory = mutation({
  args: {
    organisationId: v.id("organisations"),
    categoryId: v.id("expenseCategories"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }
    await checkMembership(ctx, userId, args.organisationId);

    const category = await ctx.db.get(args.categoryId);
    if (!category || category.organisationId !== args.organisationId) {
      throw new Error("Category not found in this organisation");
    }

    // Check for duplicate name
    const existing = await ctx.db
      .query("expenseCategories")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .take(200);

    const duplicate = existing.find(
      (c) => c._id !== args.categoryId && c.name.toLowerCase() === args.name.toLowerCase() && !c.archived
    );
    if (duplicate) {
      throw new Error("A category with this name already exists");
    }

    await ctx.db.patch(args.categoryId, {
      name: args.name.trim(),
    });

    return args.categoryId;
  },
});

/**
 * Creates a recorded expense.
 */
export const createExpense = mutation({
  args: {
    organisationId: v.id("organisations"),
    categoryId: v.id("expenseCategories"),
    amount: v.number(),
    description: v.string(),
    date: v.number(),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }
    await checkMembership(ctx, userId, args.organisationId);

    const category = await ctx.db.get(args.categoryId);
    if (!category || category.organisationId !== args.organisationId) {
      throw new Error("Category not found in this organisation");
    }

    const expenseId = await ctx.db.insert("expenses", {
      organisationId: args.organisationId,
      categoryId: args.categoryId,
      amount: args.amount,
      description: args.description.trim(),
      date: args.date,
      cashierId: userId,
      localCreatedAt: args.localCreatedAt || Date.now(),
    });

    return expenseId;
  },
});

/**
 * Removes (voids) an expense ledger entry.
 */
export const removeExpense = mutation({
  args: {
    organisationId: v.id("organisations"),
    expenseId: v.id("expenses"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }
    await checkMembership(ctx, userId, args.organisationId);

    const expense = await ctx.db.get(args.expenseId);
    if (!expense || expense.organisationId !== args.organisationId) {
      throw new Error("Expense not found in this organisation");
    }

    await ctx.db.delete(args.expenseId);

    return args.expenseId;
  },
});
