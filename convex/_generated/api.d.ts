/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as auth_sms from "../auth/sms.js";
import type * as carWash from "../carWash.js";
import type * as customers from "../customers.js";
import type * as expenses from "../expenses.js";
import type * as http from "../http.js";
import type * as licensePlate from "../licensePlate.js";
import type * as orders from "../orders.js";
import type * as organisations from "../organisations.js";
import type * as products from "../products.js";
import type * as restaurant from "../restaurant.js";
import type * as salon from "../salon.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  "auth/sms": typeof auth_sms;
  carWash: typeof carWash;
  customers: typeof customers;
  expenses: typeof expenses;
  http: typeof http;
  licensePlate: typeof licensePlate;
  orders: typeof orders;
  organisations: typeof organisations;
  products: typeof products;
  restaurant: typeof restaurant;
  salon: typeof salon;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
