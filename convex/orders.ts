import { query, mutation, action } from "./_generated/server";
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
 * Lists all orders inside an organisation.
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

    // Verify caller membership
    await checkMembership(ctx, userId, args.organisationId);

    const orders = await ctx.db
      .query("orders")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .order("desc")
      .take(200);

    return orders;
  },
});

/**
 * Creates and persists a new sales transaction record.
 * Accessible to any cashier or member of the organisation.
 */
export const create = mutation({
  args: {
    organisationId: v.id("organisations"),
    customerId: v.optional(v.id("customers")),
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
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Fetch organization commission rules
    const org = await ctx.db.get(args.organisationId);
    const globalCommissionEnabled = org?.commissionEnabled || false;
    const globalRate = org?.globalCommissionRate || 0;

    // Calculate discount ratio for post-discount commission computation
    // This proportionally distributes loyalty discounts, cashback, etc. across items
    const discountRatio = args.subtotal > 0 ? (args.total / args.subtotal) : 1;

    const processedItems = [];
    for (const item of args.items) {
      let commissionEarned = 0;

      // Resolve true unit cost (summing base product cost + selected addons' costs)
      let itemCost = item.cost;
      if (item.productId) {
        const prod = await ctx.db.get(item.productId);
        if (prod) {
          let addonsCost = 0;
          if (item.selectedAddons && item.selectedAddons.length > 0 && prod.addons) {
            for (const addonName of item.selectedAddons) {
              const matchedAddon = prod.addons.find((a: any) => {
                if (typeof a === "string") return false;
                return a.name === addonName;
              });
              if (matchedAddon && typeof matchedAddon === "object" && matchedAddon.cost !== undefined) {
                addonsCost += matchedAddon.cost;
              }
            }
          }
          itemCost = (prod.cost !== undefined ? prod.cost : 0) + addonsCost;
        }
      }

      if (globalCommissionEnabled) {
        if (item.staffId) {
          // Check if employee commission override exists
          const member = await ctx.db
            .query("members")
            .withIndex("by_organisation_id_and_user_id", (q: any) =>
              q.eq("organisationId", args.organisationId).eq("userId", item.staffId)
            )
            .unique();

          const earnsCommission = member ? (member.commissionEnabled !== undefined ? member.commissionEnabled : true) : true;

          if (earnsCommission) {
            const rate = member?.commissionRate !== undefined ? member.commissionRate : globalRate;
            const netItemPrice = item.price * discountRatio;
            commissionEarned = netItemPrice * item.qty * (rate / 100);
          }
        } else {
          // No staff assigned, calculate under global default bucket
          const netItemPrice = item.price * discountRatio;
          commissionEarned = netItemPrice * item.qty * (globalRate / 100);
        }
      }

      processedItems.push({
        ...item,
        cost: itemCost,
        commissionEarned: commissionEarned > 0 ? parseFloat(commissionEarned.toFixed(2)) : undefined,
      });
    }

    // Process payments and loyalty updates if customer is linked
    if (args.customerId) {
      const customer = await ctx.db.get(args.customerId);
      if (!customer || customer.organisationId !== args.organisationId) {
        throw new Error("Customer not found in this organisation");
      }

      // 1. Process credit wallet payment (increase outstanding credit balance/debt)
      if (args.payments) {
        const creditWalletPayment = args.payments.find((p) => p.method === "credit_wallet");
        if (creditWalletPayment && creditWalletPayment.amount > 0) {
          const currentDebt = customer.creditBalance || 0;
          const newDebt = currentDebt + creditWalletPayment.amount;
          const limit = customer.creditLimit || 0;

          if (newDebt > limit) {
            throw new Error(`Transaction exceeds credit limit of R${limit.toFixed(2)}`);
          }

          await ctx.db.patch(args.customerId, {
            creditBalance: newDebt,
            lastModified: Date.now(),
          });

          // Insert credit audit transaction log
          const cashierUser = await ctx.db.get(userId);
          const cashierName = cashierUser ? (cashierUser.name || `${cashierUser.firstName || ""} ${cashierUser.lastName || ""}`.trim() || "Cashier") : "System";

          await ctx.db.insert("customerCreditTransactions", {
            organisationId: args.organisationId,
            customerId: args.customerId,
            type: "charge",
            amount: creditWalletPayment.amount,
            previousBalance: currentDebt,
            newBalance: newDebt,
            cashierId: userId,
            cashierName,
            timestamp: Date.now(),
          });
        }
      }

      // 2. Deduct loyalty points/cashback redeemed
      if (args.loyaltyPointsRedeemed && args.loyaltyPointsRedeemed > 0) {
        const currentPoints = customer.loyaltyPoints || 0;
        await ctx.db.patch(args.customerId, {
          loyaltyPoints: Math.max(0, currentPoints - args.loyaltyPointsRedeemed),
        });
      }

      if (args.cashbackRedeemed && args.cashbackRedeemed > 0) {
        const currentCashback = customer.cashbackBalance || 0;
        await ctx.db.patch(args.customerId, {
          cashbackBalance: Math.max(0, currentCashback - args.cashbackRedeemed),
        });
      }
    }

    // Insert order record
    const orderId = await ctx.db.insert("orders", {
      organisationId: args.organisationId,
      customerId: args.customerId,
      cashierId: userId,
      items: processedItems,
      subtotal: args.subtotal,
      discount: args.discount,
      total: args.total,
      paymentMethod: args.paymentMethod,
      amountPaid: args.amountPaid,
      changeGiven: args.changeGiven,
      status: args.status,
      localCreatedAt: args.localCreatedAt,
      payments: args.payments,
      loyaltyDiscount: args.loyaltyDiscount,
      loyaltyPointsRedeemed: args.loyaltyPointsRedeemed,
      cashbackRedeemed: args.cashbackRedeemed,
    });

    // Handle loyalty point mechanics (earning points/stamps on direct payments portion)
    if (args.customerId) {
      const customer = await ctx.db.get(args.customerId);
      const org = await ctx.db.get(args.organisationId);

      if (customer && org) {
        // Calculate eligible spending amount (cash/card/eft portion only)
        let eligibleSpend = args.total;
        if (args.payments) {
          const cashPayment = args.payments.find((p) => p.method === "cash");
          const cashAmount = cashPayment ? Math.max(0, cashPayment.amount - args.changeGiven) : 0;
          const otherAmount = args.payments
            .filter((p) => p.method === "card" || p.method === "eft")
            .reduce((sum, p) => sum + p.amount, 0);
          eligibleSpend = cashAmount + otherAmount;
        } else if (args.paymentMethod === "loyalty") {
          eligibleSpend = 0; // single loyalty payment does not earn loyalty points
        }

        if (eligibleSpend > 0) {
          if (org.loyaltyType === "points") {
            const ratio = org.loyaltyPointsRatio || 1;
            const earnedPoints = Math.floor(eligibleSpend * ratio);

            if (earnedPoints > 0) {
              const currentPoints = customer.loyaltyPoints || 0;
              await ctx.db.patch(args.customerId, {
                loyaltyPoints: currentPoints + earnedPoints,
              });
            }
          } else if (org.loyaltyType === "stamps") {
            const currentStamps = customer.loyaltyStamps || 0;
            await ctx.db.patch(args.customerId, {
              loyaltyStamps: currentStamps + 1,
            });
          } else if (org.loyaltyType === "cashback") {
            const rate = org.loyaltyCashbackRate || 0;
            const earnedCashback = eligibleSpend * (rate / 100);
            if (earnedCashback > 0) {
              const currentCashback = customer.cashbackBalance || 0;
              await ctx.db.patch(args.customerId, {
                cashbackBalance: currentCashback + earnedCashback,
              });
            }
          }
        }
      }
    }

    return orderId;
  },
});

/**
 * Simulated action to send a transaction receipt email.
 */
export const sendEmailReceipt = mutation({
  args: {
    organisationId: v.id("organisations"),
    orderId: v.id("orders"),
    recipientEmail: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const order = await ctx.db.get(args.orderId);
    if (!order || order.organisationId !== args.organisationId) {
      throw new Error("Order not found");
    }

    // Simulated receipt dispatch logs
    console.log(`[Email Dispatch] Receipt for Order ${args.orderId} successfully dispatched to ${args.recipientEmail}`);

    return {
      success: true,
      message: `Receipt dispatched to ${args.recipientEmail}`,
    };
  },
});

/**
 * Creates and persists a real online or external order from channels like WhatsApp, eCommerce, or marketplaces.
 */
export const createOnlineOrder = mutation({
  args: {
    organisationId: v.id("organisations"),
    customerId: v.optional(v.id("customers")),
    items: v.array(
      v.object({
        productId: v.optional(v.id("products")),
        name: v.string(),
        qty: v.number(),
        price: v.number(),
        cost: v.optional(v.number()),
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
    orderSource: v.string(),
    orderType: v.optional(v.union(v.literal("online"), v.literal("takeaway"), v.literal("dinein"))),
    fulfillmentStatus: v.union(
      v.literal("pending"),
      v.literal("preparing"),
      v.literal("ready"),
      v.literal("shipped"),
      v.literal("completed"),
      v.literal("cancelled")
    ),
    deliveryAddress: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    // Resolve true unit cost for online orders (summing base product cost + selected addons' costs)
    const processedItems = [];
    for (const item of args.items) {
      let itemCost = item.cost;
      if (item.productId) {
        const prod = await ctx.db.get(item.productId);
        if (prod) {
          let addonsCost = 0;
          if (item.selectedAddons && item.selectedAddons.length > 0 && prod.addons) {
            for (const addonName of item.selectedAddons) {
              const matchedAddon = prod.addons.find((a: any) => {
                if (typeof a === "string") return false;
                return a.name === addonName;
              });
              if (matchedAddon && typeof matchedAddon === "object" && matchedAddon.cost !== undefined) {
                addonsCost += matchedAddon.cost;
              }
            }
          }
          itemCost = (prod.cost !== undefined ? prod.cost : 0) + addonsCost;
        }
      }
      processedItems.push({
        ...item,
        cost: itemCost,
      });
    }

    // Insert order record
    const orderId = await ctx.db.insert("orders", {
      organisationId: args.organisationId,
      customerId: args.customerId,
      cashierId: userId,
      items: processedItems,
      subtotal: args.subtotal,
      discount: args.discount,
      total: args.total,
      paymentMethod: args.paymentMethod,
      amountPaid: args.amountPaid,
      changeGiven: args.changeGiven,
      status: args.status,
      localCreatedAt: Date.now(),
      orderSource: args.orderSource,
      orderType: args.orderType,
      fulfillmentStatus: args.fulfillmentStatus,
      deliveryAddress: args.deliveryAddress,
      notes: args.notes,
    });

    // If marked as completed and paid, handle loyalty point mechanics
    if (args.fulfillmentStatus === "completed" && args.status === "paid" && args.customerId && args.paymentMethod !== "loyalty") {
      const customer = await ctx.db.get(args.customerId);
      const org = await ctx.db.get(args.organisationId);
      
      if (customer && org && org.loyaltyType === "points") {
        const ratio = org.loyaltyPointsRatio || 1;
        const earnedPoints = Math.floor(args.total * ratio);
        
        if (earnedPoints > 0) {
          const currentPoints = customer.loyaltyPoints || 0;
          await ctx.db.patch(args.customerId, {
            loyaltyPoints: currentPoints + earnedPoints,
          });
        }
      } else if (customer && org && org.loyaltyType === "stamps") {
        const currentStamps = customer.loyaltyStamps || 0;
        await ctx.db.patch(args.customerId, {
          loyaltyStamps: currentStamps + 1,
        });
      }
    }

    return orderId;
  },
});

/**
 * Transitions an order's fulfillment status and completes financial transactions if necessary.
 */
export const updateFulfillmentStatus = mutation({
  args: {
    organisationId: v.id("organisations"),
    orderId: v.id("orders"),
    fulfillmentStatus: v.union(
      v.literal("pending"),
      v.literal("preparing"),
      v.literal("ready"),
      v.literal("shipped"),
      v.literal("completed"),
      v.literal("cancelled")
    ),
    markAsPaid: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const order = await ctx.db.get(args.orderId);
    if (!order || order.organisationId !== args.organisationId) {
      throw new Error("Order not found");
    }

    const updates: any = {
      fulfillmentStatus: args.fulfillmentStatus,
    };

    // If marked as completed, mark financial status as paid
    if (args.fulfillmentStatus === "completed" && (args.markAsPaid ?? true)) {
      updates.status = "paid";
      updates.amountPaid = order.total;
      updates.changeGiven = 0;

      // Handle loyalty mechanics on delayed completion (if not already prepaid/paid)
      if (order.customerId && order.status !== "paid" && order.paymentMethod !== "loyalty") {
        const customer = await ctx.db.get(order.customerId);
        const org = await ctx.db.get(args.organisationId);

        if (customer && org && org.loyaltyType === "points") {
          const ratio = org.loyaltyPointsRatio || 1;
          const earnedPoints = Math.floor(order.total * ratio);
          if (earnedPoints > 0) {
            const currentPoints = customer.loyaltyPoints || 0;
            await ctx.db.patch(order.customerId, {
              loyaltyPoints: currentPoints + earnedPoints,
            });
          }
        } else if (customer && org && org.loyaltyType === "stamps") {
          const currentStamps = customer.loyaltyStamps || 0;
          await ctx.db.patch(order.customerId, {
            loyaltyStamps: currentStamps + 1,
          });
        } else if (customer && org && org.loyaltyType === "cashback") {
          const rate = org.loyaltyCashbackRate || 0;
          const earnedCashback = order.total * (rate / 100);
          if (earnedCashback > 0) {
            const currentCashback = customer.cashbackBalance || 0;
            await ctx.db.patch(order.customerId, {
              cashbackBalance: currentCashback + earnedCashback,
            });
          }
        }
      }
    } else if (args.fulfillmentStatus === "cancelled") {
      updates.status = "open"; // Keep it open or voided, but since we only have paid/refunded/open, open represents cancelled unpaid
    }

    await ctx.db.patch(args.orderId, updates);

    return { success: true };
  },
});

/**
 * Pays for an existing unpaid (open) order.
 */
export const pay = mutation({
  args: {
    organisationId: v.id("organisations"),
    orderId: v.id("orders"),
    paymentMethod: v.union(v.literal("cash"), v.literal("card"), v.literal("eft"), v.literal("loyalty")),
    amountPaid: v.number(),
    changeGiven: v.number(),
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
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      throw new Error("Unauthenticated");
    }

    // Verify membership
    await checkMembership(ctx, userId, args.organisationId);

    const order = await ctx.db.get(args.orderId);
    if (!order || order.organisationId !== args.organisationId) {
      throw new Error("Order not found");
    }

    if (order.status === "paid") {
      throw new Error("Order is already paid");
    }

    // Update CRM / Customer fields if customerId is present on the order
    if (order.customerId) {
      const customer = await ctx.db.get(order.customerId);
      if (!customer || customer.organisationId !== args.organisationId) {
        throw new Error("Customer not found in this organisation");
      }

      // 1. Process credit wallet payment (increase outstanding credit balance/debt)
      if (args.payments) {
        const creditWalletPayment = args.payments.find((p) => p.method === "credit_wallet");
        if (creditWalletPayment && creditWalletPayment.amount > 0) {
          const currentDebt = customer.creditBalance || 0;
          const newDebt = currentDebt + creditWalletPayment.amount;
          const limit = customer.creditLimit || 0;

          if (newDebt > limit) {
            throw new Error(`Transaction exceeds credit limit of R${limit.toFixed(2)}`);
          }

          await ctx.db.patch(order.customerId, {
            creditBalance: newDebt,
            lastModified: Date.now(),
          });

          // Insert credit audit transaction log
          const cashierUser = await ctx.db.get(userId);
          const cashierName = cashierUser ? (cashierUser.name || `${cashierUser.firstName || ""} ${cashierUser.lastName || ""}`.trim() || "Cashier") : "System";

          await ctx.db.insert("customerCreditTransactions", {
            organisationId: args.organisationId,
            customerId: order.customerId,
            type: "charge",
            amount: creditWalletPayment.amount,
            previousBalance: currentDebt,
            newBalance: newDebt,
            cashierId: userId,
            cashierName,
            timestamp: Date.now(),
          });
        }
      }

      // 2. Deduct loyalty points/cashback redeemed
      if (args.loyaltyPointsRedeemed && args.loyaltyPointsRedeemed > 0) {
        const currentPoints = customer.loyaltyPoints || 0;
        await ctx.db.patch(order.customerId, {
          loyaltyPoints: Math.max(0, currentPoints - args.loyaltyPointsRedeemed),
        });
      }

      if (args.cashbackRedeemed && args.cashbackRedeemed > 0) {
        const currentCashback = customer.cashbackBalance || 0;
        await ctx.db.patch(order.customerId, {
          cashbackBalance: Math.max(0, currentCashback - args.cashbackRedeemed),
        });
      }
    }

    // Update order to paid
    await ctx.db.patch(args.orderId, {
      status: "paid",
      paymentMethod: args.paymentMethod,
      amountPaid: args.amountPaid,
      changeGiven: args.changeGiven,
      payments: args.payments,
      loyaltyDiscount: args.loyaltyDiscount,
      loyaltyPointsRedeemed: args.loyaltyPointsRedeemed,
      cashbackRedeemed: args.cashbackRedeemed,
    });

    // Handle loyalty point mechanics (earning points/stamps on direct payments portion)
    if (order.customerId) {
      const customer = await ctx.db.get(order.customerId);
      const org = await ctx.db.get(args.organisationId);

      if (customer && org) {
        // Calculate eligible spending amount (cash/card/eft portion only)
        let eligibleSpend = order.total;
        if (args.payments) {
          const cashPayment = args.payments.find((p) => p.method === "cash");
          const cashAmount = cashPayment ? Math.max(0, cashPayment.amount - args.changeGiven) : 0;
          const otherAmount = args.payments
            .filter((p) => p.method === "card" || p.method === "eft")
            .reduce((sum, p) => sum + p.amount, 0);
          eligibleSpend = cashAmount + otherAmount;
        } else if (args.paymentMethod === "loyalty") {
          eligibleSpend = 0; // single loyalty payment does not earn loyalty points
        }

        if (eligibleSpend > 0) {
          if (org.loyaltyType === "points") {
            const ratio = org.loyaltyPointsRatio || 1;
            const earnedPoints = Math.floor(eligibleSpend * ratio);

            if (earnedPoints > 0) {
              const currentPoints = customer.loyaltyPoints || 0;
              await ctx.db.patch(order.customerId, {
                loyaltyPoints: currentPoints + earnedPoints,
              });
            }
          } else if (org.loyaltyType === "stamps") {
            const currentStamps = customer.loyaltyStamps || 0;
            await ctx.db.patch(order.customerId, {
              loyaltyStamps: currentStamps + 1,
            });
          } else if (org.loyaltyType === "cashback") {
            const rate = org.loyaltyCashbackRate || 0;
            const earnedCashback = eligibleSpend * (rate / 100);
            if (earnedCashback > 0) {
              const currentCashback = customer.cashbackBalance || 0;
              await ctx.db.patch(order.customerId, {
                cashbackBalance: currentCashback + earnedCashback,
              });
            }
          }
        }
      }
    }

    return args.orderId;
  },
});
