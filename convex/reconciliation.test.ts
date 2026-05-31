/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

test("POS Reconciliation: Customer Deduplication", async () => {
  let t = convexTest(schema, modules);

  // Authenticate as a user
  const user = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name: "Cashier" });
    return userId;
  });
  t = t.withIdentity({ subject: user }) as any;

  // Create an organisation
  const orgId = await t.mutation(api.organisations.create, {
    name: "Deli shop",
    businessType: "retail",
  });

  // 1. Create first customer profile
  const custId1 = await t.mutation(api.customers.create, {
    organisationId: orgId,
    name: "David Ndlovu",
    phone: "0711223344",
  });

  // 2. Try to create second customer profile with the same phone number
  // It should successfully deduplicate and return the existing ID!
  const custId2 = await t.mutation(api.customers.create, {
    organisationId: orgId,
    name: "David N.",
    phone: "0711223344",
  });

  expect(custId1).toBe(custId2);

  const customer = await t.run(async (ctx) => {
    return await ctx.db.get(custId1);
  });
  expect(customer?.name).toBe("David Ndlovu"); // Kept original name
});

test("POS Reconciliation: Product Deduplication", async () => {
  let t = convexTest(schema, modules);

  const user = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Cashier" });
  });
  t = t.withIdentity({ subject: user }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "Deli shop",
    businessType: "retail",
  });

  // 1. Create product Apples
  const prodId1 = await t.mutation(api.products.create, {
    organisationId: orgId,
    name: "Apples",
    price: 15.0,
    type: "product",
  });

  // 2. Try to create same product Apples (case-insensitive name collision)
  // It should successfully return the existing product ID!
  const prodId2 = await t.mutation(api.products.create, {
    organisationId: orgId,
    name: "  apples  ",
    price: 20.0,
    type: "product",
  });

  expect(prodId1).toBe(prodId2);
});

test("POS Reconciliation: LWW Conflict Check (Customers)", async () => {
  let t = convexTest(schema, modules);

  const user = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Admin" });
  });
  t = t.withIdentity({ subject: user }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "Deli shop",
    businessType: "retail",
  });

  const custId = await t.mutation(api.customers.create, {
    organisationId: orgId,
    name: "David Ndlovu",
    phone: "0711223344",
    localCreatedAt: 10,
  });

  // 1. Apply a live update on the server (simulating online change at t = 100)
  await t.mutation(api.customers.updateCreditLimit, {
    organisationId: orgId,
    customerId: custId,
    creditLimit: 500,
    localCreatedAt: 100,
  });

  // 2. Replay an older offline update (simulating offline change at t = 50)
  // It should be skipped due to LWW reconciler!
  await t.mutation(api.customers.updateCreditLimit, {
    organisationId: orgId,
    customerId: custId,
    creditLimit: 300,
    localCreatedAt: 50,
  });

  const customer = await t.run(async (ctx) => {
    return await ctx.db.get(custId);
  });
  expect(customer?.creditLimit).toBe(500); // 500 wins because its localCreatedAt (100) was greater!
});

test("POS Reconciliation: LWW Conflict Check (Restaurant Tables)", async () => {
  let t = convexTest(schema, modules);

  const user = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Cashier" });
  });
  t = t.withIdentity({ subject: user }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "Restaurant",
    businessType: "restaurant",
  });

  // Seed tables
  await t.mutation(api.restaurant.seedTables, { organisationId: orgId });

  const tableId = await t.run(async (ctx) => {
    const table = await ctx.db
      .query("restaurantTables")
      .withIndex("by_organisation_id", (q) => q.eq("organisationId", orgId))
      .first();
    return table?._id;
  });
  expect(tableId).toBeDefined();

  if (tableId) {
    // 1. Mark table Occupied at t = 200
    await t.mutation(api.restaurant.updateTableStatus, {
      organisationId: orgId,
      tableId: tableId,
      status: "occupied",
      localCreatedAt: 200,
    });

    // 2. Replay older offline action at t = 100 to set table Free
    // It should be skipped due to LWW reconciler!
    await t.mutation(api.restaurant.updateTableStatus, {
      organisationId: orgId,
      tableId: tableId,
      status: "free",
      localCreatedAt: 100,
    });

    const table = await t.run(async (ctx) => {
      return await ctx.db.get(tableId);
    });
    expect(table?.status).toBe("occupied"); // Occupied wins!
  }
});

test("POS Reconciliation: Delta Balance Accumulation", async () => {
  let t = convexTest(schema, modules);

  const user = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Cashier" });
  });
  t = t.withIdentity({ subject: user }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "Store",
    businessType: "retail",
  });

  const custId = await t.mutation(api.customers.create, {
    organisationId: orgId,
    name: "David",
    phone: "0711223344",
    localCreatedAt: 10,
  });

  // Set credit limit
  await t.mutation(api.customers.updateCreditLimit, {
    organisationId: orgId,
    customerId: custId,
    creditLimit: 1000,
    localCreatedAt: 20,
  });

  // Simulator A adjusts debt (+R200)
  await t.mutation(api.customers.adjustDebt, {
    organisationId: orgId,
    customerId: custId,
    amount: 200,
    localCreatedAt: 50,
  });

  // Simulator B adjusts debt (+R300)
  await t.mutation(api.customers.adjustDebt, {
    organisationId: orgId,
    customerId: custId,
    amount: 300,
    localCreatedAt: 100,
  });

  // Repayment of R100
  await t.mutation(api.customers.recordPayment, {
    organisationId: orgId,
    customerId: custId,
    amount: 100,
    localCreatedAt: 150,
  });

  const customer = await t.run(async (ctx) => {
    return await ctx.db.get(custId);
  });
  // Total balance: +200 + 300 - 100 = 400
  expect(customer?.creditBalance).toBe(400);
  expect(customer?.lastModified).toBe(150); // The latest timestamp
});
