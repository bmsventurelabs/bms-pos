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
      .collect();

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
      .collect();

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
      .collect();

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
      .collect();

    return invitations.filter((invite) => invite.status === "pending");
  },
});
