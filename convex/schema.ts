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
    pin: v.optional(v.string()),
    pendingPhone: v.optional(v.string()),
    currentPhoneCode: v.optional(v.string()),
    newPhoneCode: v.optional(v.string()),
    phoneVerificationExpires: v.optional(v.number()),
    lastActiveOrganisationId: v.optional(v.string()),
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
    commissionEnabled: v.optional(v.boolean()),
    globalCommissionRate: v.optional(v.number()),
    address: v.optional(v.string()),
    loyaltyPointsRatio: v.optional(v.number()),
    loyaltyStampsGoal: v.optional(v.number()),
    loyaltyCashbackRate: v.optional(v.number()),
    orderChannels: v.optional(
      v.array(
        v.union(
          v.string(),
          v.object({
            name: v.string(),
            color: v.string(),
            icon: v.string(),
          })
        )
      )
    ),
    numTables: v.optional(v.number()),
  }),
  expenseCategories: defineTable({
    organisationId: v.id("organisations"),
    name: v.string(),
    description: v.optional(v.string()),
    archived: v.optional(v.boolean()),
  })
    .index("by_organisation_id", ["organisationId"])
    .index("by_organisation_id_and_archived", ["organisationId", "archived"]),
  expenses: defineTable({
    organisationId: v.id("organisations"),
    categoryId: v.id("expenseCategories"),
    amount: v.number(),
    description: v.string(),
    date: v.number(),
    cashierId: v.id("users"),
    localCreatedAt: v.number(),
  })
    .index("by_organisation_id", ["organisationId"])
    .index("by_category_id", ["categoryId"]),
  products: defineTable({
    organisationId: v.id("organisations"),
    name: v.string(),
    description: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    price: v.number(),
    cost: v.optional(v.number()),
    qtyAvailable: v.optional(v.number()),
    type: v.optional(v.union(v.literal("product"), v.literal("service"))),
    addons: v.optional(
      v.array(
        v.union(
          v.string(),
          v.object({
            name: v.string(),
            price: v.number(),
            cost: v.optional(v.number()),
          })
        )
      )
    ),
    lastModified: v.optional(v.number()),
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
  })
    .index("by_organisation_id", ["organisationId"]),
  members: defineTable({
    organisationId: v.id("organisations"),
    userId: v.id("users"),
    role: v.string(), // "owner" | "admin" | "cashier" | "member"
    commissionEnabled: v.optional(v.boolean()),
    commissionRate: v.optional(v.number()),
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
  customers: defineTable({
    organisationId: v.id("organisations"),
    name: v.string(),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    loyaltyPoints: v.optional(v.number()),
    loyaltyStamps: v.optional(v.number()),
    cashbackBalance: v.optional(v.number()),
    creditLimit: v.optional(v.number()),
    creditBalance: v.optional(v.number()),
    lastModified: v.optional(v.number()),
    imageUrl: v.optional(v.string()),
    vehicles: v.optional(
      v.array(
        v.object({
          plate: v.string(),
          model: v.string(),
        })
      )
    ),
    addresses: v.optional(v.array(v.string())),
  })
    .index("by_organisation_id", ["organisationId"])
    .index("by_phone", ["phone"])
    .index("by_organisation_id_and_phone", ["organisationId", "phone"]),
  customerCreditTransactions: defineTable({
    organisationId: v.id("organisations"),
    customerId: v.id("customers"),
    type: v.union(v.literal("charge"), v.literal("repayment"), v.literal("limit_change")),
    amount: v.number(),
    previousBalance: v.number(),
    newBalance: v.number(),
    cashierId: v.id("users"),
    cashierName: v.string(),
    timestamp: v.number(),
  })
    .index("by_customer_id", ["customerId"])
    .index("by_organisation_id", ["organisationId"]),
  orders: defineTable({
    organisationId: v.id("organisations"),
    customerId: v.optional(v.id("customers")),
    cashierId: v.id("users"),
    items: v.array(
      v.object({
        productId: v.optional(v.id("products")),
        name: v.string(),
        qty: v.number(),
        price: v.number(),
        cost: v.optional(v.number()),
        staffId: v.optional(v.id("users")),
        commissionEarned: v.optional(v.number()),
        selectedAddons: v.optional(v.array(v.string())),
      })
    ),
    subtotal: v.number(),
    discount: v.number(),
    total: v.number(),
    paymentMethod: v.union(v.literal("cash"), v.literal("card"), v.literal("eft"), v.literal("loyalty")),
    amountPaid: v.number(),
    changeGiven: v.number(),
    status: v.union(v.literal("paid"), v.literal("refunded"), v.literal("open")),
    localCreatedAt: v.number(),
    payments: v.optional(
      v.array(
        v.object({
          method: v.union(v.literal("cash"), v.literal("card"), v.literal("eft"), v.literal("credit_wallet")),
          amount: v.number(),
        })
      )
    ),
    loyaltyDiscount: v.optional(v.number()),
    loyaltyPointsRedeemed: v.optional(v.number()),
    cashbackRedeemed: v.optional(v.number()),
    orderSource: v.optional(v.string()),
    fulfillmentStatus: v.optional(
      v.union(v.literal("pending"), v.literal("preparing"), v.literal("ready"), v.literal("shipped"), v.literal("completed"), v.literal("cancelled"))
    ),
    deliveryAddress: v.optional(v.string()),
    notes: v.optional(v.string()),
    orderType: v.optional(v.union(v.literal("online"), v.literal("takeaway"), v.literal("dinein"))),
  })
    .index("by_organisation_id", ["organisationId"])
    .index("by_customer_id", ["customerId"])
    .index("by_cashier_id", ["cashierId"]),
  carWashQueue: defineTable({
    organisationId: v.id("organisations"),
    vehiclePlate: v.string(),
    vehicleModel: v.string(),
    productId: v.id("products"),
    bayId: v.optional(v.id("carWashBays")),
    washerId: v.optional(v.id("users")),
    status: v.union(v.literal("queue"), v.literal("progress"), v.literal("completed"), v.literal("collected")),
    orderId: v.optional(v.id("orders")),
    customerId: v.optional(v.id("customers")),
    lastModified: v.optional(v.number()),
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
  })
    .index("by_organisation_id", ["organisationId"])
    .index("by_status", ["status"])
    .index("by_organisation_id_and_status", ["organisationId", "status"])
    .index("by_organisation_id_and_vehicle_plate", ["organisationId", "vehiclePlate"]),
  carWashBays: defineTable({
    organisationId: v.id("organisations"),
    name: v.string(),
    status: v.string(),
  })
    .index("by_organisation_id", ["organisationId"]),
  salonBookings: defineTable({
    organisationId: v.id("organisations"),
    customerId: v.id("customers"),
    productId: v.id("products"),
    stylistId: v.optional(v.id("users")),
    bookingTime: v.number(),
    durationMinutes: v.number(),
    status: v.string(),
    notes: v.optional(v.string()),
    orderId: v.optional(v.id("orders")),
    lastModified: v.optional(v.number()),
  })
    .index("by_organisation_id", ["organisationId"])
    .index("by_organisation_id_and_stylist_id", ["organisationId", "stylistId"]),
  restaurantTables: defineTable({
    organisationId: v.id("organisations"),
    name: v.string(),
    status: v.union(v.literal("free"), v.literal("occupied"), v.literal("dirty"), v.literal("billing")),
    activeOrderId: v.optional(v.id("orders")),
    lastModified: v.optional(v.number()),
  })
    .index("by_organisation_id", ["organisationId"]),
});

