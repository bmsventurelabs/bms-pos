/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

test("POS Payments: Split Payment & Credit Wallet Enforcements", async () => {
  let t = convexTest(schema, modules);

  const cashier = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Cashier" });
  });
  t = t.withIdentity({ subject: cashier }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "Groceries POS",
    businessType: "retail",
  });

  // Update org settings to set loyaltyPointsRatio to 2 (2 points per R1 spent)
  await t.run(async (ctx) => {
    await ctx.db.patch(orgId, {
      loyaltyType: "points",
      loyaltyPointsRatio: 2,
    });
  });

  const custId = await t.mutation(api.customers.create, {
    organisationId: orgId,
    name: "Mandla Dube",
    phone: "0823334444",
  });

  // Set Mandla's credit limit to R500
  await t.mutation(api.customers.updateCreditLimit, {
    organisationId: orgId,
    customerId: custId,
    creditLimit: 500,
  });

  // 1. Process split payment (R200 cash + R150 credit_wallet = R350 total)
  await t.mutation(api.orders.create, {
    organisationId: orgId,
    customerId: custId,
    items: [
      { name: "Flour 10kg", qty: 1, price: 150, cost: 100 },
      { name: "Oil 5L", qty: 1, price: 200, cost: 130 },
    ],
    subtotal: 350,
    discount: 0,
    total: 350,
    paymentMethod: "cash",
    amountPaid: 350,
    changeGiven: 0,
    status: "paid",
    localCreatedAt: Date.now(),
    payments: [
      { method: "cash", amount: 200 },
      { method: "credit_wallet", amount: 150 },
    ],
  });

  // Verify that outstanding debt increased by R150
  const customer1 = await t.run(async (ctx) => {
    return await ctx.db.get(custId);
  });
  expect(customer1?.creditBalance).toBe(150);

  // Verify that loyalty points were earned ONLY on the R200 cash portion (200 * 2 = 400 points)
  expect(customer1?.loyaltyPoints).toBe(400);

  // 2. Try to exceed remaining credit limit (R500 limit - R150 balance = R350 remaining)
  // Paying R400 via credit wallet should fail
  await expect(
    t.mutation(api.orders.create, {
      organisationId: orgId,
      customerId: custId,
      items: [{ name: "Premium Coffee Maker", qty: 1, price: 400 }],
      subtotal: 400,
      discount: 0,
      total: 400,
      paymentMethod: "cash",
      amountPaid: 400,
      changeGiven: 0,
      status: "paid",
      localCreatedAt: Date.now(),
      payments: [
        { method: "credit_wallet", amount: 400 },
      ],
    })
  ).rejects.toThrow("Transaction exceeds credit limit");
});

test("POS Payments: Optional Loyalty Discount Redemption & Balance Earning", async () => {
  let t = convexTest(schema, modules);

  const cashier = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Cashier" });
  });
  t = t.withIdentity({ subject: cashier }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "Cafe POS",
    businessType: "restaurant",
  });

  // Update org settings to set loyaltyType cashback (5% cashback rate)
  await t.run(async (ctx) => {
    await ctx.db.patch(orgId, {
      loyaltyType: "cashback",
      loyaltyCashbackRate: 5,
    });
  });

  // Create customer and set initial cashback balance to R100
  const custId = await t.run(async (ctx) => {
    return await ctx.db.insert("customers", {
      organisationId: orgId,
      name: "Sipho Khumalo",
      phone: "+27827778888",
      cashbackBalance: 100,
      loyaltyPoints: 0,
      loyaltyStamps: 0,
      creditLimit: 0,
      creditBalance: 0,
    });
  });

  // 1. Process checkout with R40 cashback discount applied (Subtotal R200 - R40 discount = R160 paid via Card)
  await t.mutation(api.orders.create, {
    organisationId: orgId,
    customerId: custId,
    items: [{ name: "Fancy Lunch Combo", qty: 2, price: 100 }],
    subtotal: 200,
    discount: 40,
    total: 160,
    paymentMethod: "card",
    amountPaid: 160,
    changeGiven: 0,
    status: "paid",
    localCreatedAt: Date.now(),
    payments: [
      { method: "card", amount: 160 },
    ],
    loyaltyDiscount: 40,
    cashbackRedeemed: 40,
  });

  // Verify that customer cashback was reduced by R40 (100 - 40 = 60)
  // And earned cashback on the R160 card portion (160 * 0.05 = 8)
  // New cashback balance: 60 + 8 = 68
  const customer = await t.run(async (ctx) => {
    return await ctx.db.get(custId);
  });
  expect(customer?.cashbackBalance).toBe(68);
});

test("POS Payments: Positive Credit Wallet via Excess Repayments", async () => {
  let t = convexTest(schema, modules);

  const cashier = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Cashier" });
  });
  t = t.withIdentity({ subject: cashier }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "Groceries POS 2",
    businessType: "retail",
  });

  const custId = await t.mutation(api.customers.create, {
    organisationId: orgId,
    name: "Mandla Prepaid",
    phone: "0823335555",
  });

  // Set Mandla's credit limit to R500
  await t.mutation(api.customers.updateCreditLimit, {
    organisationId: orgId,
    customerId: custId,
    creditLimit: 500,
  });

  // Charge R100 to credit
  await t.mutation(api.customers.adjustDebt, {
    organisationId: orgId,
    customerId: custId,
    amount: 100,
  });

  // Record a payment of R150 (exceeds R100 debt by R50)
  await t.mutation(api.customers.recordPayment, {
    organisationId: orgId,
    customerId: custId,
    amount: 150,
  });

  // Outstanding debt should be -R50 (meaning they have R50 wallet/account credit)
  let customer = await t.run(async (ctx) => {
    return await ctx.db.get(custId);
  });
  expect(customer?.creditBalance).toBe(-50);

  // Spend R30 using credit wallet at checkout
  await t.mutation(api.orders.create, {
    organisationId: orgId,
    customerId: custId,
    items: [{ name: "Milk", qty: 1, price: 30 }],
    subtotal: 30,
    discount: 0,
    total: 30,
    paymentMethod: "cash",
    amountPaid: 30,
    changeGiven: 0,
    status: "paid",
    localCreatedAt: Date.now(),
    payments: [
      { method: "credit_wallet", amount: 30 },
    ],
  });

  // Outstanding debt should now be -R20 (representing remaining R20 wallet credit)
  customer = await t.run(async (ctx) => {
    return await ctx.db.get(custId);
  });
  expect(customer?.creditBalance).toBe(-20);
});

test("POS Payments: Restaurant Table Checkout with Credit Wallet, Loyalty, and Cost Calculation", async () => {
  let t = convexTest(schema, modules);

  const cashier = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Cashier" });
  });
  t = t.withIdentity({ subject: cashier }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "La Pizza Restaurant",
    businessType: "restaurant",
  });

  // Update org settings to set loyaltyType cashback (10% cashback rate)
  await t.run(async (ctx) => {
    await ctx.db.patch(orgId, {
      loyaltyType: "cashback",
      loyaltyCashbackRate: 10,
    });
  });

  const custId = await t.mutation(api.customers.create, {
    organisationId: orgId,
    name: "John Doe",
    phone: "0829999999",
  });

  // Set John's credit limit to R1000
  await t.mutation(api.customers.updateCreditLimit, {
    organisationId: orgId,
    customerId: custId,
    creditLimit: 1000,
  });

  // Create products with addons and cost
  const pizzaProdId = await t.run(async (ctx) => {
    return await ctx.db.insert("products", {
      organisationId: orgId,
      name: "Margherita Pizza",
      price: 100,
      cost: 40,
      type: "product",
      addons: [
        { name: "Extra Cheese", price: 20, cost: 5 },
        { name: "Mushrooms", price: 15, cost: 3 },
      ],
    });
  });

  // Add a restaurant table
  const tableId = await t.run(async (ctx) => {
    return await ctx.db.insert("restaurantTables", {
      organisationId: orgId,
      name: "Table 10",
      status: "free",
    });
  });

  // 1. Start dining tab
  const orderId = await t.mutation(api.restaurant.startTab, {
    organisationId: orgId,
    tableId: tableId,
    customerId: custId,
  });

  // 2. Add item to tab with selected addons
  await t.mutation(api.restaurant.addItemsToTab, {
    organisationId: orgId,
    tableId: tableId,
    customerId: custId,
    items: [
      {
        productId: pizzaProdId,
        name: "Margherita Pizza",
        qty: 1,
        price: 120, // base + addons custom price on client
        selectedAddons: ["Extra Cheese"],
      }
    ],
  });

  // Verify that active order details show the correct subtotal & total
  let tableDoc = await t.run(async (ctx) => {
    const table = await ctx.db.get(tableId);
    const activeOrder = await ctx.db.get(table?.activeOrderId!);
    return { table, activeOrder };
  });
  expect(tableDoc.activeOrder?.total).toBe(120);

  // 3. Checkout table: Split payment (R70 cash, R50 credit_wallet)
  await t.mutation(api.restaurant.checkoutTable, {
    organisationId: orgId,
    tableId: tableId,
    customerId: custId,
    paymentMethod: "cash",
    amountPaid: 120,
    changeGiven: 0,
    payments: [
      { method: "cash", amount: 70 },
      { method: "credit_wallet", amount: 50 },
    ],
  });

  // Check that the table is now free
  const tableDocAfter = await t.run(async (ctx) => {
    return await ctx.db.get(tableId);
  });
  expect(tableDocAfter?.status).toBe("free");
  expect(tableDocAfter?.activeOrderId).toBeUndefined();

  // Check the order record cost: base pizza cost (40) + Extra Cheese addon cost (5) = 45
  const finalOrder = await t.run(async (ctx) => {
    return await ctx.db.get(orderId);
  });
  expect(finalOrder?.status).toBe("paid");
  expect(finalOrder?.items[0].cost).toBe(45);

  // Check that John's credit balance increased by R50
  let customer = await t.run(async (ctx) => {
    return await ctx.db.get(custId);
  });
  expect(customer?.creditBalance).toBe(50);

  // Check that John earned cashback ONLY on the R70 cash portion (10% of 70 = R7)
  expect(customer?.cashbackBalance).toBe(7);

  // Check audit transactions log exists for this credit charge
  const txs = await t.run(async (ctx) => {
    return await ctx.db
      .query("customerCreditTransactions")
      .withIndex("by_customer_id", (q) => q.eq("customerId", custId))
      .collect();
  });
  expect(txs.length).toBe(2);
  expect(txs[0].type).toBe("limit_change");
  expect(txs[1].type).toBe("charge");
  expect(txs[1].amount).toBe(50);
});


