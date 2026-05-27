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
  }),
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

