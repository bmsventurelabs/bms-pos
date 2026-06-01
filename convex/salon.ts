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
 * Lists all salon bookings in an organisation.
 * Joins customers (for names), products (for service details), and users (for stylist names).
 */
export const listBookings = query({
  args: {
    organisationId: v.id("organisations"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return [];
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const bookings = await ctx.db
      .query("salonBookings")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .collect();

    const results = [];
    for (const booking of bookings) {
      const customer = await ctx.db.get(booking.customerId);
      const product = await ctx.db.get(booking.productId);
      const stylist = booking.stylistId ? await ctx.db.get(booking.stylistId) : null;

      results.push({
        ...booking,
        customerName: customer?.name || "Unknown Customer",
        customerPhone: customer?.phone || "",
        productName: product?.name || "Unknown Service",
        productPrice: product?.price || 0,
        stylistName: stylist ? (stylist.firstName ? `${stylist.firstName} ${stylist.lastName || ""}`.trim() : stylist.name || "Stylist") : "Unassigned",
      });
    }

    return results;
  },
});

/**
 * Creates a new salon booking appointment slot.
 */
export const createBooking = mutation({
  args: {
    organisationId: v.id("organisations"),
    customerId: v.id("customers"),
    productId: v.id("products"),
    stylistId: v.optional(v.id("users")),
    bookingTime: v.number(),
    durationMinutes: v.number(),
    notes: v.optional(v.string()),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const bookingId = await ctx.db.insert("salonBookings", {
      organisationId: args.organisationId,
      customerId: args.customerId,
      productId: args.productId,
      stylistId: args.stylistId,
      bookingTime: args.bookingTime,
      durationMinutes: args.durationMinutes,
      status: "pending",
      notes: args.notes?.trim() || undefined,
      lastModified: args.localCreatedAt || Date.now(),
    });

    return bookingId;
  },
});

/**
 * Updates an appointment booking status (e.g. pending -> completed or cancelled).
 */
export const updateBookingStatus = mutation({
  args: {
    organisationId: v.id("organisations"),
    bookingId: v.id("salonBookings"),
    status: v.string(), // "pending" | "completed" | "cancelled"
    orderId: v.optional(v.id("orders")),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const booking = await ctx.db.get(args.bookingId);
    if (!booking || booking.organisationId !== args.organisationId) {
      throw new Error("Booking not found inside this organisation");
    }

    // LWW check: if server has a newer modification, skip our older offline update
    if (args.localCreatedAt && booking.lastModified && booking.lastModified > args.localCreatedAt) {
      console.log(`[LWW Reconciler] Skipping updateBookingStatus on booking ${args.bookingId} due to newer server state.`);
      return args.bookingId;
    }

    const updates: any = {
      status: args.status,
      lastModified: args.localCreatedAt || Date.now(),
    };
    if (args.orderId) {
      updates.orderId = args.orderId;
    }

    await ctx.db.patch(args.bookingId, updates);

    return args.bookingId;
  },
});

/**
 * Re-assigns a booking stylist.
 */
export const assignStylist = mutation({
  args: {
    organisationId: v.id("organisations"),
    bookingId: v.id("salonBookings"),
    stylistId: v.optional(v.id("users")),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const booking = await ctx.db.get(args.bookingId);
    if (!booking || booking.organisationId !== args.organisationId) {
      throw new Error("Booking not found inside this organisation");
    }

    // LWW check: if server has a newer modification, skip our older offline update
    if (args.localCreatedAt && booking.lastModified && booking.lastModified > args.localCreatedAt) {
      console.log(`[LWW Reconciler] Skipping assignStylist on booking ${args.bookingId} due to newer server state.`);
      return args.bookingId;
    }

    await ctx.db.patch(args.bookingId, {
      stylistId: args.stylistId,
      lastModified: args.localCreatedAt || Date.now(),
    });

    return args.bookingId;
  },
});
