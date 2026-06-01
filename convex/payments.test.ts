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

