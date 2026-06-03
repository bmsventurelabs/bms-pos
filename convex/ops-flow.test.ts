/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

test("Expenses: create expense category and record expense", async () => {
  let t = convexTest(schema, modules);

  const cashier = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Cashier" });
  });
  t = t.withIdentity({ subject: cashier }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "Test Shop",
    businessType: "retail",
  });

  // Create a category
  const catId = await t.mutation(api.expenses.createCategory, {
    organisationId: orgId,
    name: "Utilities",
    description: "Water & electricity",
  });
  expect(catId).toBeDefined();

  // List categories
  const categories = await t.query(api.expenses.listCategories, {
    organisationId: orgId,
  });
  expect(categories.length).toBe(1);
  expect(categories[0].name).toBe("Utilities");
  expect(categories[0].archived).toBeFalsy();

  // Create an expense
  const expId = await t.mutation(api.expenses.createExpense, {
    organisationId: orgId,
    categoryId: catId,
    amount: 1500,
    description: "Monthly electricity bill",
    date: Date.now(),
  });
  expect(expId).toBeDefined();

  // List expenses
  const expenses = await t.query(api.expenses.listExpenses, {
    organisationId: orgId,
  });
  expect(expenses.length).toBe(1);
  expect(expenses[0].amount).toBe(1500);
  expect(expenses[0].description).toBe("Monthly electricity bill");

  // Archive category
  await t.mutation(api.expenses.archiveCategory, {
    organisationId: orgId,
    categoryId: catId,
  });

  const archivedCats = await t.query(api.expenses.listCategories, {
    organisationId: orgId,
  });
  expect(archivedCats.length).toBe(0);

  // Remove expense
  await t.mutation(api.expenses.removeExpense, {
    organisationId: orgId,
    expenseId: expId,
  });

  const finalExpenses = await t.query(api.expenses.listExpenses, {
    organisationId: orgId,
  });
  expect(finalExpenses.length).toBe(0);
});

test("Order Channels: update and read custom channels", async () => {
  let t = convexTest(schema, modules);

  const cashier = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Cashier" });
  });
  t = t.withIdentity({ subject: cashier }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "Multi-Channel Store",
    businessType: "retail",
  });

  // Set custom channels
  await t.mutation(api.organisations.updateOrderChannels, {
    organisationId: orgId,
    channels: ["whatsapp", "tiktok", "shopify"],
  });

  // Read org and verify channels
  const org = await t.query(api.organisations.get, {
    organisationId: orgId,
  });
  expect(org?.orderChannels).toEqual(["whatsapp", "tiktok", "shopify"]);

  // Update again
  await t.mutation(api.organisations.updateOrderChannels, {
    organisationId: orgId,
    channels: ["whatsapp", "tiktok", "shopify", "instagram"],
  });

  const updatedOrg = await t.query(api.organisations.get, {
    organisationId: orgId,
  });
  expect(updatedOrg?.orderChannels?.length).toBe(4);
  expect(updatedOrg?.orderChannels).toContain("instagram");
});

test("Orders: create online order with pos source and orderType", async () => {
  let t = convexTest(schema, modules);

  const cashier = await t.run(async (ctx) => {
    return await ctx.db.insert("users", { name: "Cashier" });
  });
  t = t.withIdentity({ subject: cashier }) as any;

  const orgId = await t.mutation(api.organisations.create, {
    name: "Restaurant",
    businessType: "restaurant",
  });

  const custId = await t.mutation(api.customers.create, {
    organisationId: orgId,
    name: "Thandi Mokoena",
    phone: "0825556677",
  });

  // Create a takeaway order via pos channel
  const orderId = await t.mutation(api.orders.createOnlineOrder, {
    organisationId: orgId,
    customerId: custId,
    items: [
      { name: "Burger", qty: 2, price: 85, cost: 50 },
      { name: "Chips", qty: 1, price: 35, cost: 15 },
    ],
    subtotal: 205,
    discount: 0,
    total: 205,
    paymentMethod: "cash",
    amountPaid: 205,
    changeGiven: 0,
    status: "paid",
    orderSource: "pos",
    orderType: "takeaway",
    fulfillmentStatus: "pending",
  });
  expect(orderId).toBeDefined();

  // List orders and verify
  const orders = await t.query(api.orders.list, {
    organisationId: orgId,
  });
  expect(orders.length).toBe(1);
  expect(orders[0].orderSource).toBe("pos");
  expect(orders[0].orderType).toBe("takeaway");
  expect(orders[0].customerId).toBe(custId);
  expect(orders[0].items.length).toBe(2);
  expect(orders[0].total).toBe(205);
});
