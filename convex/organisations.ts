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
 * Helper to check if a user is a member of an organisation and has specific permissions.
 */
async function checkMembership(ctx: any, userId: any, organisationId: any, allowedRoles?: string[]) {
  const member = await ctx.db
    .query("members")
    .withIndex("by_organisation_id_and_user_id", (q: any) =>
      q.eq("organisationId", organisationId).eq("userId", userId)
    )
    .unique();

  if (!member) {
    throw new Error("You are not a member of this organisation");
  }

  if (allowedRoles && !allowedRoles.includes(member.role)) {
    throw new Error("Unauthorized: Insufficient permissions within organisation");
  }

  return member;
}

/**
 * Generates a storage upload URL for logo file uploads.
 */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Creates a new organisation and sets the creator as its owner member.
 */
export const create = mutation({
  args: {
    name: v.string(),
    logoUrl: v.optional(v.string()), // Expects Convex storage ID
    businessType: v.optional(v.union(v.literal("car wash"), v.literal("salon"), v.literal("retail"), v.literal("restaurant"))),
    currency: v.optional(v.string()),
    loyaltyType: v.optional(v.union(v.literal("points"), v.literal("stamps"), v.literal("cashback"))),
    loyaltyRewards: v.optional(
      v.array(
        v.object({
          name: v.string(),
          requirement: v.number(),
          rewardValue: v.optional(v.number()),
        })
      )
    ),
    firstProduct: v.optional(
      v.object({
        name: v.string(),
        description: v.optional(v.string()),
        imageUrl: v.optional(v.string()),
        price: v.number(),
        cost: v.optional(v.number()),
        qtyAvailable: v.optional(v.number()),
        type: v.optional(v.union(v.literal("product"), v.literal("service"))),
      })
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Create organisation
    const organisationId = await ctx.db.insert("organisations", {
      name: args.name.trim(),
      logoUrl: args.logoUrl,
      createdBy: userId,
      businessType: args.businessType,
      currency: args.currency,
      loyaltyType: args.loyaltyType,
      loyaltyRewards: args.loyaltyRewards,
    });

    // Add creator as owner member
    await ctx.db.insert("members", {
      organisationId,
      userId,
      role: "owner",
    });

    // Create first product if provided
    if (args.firstProduct) {
      await ctx.db.insert("products", {
        organisationId,
        name: args.firstProduct.name.trim(),
        description: args.firstProduct.description,
        imageUrl: args.firstProduct.imageUrl,
        price: args.firstProduct.price,
        cost: args.firstProduct.cost,
        qtyAvailable: args.firstProduct.qtyAvailable,
        type: args.firstProduct.type,
      });
    }

    return organisationId;
  },
});

/**
 * Returns all memberships for the currently authenticated user.
 */
export const myMemberships = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return [];
    }

    const memberships = await ctx.db
      .query("members")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .take(200);

    const results = [];
    for (const membership of memberships) {
      const org = await ctx.db.get(membership.organisationId);
      if (org) {
        let logoUrl = undefined;
        if (org.logoUrl) {
          try {
            logoUrl = (await ctx.storage.getUrl(org.logoUrl)) || undefined;
          } catch (e) {
            logoUrl = org.logoUrl; // Fallback to raw string if it's not a storage ID
          }
        }

        results.push({
          organisationId: membership.organisationId,
          name: org.name,
          logoUrl,
          role: membership.role,
          businessType: org.businessType,
          orderChannels: org.orderChannels,
          numTables: org.numTables,
        });
      }
    }

    return results;
  },
});

/**
 * Scans for pending invitations matching the current user's phone number,
 * joins the organisations as an active member, and marks the invitation as accepted.
 */
export const checkAndAcceptInvitations = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    const user = await ctx.db.get(userId);
    if (!user || !user.phone) {
      return { count: 0 };
    }

    const normalizedUserPhone = normalizePhone(user.phone);

    // Query pending invitations matching the phone number
    const pendingInvitations = await ctx.db
      .query("invitations")
      .withIndex("by_phone", (q) => q.eq("phone", normalizedUserPhone))
      .take(200);

    let acceptedCount = 0;

    for (const invite of pendingInvitations) {
      if (invite.status !== "pending") continue;

      // Check if user is already a member to prevent duplicates
      const existingMember = await ctx.db
        .query("members")
        .withIndex("by_organisation_id_and_user_id", (q) =>
          q.eq("organisationId", invite.organisationId).eq("userId", userId)
        )
        .unique();

      if (!existingMember) {
        // Create membership
        await ctx.db.insert("members", {
          organisationId: invite.organisationId,
          userId,
          role: invite.role,
        });
      }

      // Mark invitation as accepted
      await ctx.db.patch(invite._id, {
        status: "accepted",
      });

      acceptedCount++;
    }

    return { count: acceptedCount };
  },
});

/**
 * Invites a user to an organisation via their phone number.
 * Can only be called by organisation owners or admins.
 */
export const inviteUser = mutation({
  args: {
    organisationId: v.id("organisations"),
    phone: v.string(),
    role: v.string(), // "admin" | "cashier" | "member"
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify caller is owner or admin of the organisation
    await checkMembership(ctx, userId, args.organisationId, ["owner", "admin"]);

    const normalizedTargetPhone = normalizePhone(args.phone);

    // Check if an invitation is already pending
    const existingInvitation = await ctx.db
      .query("invitations")
      .withIndex("by_organisation_id_and_phone", (q) =>
        q.eq("organisationId", args.organisationId).eq("phone", normalizedTargetPhone)
      )
      .unique();

    if (existingInvitation && existingInvitation.status === "pending") {
      // Overwrite/update existing pending invitation
      await ctx.db.patch(existingInvitation._id, {
        role: args.role,
        invitedBy: userId,
      });
      return existingInvitation._id;
    }

    // Insert new invitation record
    const invitationId = await ctx.db.insert("invitations", {
      organisationId: args.organisationId,
      phone: normalizedTargetPhone,
      role: args.role,
      invitedBy: userId,
      status: "pending",
    });

    return invitationId;
  },
});

/**
 * Lists all active members of an organisation.
 * Accessible to any member of the organisation.
 */
export const listMembers = query({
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

    const members = await ctx.db
      .query("members")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .take(200);

    const results = [];
    for (const member of members) {
      const user = await ctx.db.get(member.userId);
      if (user) {
        results.push({
          memberId: member._id,
          userId: member.userId,
          role: member.role,
          firstName: user.firstName || "",
          lastName: user.lastName || "",
          name: user.name || "POS User",
          phone: user.phone || "",
          commissionEnabled: member.commissionEnabled || false,
          commissionRate: member.commissionRate || 0,
        });
      }
    }

    return results;
  },
});

/**
 * Lists all pending invitations for an organisation.
 * Accessible to organisation owners or admins.
 */
export const listInvitations = query({
  args: {
    organisationId: v.id("organisations"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return [];
    }

    // Verify caller is owner or admin
    await checkMembership(ctx, userId, args.organisationId, ["owner", "admin"]);

    const invitations = await ctx.db
      .query("invitations")
      .withIndex("by_organisation_id_and_phone", (q) =>
        q.eq("organisationId", args.organisationId)
      )
      .take(200);

    return invitations.filter((invite) => invite.status === "pending");
  },
});

/**
 * Fetches details of a single organisation by ID.
 * Verifies that the caller is a member of the organisation.
 */
export const get = query({
  args: {
    organisationId: v.id("organisations"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return null;
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const org = await ctx.db.get(args.organisationId);
    if (!org) return null;

    let logoSignedUrl = undefined;
    if (org.logoUrl) {
      try {
        logoSignedUrl = (await ctx.storage.getUrl(org.logoUrl)) || undefined;
      } catch (e) {
        logoSignedUrl = org.logoUrl;
      }
    }

    return {
      ...org,
      logoSignedUrl,
    };
  },
});

/**
 * Updates organisation details such as name, logo, address, and commissions.
 * Can only be called by organisation owners or admins.
 */
export const update = mutation({
  args: {
    organisationId: v.id("organisations"),
    name: v.optional(v.string()),
    logoUrl: v.optional(v.string()),
    address: v.optional(v.string()),
    commissionEnabled: v.optional(v.boolean()),
    globalCommissionRate: v.optional(v.number()),
    loyaltyType: v.optional(v.union(v.literal("points"), v.literal("stamps"), v.literal("cashback"))),
    loyaltyPointsRatio: v.optional(v.number()),
    loyaltyStampsGoal: v.optional(v.number()),
    loyaltyCashbackRate: v.optional(v.number()),
    numTables: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify caller is owner or admin of the organisation
    await checkMembership(ctx, userId, args.organisationId, ["owner", "admin"]);

    const patch: any = {};
    if (args.name !== undefined) patch.name = args.name.trim();
    if (args.logoUrl !== undefined) patch.logoUrl = args.logoUrl;
    if (args.address !== undefined) patch.address = args.address.trim();
    if (args.commissionEnabled !== undefined) patch.commissionEnabled = args.commissionEnabled;
    if (args.globalCommissionRate !== undefined) patch.globalCommissionRate = args.globalCommissionRate;
    if (args.loyaltyType !== undefined) patch.loyaltyType = args.loyaltyType;
    if (args.loyaltyPointsRatio !== undefined) patch.loyaltyPointsRatio = args.loyaltyPointsRatio;
    if (args.loyaltyStampsGoal !== undefined) patch.loyaltyStampsGoal = args.loyaltyStampsGoal;
    if (args.loyaltyCashbackRate !== undefined) patch.loyaltyCashbackRate = args.loyaltyCashbackRate;
    if (args.numTables !== undefined) patch.numTables = args.numTables;

    await ctx.db.patch(args.organisationId, patch);
    return args.organisationId;
  },
});

/**
 * Adds a new staff member to an organisation.
 * If the user (by phone) doesn't exist, it creates a new user.
 * If they do exist, it adds them as a member of the organisation.
 * Can only be called by organisation owners or admins.
 */
export const createMemberAndUser = mutation({
  args: {
    organisationId: v.id("organisations"),
    firstName: v.string(),
    lastName: v.string(),
    phone: v.string(),
    role: v.string(), // "admin" | "cashier" | "member"
    commissionEnabled: v.optional(v.boolean()),
    commissionRate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify caller is owner or admin
    await checkMembership(ctx, userId, args.organisationId, ["owner", "admin"]);

    const normalizedPhone = normalizePhone(args.phone);

    // 1. Check if user already exists
    let targetUserId;
    const existingUser = await ctx.db
      .query("users")
      .withIndex("phone", (q) => q.eq("phone", normalizedPhone))
      .unique();

    if (existingUser) {
      targetUserId = existingUser._id;
      // Update name if currently empty
      if (!existingUser.firstName) {
        await ctx.db.patch(existingUser._id, {
          firstName: args.firstName.trim(),
          lastName: args.lastName.trim(),
        });
      }
    } else {
      // Create new placeholder user
      targetUserId = await ctx.db.insert("users", {
        firstName: args.firstName.trim(),
        lastName: args.lastName.trim(),
        phone: normalizedPhone,
      });
    }

    // 2. Check if already a member
    const existingMember = await ctx.db
      .query("members")
      .withIndex("by_organisation_id_and_user_id", (q) =>
        q.eq("organisationId", args.organisationId).eq("userId", targetUserId)
      )
      .unique();

    if (existingMember) {
      throw new Error("User is already a member of this organisation");
    }

    // 3. Create member record
    const memberId = await ctx.db.insert("members", {
      organisationId: args.organisationId,
      userId: targetUserId,
      role: args.role,
      commissionEnabled: args.commissionEnabled,
      commissionRate: args.commissionRate,
    });

    return memberId;
  },
});

/**
 * Updates a staff member's role and commission parameters in an organisation.
 * Can only be called by organisation owners or admins.
 */
export const updateMember = mutation({
  args: {
    organisationId: v.id("organisations"),
    memberId: v.id("members"),
    role: v.optional(v.string()),
    commissionEnabled: v.optional(v.boolean()),
    commissionRate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify caller is owner or admin
    await checkMembership(ctx, userId, args.organisationId, ["owner", "admin"]);

    const member = await ctx.db.get(args.memberId);
    if (!member || member.organisationId !== args.organisationId) {
      throw new Error("Member not found in this organisation");
    }

    const patch: any = {};
    if (args.role !== undefined) patch.role = args.role;
    if (args.commissionEnabled !== undefined) patch.commissionEnabled = args.commissionEnabled;
    if (args.commissionRate !== undefined) patch.commissionRate = args.commissionRate;

    await ctx.db.patch(args.memberId, patch);
    return args.memberId;
  },
});

/**
 * Removes a staff member from an organisation.
 * Can only be called by organisation owners or admins.
 */
export const removeMember = mutation({
  args: {
    organisationId: v.id("organisations"),
    memberId: v.id("members"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify caller is owner or admin
    await checkMembership(ctx, userId, args.organisationId, ["owner", "admin"]);

    const member = await ctx.db.get(args.memberId);
    if (!member || member.organisationId !== args.organisationId) {
      throw new Error("Member not found in this organisation");
    }

    // Prevent removing the organisation owner
    if (member.role === "owner") {
      throw new Error("Cannot remove the organisation owner");
    }

    await ctx.db.delete(args.memberId);
    return args.memberId;
  },
});

/**
 * Updates an organisation's active order channels.
 * Accessible to organisation owners or admins.
 */
export const updateOrderChannels = mutation({
  args: {
    organisationId: v.id("organisations"),
    channels: v.array(
      v.union(
        v.string(),
        v.object({
          name: v.string(),
          color: v.string(),
          icon: v.string(),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify caller is owner or admin of the organisation
    await checkMembership(ctx, userId, args.organisationId, ["owner", "admin"]);

    await ctx.db.patch(args.organisationId, {
      orderChannels: args.channels,
    });

    return args.organisationId;
  },
});
