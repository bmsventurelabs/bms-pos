import { query, mutation } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";

/**
 * Returns the currently authenticated user document.
 */
export const viewer = query({
  args: {},
  handler: async (ctx) => {
    const viewerId = await getAuthUserId(ctx);
    if (viewerId === null) {
      return null;
    }
    return await ctx.db.get(viewerId);
  },
});

/**
 * Updates the cashier's first name, last name, and display name.
 */
export const updateName = mutation({
  args: {
    firstName: v.string(),
    lastName: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Unauthenticated");
    }
    await ctx.db.patch(userId, {
      firstName: args.firstName,
      lastName: args.lastName,
      name: `${args.firstName} ${args.lastName}`.trim(),
    });
  },
});

/**
 * Updates the cashier's detailed profile.
 */
export const updateProfile = mutation({
  args: {
    firstName: v.string(),
    lastName: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Unauthenticated");
    }
    await ctx.db.patch(userId, {
      firstName: args.firstName.trim(),
      lastName: args.lastName.trim(),
      name: `${args.firstName} ${args.lastName}`.trim(),
      email: args.email?.trim(),
      phone: args.phone?.trim(),
    });
  },
});

/**
 * Updates the cashier's secure 4-digit POS PIN.
 */
export const updatePin = mutation({
  args: {
    pin: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      throw new Error("Unauthenticated");
    }
    if (args.pin.length !== 4 || !/^\d+$/.test(args.pin)) {
      throw new Error("PIN must be exactly 4 digits");
    }
    await ctx.db.patch(userId, {
      pin: args.pin,
    });
  },
});
