import { query, mutation } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";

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
 * List all restaurant tables for the organisation.
 * For occupied tables, resolves the active order's details (items, total, etc.).
 */
export const listTables = query({
  args: {
    organisationId: v.id("organisations"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return [];

    await checkMembership(ctx, userId, args.organisationId);

    const tables = await ctx.db
      .query("restaurantTables")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .take(200);

    const results = [];
    for (const table of tables) {
      let activeOrder = null;
      if (table.activeOrderId) {
        const order = await ctx.db.get(table.activeOrderId);
        if (order) {
          let customerName = undefined;
          if (order.customerId) {
            const customer = await ctx.db.get(order.customerId);
            customerName = customer?.name;
          }
          activeOrder = {
            ...order,
            customerName,
          };
        }
      }

      results.push({
        ...table,
        activeOrder,
      });
    }

    // Sort tables by name naturally (e.g. Table 1, Table 2)
    return results.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  },
});

/**
 * Seeds default restaurant tables if none exist.
 */
export const seedTables = mutation({
  args: {
    organisationId: v.id("organisations"),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");

    await checkMembership(ctx, userId, args.organisationId);

    const existing = await ctx.db
      .query("restaurantTables")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", args.organisationId))
      .take(200);

    if (existing.length < 10) {
      const existingNames = new Set(existing.map(t => t.name));
      for (let i = 1; i <= 10; i++) {
        const name = `Table ${i}`;
        if (!existingNames.has(name)) {
          await ctx.db.insert("restaurantTables", {
            organisationId: args.organisationId,
            name,
            status: "free",
          });
        }
      }
    }

    return { success: true };
  },
});

/**
 * Start a new dining tab for a specific table.
 * Creates an order record with status "open" and marks the table as "occupied".
 */
export const startTab = mutation({
  args: {
    organisationId: v.id("organisations"),
    tableId: v.id("restaurantTables"),
    customerId: v.optional(v.id("customers")),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");

    await checkMembership(ctx, userId, args.organisationId);

    const table = await ctx.db.get(args.tableId);
    if (!table || table.organisationId !== args.organisationId) {
      throw new Error("Table not found");
    }

    if (table.activeOrderId) {
      // Check if order still exists and is open
      const existingOrder = await ctx.db.get(table.activeOrderId);
      if (existingOrder && existingOrder.status === "open") {
        return table.activeOrderId;
      }
    }

    // Create a new open order
    const orderId = await ctx.db.insert("orders", {
      organisationId: args.organisationId,
      customerId: args.customerId,
      cashierId: userId,
      items: [],
      subtotal: 0,
      discount: 0,
      total: 0,
      paymentMethod: "cash", // default
      amountPaid: 0,
      changeGiven: 0,
      status: "open",
      localCreatedAt: Date.now(),
    });

    // Mark table occupied and set active order
    await ctx.db.patch(args.tableId, {
      status: "occupied",
      activeOrderId: orderId,
    });

    return orderId;
  },
});

/**
 * Adds items to a table's open dining tab.
 * Updates items array, subtotal, and total in the linked order.
 */
export const addItemsToTab = mutation({
  args: {
    organisationId: v.id("organisations"),
    tableId: v.id("restaurantTables"),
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
    customerId: v.optional(v.id("customers")),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");

    await checkMembership(ctx, userId, args.organisationId);

    const table = await ctx.db.get(args.tableId);
    if (!table || table.organisationId !== args.organisationId) {
      throw new Error("Table not found");
    }

    let orderId = table.activeOrderId;

    if (!orderId) {
      // If table doesn't have an active order, start a new tab first
      orderId = await ctx.db.insert("orders", {
        organisationId: args.organisationId,
        customerId: args.customerId,
        cashierId: userId,
        items: [],
        subtotal: 0,
        discount: 0,
        total: 0,
        paymentMethod: "cash",
        amountPaid: 0,
        changeGiven: 0,
        status: "open",
        localCreatedAt: Date.now(),
      });
    }

    const order = await ctx.db.get(orderId);
    if (!order || order.status !== "open") {
      throw new Error("Linked dining tab is either invalid or already finalized");
    }

    // Resolve true unit cost (summing base product cost + selected addons' costs)
    const processedNewItems = [];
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
      processedNewItems.push({
        ...item,
        cost: itemCost,
      });
    }

    // Merge new items into the existing items array
    // Match items with same productId and same selectedAddons to increment qty
    const mergedItems = [...order.items];
    
    for (const newItem of processedNewItems) {
      const matchIndex = mergedItems.findIndex(existing => 
        existing.productId === newItem.productId && 
        JSON.stringify(existing.selectedAddons || []) === JSON.stringify(newItem.selectedAddons || [])
      );

      if (matchIndex > -1) {
        mergedItems[matchIndex].qty += newItem.qty;
      } else {
        mergedItems.push(newItem);
      }
    }

    // Recalculate subtotal and total
    let subtotal = 0;
    for (const item of mergedItems) {
      subtotal += item.price * item.qty;
    }
    const total = subtotal - order.discount;

    // Update open order details
    const orderPatch: any = {
      items: mergedItems,
      subtotal,
      total,
    };
    if (args.customerId) {
      orderPatch.customerId = args.customerId;
    }

    await ctx.db.patch(orderId, orderPatch);

    // Keep/update table as occupied
    await ctx.db.patch(args.tableId, {
      status: "occupied",
      activeOrderId: orderId,
    });

    return orderId;
  },
});

/**
 * Transitions the status of a floor table.
 * If setting to "free", cleans the active order link.
 */
export const updateTableStatus = mutation({
  args: {
    organisationId: v.id("organisations"),
    tableId: v.id("restaurantTables"),
    status: v.union(v.literal("free"), v.literal("occupied"), v.literal("dirty"), v.literal("billing")),
    localCreatedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) throw new Error("Unauthenticated");

    await checkMembership(ctx, userId, args.organisationId);

    const table = await ctx.db.get(args.tableId);
    if (!table || table.organisationId !== args.organisationId) {
      throw new Error("Table not found");
    }

    // LWW check: skip older offline updates if a newer change has occurred on the server
    if (args.localCreatedAt && table.lastModified && table.lastModified > args.localCreatedAt) {
      console.log(`[LWW Reconciler] Skipping updateTableStatus on table ${args.tableId} due to newer server state.`);
      return args.tableId;
    }

    const patchData: any = { 
      status: args.status,
      lastModified: args.localCreatedAt || Date.now(),
    };
    
    if (args.status === "free" || args.status === "dirty") {
      patchData.activeOrderId = undefined;
    }

    await ctx.db.patch(args.tableId, patchData);

    return args.tableId;
  },
});

/**
 * Finalizes checkout for an active restaurant table.
 * Patches the linked order status to "paid", records cash/payment details,
 * manages loyalty points, and resets the table back to "free".
 */
export const checkoutTable = mutation({
  args: {
    organisationId: v.id("organisations"),
    tableId: v.id("restaurantTables"),
    paymentMethod: v.union(v.literal("cash"), v.literal("card"), v.literal("eft"), v.literal("loyalty")),
    amountPaid: v.number(),
    changeGiven: v.number(),
    customerId: v.optional(v.id("customers")),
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
    if (!userId) throw new Error("Unauthenticated");

    await checkMembership(ctx, userId, args.organisationId);

    const table = await ctx.db.get(args.tableId);
    if (!table || table.organisationId !== args.organisationId) {
      throw new Error("Table not found");
    }

    if (!table.activeOrderId) {
      throw new Error("Table does not have an active open tab");
    }

    const order = await ctx.db.get(table.activeOrderId);
    if (!order || order.status !== "open") {
      throw new Error("Linked dining tab is either invalid or already finalized");
    }

    const discount = (order.discount || 0) + (args.loyaltyDiscount || 0);
    const total = Math.max(0, order.subtotal - discount);
    const discountRatio = order.subtotal > 0 ? (total / order.subtotal) : 1;

    const finalCustomerId = args.customerId || order.customerId;

    // Fetch organization commission rules
    const org = await ctx.db.get(args.organisationId);
    const globalCommissionEnabled = org?.commissionEnabled || false;
    const globalRate = org?.globalCommissionRate || 0;

    const processedItems = [];
    for (const item of order.items) {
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
    if (finalCustomerId) {
      const customer = await ctx.db.get(finalCustomerId);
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

          await ctx.db.patch(finalCustomerId, {
            creditBalance: newDebt,
            lastModified: Date.now(),
          });

          // Insert credit audit transaction log
          const cashierUser = await ctx.db.get(userId);
          const cashierName = cashierUser ? (cashierUser.name || `${cashierUser.firstName || ""} ${cashierUser.lastName || ""}`.trim() || "Cashier") : "System";

          await ctx.db.insert("customerCreditTransactions", {
            organisationId: args.organisationId,
            customerId: finalCustomerId,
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
        await ctx.db.patch(finalCustomerId, {
          loyaltyPoints: Math.max(0, currentPoints - args.loyaltyPointsRedeemed),
        });
      }

      if (args.cashbackRedeemed && args.cashbackRedeemed > 0) {
        const currentCashback = customer.cashbackBalance || 0;
        await ctx.db.patch(finalCustomerId, {
          cashbackBalance: Math.max(0, currentCashback - args.cashbackRedeemed),
        });
      }
    }

    // Patch order details to paid status
    await ctx.db.patch(table.activeOrderId, {
      status: "paid",
      customerId: finalCustomerId,
      items: processedItems,
      discount,
      total,
      paymentMethod: args.paymentMethod,
      amountPaid: args.amountPaid,
      changeGiven: args.changeGiven,
      payments: args.payments,
      loyaltyDiscount: args.loyaltyDiscount,
      loyaltyPointsRedeemed: args.loyaltyPointsRedeemed,
      cashbackRedeemed: args.cashbackRedeemed,
      localCreatedAt: Date.now(), // timestamp finalized
    });

    // Handle CRM loyalty rewards
    if (finalCustomerId) {
      const customer = await ctx.db.get(finalCustomerId);
      const org = await ctx.db.get(args.organisationId);

      if (customer && org) {
        // Calculate eligible spending amount (cash/card/eft portion only)
        let eligibleSpend = total;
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
              await ctx.db.patch(finalCustomerId, {
                loyaltyPoints: currentPoints + earnedPoints,
              });
            }
          } else if (org.loyaltyType === "stamps") {
            const currentStamps = customer.loyaltyStamps || 0;
            await ctx.db.patch(finalCustomerId, {
              loyaltyStamps: currentStamps + 1,
            });
          } else if (org.loyaltyType === "cashback") {
            const rate = org.loyaltyCashbackRate || 0;
            const earnedCashback = eligibleSpend * (rate / 100);
            if (earnedCashback > 0) {
              const currentCashback = customer.cashbackBalance || 0;
              await ctx.db.patch(finalCustomerId, {
                cashbackBalance: currentCashback + earnedCashback,
              });
            }
          }
        }
      }
    }

    // Free the table
    await ctx.db.patch(args.tableId, {
      status: "free",
      activeOrderId: undefined,
    });

    return table.activeOrderId;
  },
});
