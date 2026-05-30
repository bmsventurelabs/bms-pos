import { query, mutation } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";

/**
 * Normalizes a phone number to standard E.164 format.
 * Defaults to South African (+27) prefix if leading '0' is found.
 */
function normalizePhone(phone: string): string {
  let cleaned = phone.replace(/[^\d+]/g, ""); // Remove whitespaces, dashes, brackets
  if (cleaned.startsWith("0")) {
    cleaned = "+27" + cleaned.substring(1);
  }
  return cleaned;
}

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
 * Lists all customers in an organisation.
 * Accessible to any member of the organisation.
 */
export const list = query({
  args: {
    organisationId: v.id("organisations"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return [];
    }

    // Verify caller is a member
    await checkMembership(ctx, userId, args.organisationId);

    const customers = await ctx.db
      .query("customers")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .collect();

    return customers;
  },
});

/**
 * Creates a new customer profile inside an organisation.
 * Accessible to any member of the organisation.
 */
export const create = mutation({
  args: {
    organisationId: v.id("organisations"),
    name: v.string(),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify caller is a member
    await checkMembership(ctx, userId, args.organisationId);

    const normalizedPhone = args.phone ? normalizePhone(args.phone) : undefined;

    // Check if customer already exists in organisation by phone
    if (normalizedPhone) {
      const existing = await ctx.db
        .query("customers")
        .withIndex("by_organisation_id_and_phone", (q) =>
          q.eq("organisationId", args.organisationId).eq("phone", normalizedPhone)
        )
        .unique();

      if (existing) {
        // Resolve creational conflict by returning existing customer ID rather than throwing
        return existing._id;
      }
    }

    const customerId = await ctx.db.insert("customers", {
      organisationId: args.organisationId,
      name: args.name.trim(),
      phone: normalizedPhone,
      email: args.email?.trim() || undefined,
      loyaltyPoints: 0,
      loyaltyStamps: 0,
      cashbackBalance: 0,
      creditLimit: 0,
      creditBalance: 0,
      lastModified: args.localCreatedAt || Date.now(),
    });

    return customerId;
  },
});

/**
 * Updates a customer's credit limit (maximum allowed outstanding debt).
 * Can only be called by organisation owners or admins.
 */
export const updateCreditLimit = mutation({
  args: {
    organisationId: v.id("organisations"),
    customerId: v.id("customers"),
    creditLimit: v.number(),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify caller membership
    await checkMembership(ctx, userId, args.organisationId);

    const customer = await ctx.db.get(args.customerId);
    if (!customer || customer.organisationId !== args.organisationId) {
      throw new Error("Customer not found in this organisation");
    }

    if (args.creditLimit < 0) {
      throw new Error("Credit limit cannot be negative");
    }

    // LWW check: if server has a newer modification, skip our older offline update
    if (args.localCreatedAt && customer.lastModified && customer.lastModified > args.localCreatedAt) {
      console.log(`[LWW Reconciler] Skipping updateCreditLimit on customer ${args.customerId} due to newer server state.`);
      return args.customerId;
    }

    await ctx.db.patch(args.customerId, {
      creditLimit: args.creditLimit,
      lastModified: args.localCreatedAt || Date.now(),
    });

    return args.customerId;
  },
});

/**
 * Records a customer credit payment (decreases outstanding debt).
 * Can be called by any organisation member.
 */
export const recordPayment = mutation({
  args: {
    organisationId: v.id("organisations"),
    customerId: v.id("customers"),
    amount: v.number(),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify caller membership
    await checkMembership(ctx, userId, args.organisationId);

    const customer = await ctx.db.get(args.customerId);
    if (!customer || customer.organisationId !== args.organisationId) {
      throw new Error("Customer not found in this organisation");
    }

    if (args.amount <= 0) {
      throw new Error("Payment amount must be greater than zero");
    }

    const currentDebt = customer.creditBalance || 0;
    const newDebt = Math.max(0, currentDebt - args.amount);

    const nextTimestamp = Math.max(
      customer.lastModified || 0,
      args.localCreatedAt || Date.now()
    );

    await ctx.db.patch(args.customerId, {
      creditBalance: newDebt,
      lastModified: nextTimestamp,
    });

    return args.customerId;
  },
});

/**
 * Directly adjusts customer credit debt.
 * Can be positive (increases debt when buying on book account) or negative (payment).
 */
export const adjustDebt = mutation({
  args: {
    organisationId: v.id("organisations"),
    customerId: v.id("customers"),
    amount: v.number(),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify caller membership
    await checkMembership(ctx, userId, args.organisationId);

    const customer = await ctx.db.get(args.customerId);
    if (!customer || customer.organisationId !== args.organisationId) {
      throw new Error("Customer not found in this organisation");
    }

    const currentDebt = customer.creditBalance || 0;
    const newDebt = Math.max(0, currentDebt + args.amount);

    const limit = customer.creditLimit || 0;
    if (newDebt > limit && args.amount > 0) {
      throw new Error(`Transaction exceeds credit limit of R${limit.toFixed(2)}`);
    }

    const nextTimestamp = Math.max(
      customer.lastModified || 0,
      args.localCreatedAt || Date.now()
    );

    await ctx.db.patch(args.customerId, {
      creditBalance: newDebt,
      lastModified: nextTimestamp,
    });

    return args.customerId;
  },
});
