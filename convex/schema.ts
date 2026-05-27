import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

export default defineSchema({
  ...authTables,
  users: defineTable({
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    email: v.optional(v.string()),
    emailVerificationTime: v.optional(v.number()),
    phone: v.optional(v.string()),
    phoneVerificationTime: v.optional(v.number()),
    firstName: v.optional(v.string()),
    lastName: v.optional(v.string()),
  })
    .index("phone", ["phone"])
    .index("email", ["email"]),
  organisations: defineTable({
    name: v.string(),
    logoUrl: v.optional(v.string()),
    createdBy: v.id("users"),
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
  }),
  products: defineTable({
    organisationId: v.id("organisations"),
    name: v.string(),
    description: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    price: v.number(),
    cost: v.optional(v.number()),
    qtyAvailable: v.optional(v.number()),
  })
    .index("by_organisation_id", ["organisationId"]),
  members: defineTable({
    organisationId: v.id("organisations"),
    userId: v.id("users"),
    role: v.string(), // "owner" | "admin" | "cashier" | "member"
  })
    .index("by_user_id", ["userId"])
    .index("by_organisation_id", ["organisationId"])
    .index("by_organisation_id_and_user_id", ["organisationId", "userId"]),
  invitations: defineTable({
    organisationId: v.id("organisations"),
    phone: v.string(), // E.164 phone format, e.g., +27712345678
    role: v.string(), // "admin" | "cashier" | "member"
    invitedBy: v.id("users"),
    status: v.string(), // "pending" | "accepted" | "declined"
  })
    .index("by_phone", ["phone"])
    .index("by_organisation_id_and_phone", ["organisationId", "phone"]),
});

