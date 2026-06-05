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
 * Lists all products and services in an organisation.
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

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const products = await ctx.db
      .query("products")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .take(200);

    const results = [];
    for (const p of products) {
      let imageSignedUrl = undefined;
      if (p.imageUrl) {
        if (p.imageUrl.startsWith("http")) {
          imageSignedUrl = p.imageUrl;
        } else {
          try {
            imageSignedUrl = (await ctx.storage.getUrl(p.imageUrl)) || undefined;
          } catch (e) {
            imageSignedUrl = p.imageUrl;
          }
        }
      }
      results.push({
        ...p,
        imageUrl: imageSignedUrl,
      });
    }
    return results;
  },
});

/**
 * Creates a new product or service inside an organisation.
 * Accessible to any member of the organisation.
 */
export const create = mutation({
  args: {
    organisationId: v.id("organisations"),
    name: v.string(),
    description: v.optional(v.string()),
    price: v.number(),
    cost: v.optional(v.number()),
    qtyAvailable: v.optional(v.number()),
    type: v.union(v.literal("product"), v.literal("service")),
    addons: v.optional(
      v.array(
        v.object({
          name: v.string(),
          price: v.number(),
          cost: v.optional(v.number()),
        })
      )
    ),
    localCreatedAt: v.optional(v.number()),
    archived: v.optional(v.boolean()),
    stockHistory: v.optional(
      v.array(
        v.object({
          type: v.union(v.literal("addition"), v.literal("subtraction"), v.literal("correction")),
          amount: v.number(),
          prevQty: v.number(),
          newQty: v.number(),
          timestamp: v.number(),
          reason: v.optional(v.string()),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    // Check if duplicate product exists by name inside the same organisation
    const existing = await ctx.db
      .query("products")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .take(200);

    const duplicate = existing.find(
      (p) => p.name.trim().toLowerCase() === args.name.trim().toLowerCase()
    );

    if (duplicate) {
      // Resolve creational conflict by returning existing product ID rather than throwing/duplicating
      return duplicate._id;
    }

    const productId = await ctx.db.insert("products", {
      organisationId: args.organisationId,
      name: args.name.trim(),
      description: args.description?.trim() || undefined,
      price: args.price,
      cost: args.cost !== undefined ? args.cost : undefined,
      qtyAvailable: args.type === "product" && args.qtyAvailable !== undefined ? args.qtyAvailable : undefined,
      type: args.type,
      addons: args.addons,
      lastModified: args.localCreatedAt || Date.now(),
      archived: args.archived || false,
      stockHistory: args.stockHistory || [],
    });

    return productId;
  },
});

/**
 * Updates an existing product or service inside an organisation.
 * Accessible to any member of the organisation.
 */
export const update = mutation({
  args: {
    organisationId: v.id("organisations"),
    productId: v.id("products"),
    name: v.string(),
    description: v.optional(v.string()),
    price: v.number(),
    cost: v.optional(v.number()),
    qtyAvailable: v.optional(v.number()),
    type: v.union(v.literal("product"), v.literal("service")),
    addons: v.optional(
      v.array(
        v.object({
          name: v.string(),
          price: v.number(),
          cost: v.optional(v.number()),
        })
      )
    ),
    localCreatedAt: v.optional(v.number()),
    archived: v.optional(v.boolean()),
    stockHistory: v.optional(
      v.array(
        v.object({
          type: v.union(v.literal("addition"), v.literal("subtraction"), v.literal("correction")),
          amount: v.number(),
          prevQty: v.number(),
          newQty: v.number(),
          timestamp: v.number(),
          reason: v.optional(v.string()),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const product = await ctx.db.get(args.productId);
    if (!product || product.organisationId !== args.organisationId) {
      throw new Error("Product not found in this organisation");
    }

    // LWW check: if server has a newer modification, skip our older offline update
    if (args.localCreatedAt && product.lastModified && product.lastModified > args.localCreatedAt) {
      console.log(`[LWW Reconciler] Skipping update on product ${args.productId} due to newer server state.`);
      return args.productId;
    }

    await ctx.db.patch(args.productId, {
      name: args.name.trim(),
      description: args.description?.trim() || undefined,
      price: args.price,
      cost: args.cost !== undefined ? args.cost : undefined,
      qtyAvailable: args.type === "product" && args.qtyAvailable !== undefined ? args.qtyAvailable : undefined,
      type: args.type,
      addons: args.addons,
      lastModified: args.localCreatedAt || Date.now(),
      archived: args.archived,
      stockHistory: args.stockHistory,
    });

    return args.productId;
  },
});

/**
 * Deletes a product or service inside an organisation.
 * Accessible to any member of the organisation.
 */
export const remove = mutation({
  args: {
    organisationId: v.id("organisations"),
    productId: v.id("products"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const product = await ctx.db.get(args.productId);
    if (!product || product.organisationId !== args.organisationId) {
      throw new Error("Product not found in this organisation");
    }

    // Archive the product instead of deleting it completely
    await ctx.db.patch(args.productId, { archived: true });
    return args.productId;
  },
});
