import { query, mutation } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { normalizeLicensePlate } from "./licensePlate";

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
 * List all queue items for the organisation.
 */
export const listQueue = query({
  args: {
    organisationId: v.id("organisations"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    await checkMembership(ctx, userId, args.organisationId);

    const queueItems = await ctx.db
      .query("carWashQueue")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .take(200);

    const results = [];
    for (const item of queueItems) {
      const washer = item.washerId ? await ctx.db.get(item.washerId) : null;
      const bay = item.bayId ? await ctx.db.get(item.bayId) : null;
      const customer = item.customerId ? await ctx.db.get(item.customerId) : null;

      // Handle items fallback for backward compatibility
      let resolvedItems = item.items;
      if (!resolvedItems) {
        const product = await ctx.db.get(item.productId);
        resolvedItems = [{
          productId: item.productId,
          name: product?.name || "Unknown Wash",
          qty: 1,
          price: product?.price || 0,
          cost: product?.cost,
          selectedAddons: [],
        }];
      }

      // Format productName: (Addon1, Addon2) Service1, Service2
      const formattedProductName = resolvedItems
        .map(it => {
          const addonStr = it.selectedAddons && it.selectedAddons.length > 0
            ? `(${it.selectedAddons.join(", ")}) `
            : "";
          return `${it.qty > 1 ? `${it.qty}x ` : ""}${addonStr}${it.name}`;
        })
        .join(", ");

      const totalProductPrice = resolvedItems.reduce((sum, it) => sum + (it.price * it.qty), 0);

      results.push({
        ...item,
        items: resolvedItems,
        productName: formattedProductName,
        productPrice: totalProductPrice,
        washerName: washer ? (washer.firstName ? `${washer.firstName} ${washer.lastName || ""}`.trim() : washer.name || "Washer") : "Unassigned",
        bayName: bay?.name || "Unassigned",
        customerName: customer?.name || undefined,
      });
    }

    return results;
  },
});

/**
 * List all bays for the organisation.
 */
export const listBays = query({
  args: {
    organisationId: v.id("organisations"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    await checkMembership(ctx, userId, args.organisationId);

    return await ctx.db
      .query("carWashBays")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .take(200);
  },
});

/**
 * Add a new vehicle to the car wash queue.
 */
export const addQueueItem = mutation({
  args: {
    organisationId: v.id("organisations"),
    vehiclePlate: v.string(),
    vehicleModel: v.string(),
    productId: v.id("products"),
    customerId: v.optional(v.id("customers")),
    localCreatedAt: v.optional(v.number()),
    items: v.optional(
      v.array(
        v.object({
          productId: v.id("products"),
          name: v.string(),
          qty: v.number(),
          price: v.number(),
          cost: v.optional(v.number()),
          selectedAddons: v.optional(v.array(v.string())),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");

    await checkMembership(ctx, userId, args.organisationId);

    const plateClean = normalizeLicensePlate(args.vehiclePlate);
    const modelClean = args.vehicleModel.trim();

    const id = await ctx.db.insert("carWashQueue", {
      organisationId: args.organisationId,
      vehiclePlate: plateClean,
      vehicleModel: modelClean,
      productId: args.productId,
      customerId: args.customerId,
      status: "queue",
      lastModified: args.localCreatedAt || Date.now(),
      items: args.items,
    });

    // Auto-link vehicle to customer profile if attached
    if (args.customerId) {
      const customer = await ctx.db.get(args.customerId);
      if (customer) {
        const currentVehicles = customer.vehicles || [];
        const exists = currentVehicles.some(v => normalizeLicensePlate(v.plate) === plateClean);
        if (!exists) {
          await ctx.db.patch(args.customerId, {
            vehicles: [...currentVehicles, { plate: plateClean, model: modelClean }],
          });
        }
      }
    }

    return id;
  },
});

/**
 * Assign a washer and bay to a queue item and move it to "progress".
 */
export const assignWasherAndBay = mutation({
  args: {
    organisationId: v.id("organisations"),
    queueItemId: v.id("carWashQueue"),
    washerId: v.id("users"),
    bayId: v.id("carWashBays"),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");

    await checkMembership(ctx, userId, args.organisationId);

    const item = await ctx.db.get(args.queueItemId);
    if (!item || item.organisationId !== args.organisationId) {
      throw new Error("Queue item not found");
    }

    // Verify bay
    const bay = await ctx.db.get(args.bayId);
    if (!bay || bay.organisationId !== args.organisationId) {
      throw new Error("Bay not found");
    }

    // LWW check: if a newer update exists, skip older offline action
    if (args.localCreatedAt && item.lastModified && item.lastModified > args.localCreatedAt) {
      console.log(`[LWW Reconciler] Skipping assignWasherAndBay on queueItem ${args.queueItemId} due to newer server state.`);
      return args.queueItemId;
    }

    // Update item status and assignments
    await ctx.db.patch(args.queueItemId, {
      washerId: args.washerId,
      bayId: args.bayId,
      status: "progress",
      lastModified: args.localCreatedAt || Date.now(),
    });

    // Mark bay as occupied
    await ctx.db.patch(args.bayId, {
      status: "occupied",
    });

    return args.queueItemId;
  },
});

/**
 * Update the status of a queue item.
 */
export const updateStatus = mutation({
  args: {
    organisationId: v.id("organisations"),
    queueItemId: v.id("carWashQueue"),
    status: v.union(v.literal("queue"), v.literal("progress"), v.literal("completed"), v.literal("collected")),
    orderId: v.optional(v.id("orders")),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");

    await checkMembership(ctx, userId, args.organisationId);

    const item = await ctx.db.get(args.queueItemId);
    if (!item || item.organisationId !== args.organisationId) {
      throw new Error("Queue item not found");
    }

    // LWW check: if a newer update exists, skip older offline action
    if (args.localCreatedAt && item.lastModified && item.lastModified > args.localCreatedAt) {
      console.log(`[LWW Reconciler] Skipping updateStatus on queueItem ${args.queueItemId} due to newer server state.`);
      return args.queueItemId;
    }

    const previousStatus = item.status;
    const previousBayId = item.bayId;

    const updates: any = {
      status: args.status,
      lastModified: args.localCreatedAt || Date.now(),
    };
    if (args.orderId) {
      updates.orderId = args.orderId;
    }

    await ctx.db.patch(args.queueItemId, updates);

    // If moving out of progress, free up the bay
    if (previousStatus === "progress" && args.status !== "progress" && previousBayId) {
      await ctx.db.patch(previousBayId, {
        status: "free",
      });
    }

    // If moving back to progress (re-assign or status change) and has bay, mark occupied
    if (args.status === "progress" && item.bayId) {
      await ctx.db.patch(item.bayId, {
        status: "occupied",
      });
    }

    return args.queueItemId;
  },
});

/**
 * Create a new wash bay.
 */
export const createBay = mutation({
  args: {
    organisationId: v.id("organisations"),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");

    await checkMembership(ctx, userId, args.organisationId);

    const id = await ctx.db.insert("carWashBays", {
      organisationId: args.organisationId,
      name: args.name.trim(),
      status: "free",
    });

    return id;
  },
});

/**
 * Seeds default bays if none exist.
 */
export const seedBays = mutation({
  args: {
    organisationId: v.id("organisations"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");

    await checkMembership(ctx, userId, args.organisationId);

    const existing = await ctx.db
      .query("carWashBays")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .take(200);

    if (existing.length === 0) {
      await ctx.db.insert("carWashBays", {
        organisationId: args.organisationId,
        name: "Bay 1",
        status: "free",
      });
      await ctx.db.insert("carWashBays", {
        organisationId: args.organisationId,
        name: "Bay 2",
        status: "free",
      });
      await ctx.db.insert("carWashBays", {
        organisationId: args.organisationId,
        name: "Bay 3",
        status: "free",
      });
    }

    return { success: true };
  },
});

/**
 * Look up returning vehicle history to auto-fill vehicle model and customerId.
 */
export const lookupVehicle = query({
  args: {
    organisationId: v.id("organisations"),
    vehiclePlate: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;

    await checkMembership(ctx, userId, args.organisationId);

    const plate = normalizeLicensePlate(args.vehiclePlate);
    if (!plate) return null;

    // Retrieve the most recent queue item for this vehicle plate
    const lastItem = await ctx.db
      .query("carWashQueue")
      .withIndex("by_organisation_id_and_vehicle_plate", (q) =>
        q.eq("organisationId", args.organisationId).eq("vehiclePlate", plate)
      )
      .order("desc")
      .first();

    if (!lastItem) return null;

    const customer = lastItem.customerId ? await ctx.db.get(lastItem.customerId) : null;

    return {
      vehicleModel: lastItem.vehicleModel,
      customerId: lastItem.customerId,
      customerName: customer?.name || undefined,
    };
  },
});
