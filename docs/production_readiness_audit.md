# Production Readiness & Code Audit Report

This report outlines critical app-breaking risks, financial calculation gaps, offline synchronization inconsistencies, UI/UX issues, and database scalability patterns within the BMS POS codebase.

---

## 🚨 Critical App-Breaking Risks (High Priority)
*These items can cause permanent data loss, application lockouts, or infinite sync loops. In accordance with guidelines, code fixes for these items are skipped/deferred for this review.*

### 1. Offline Boot Loop / Persistent Loading Spinner
*   **Location**: [OrganizationContext.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/context/OrganizationContext.tsx#L90) & [index.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/index.tsx#L74)
*   **Description**: In `OrganizationContext.tsx`, `isLoading` is set to `true` when `(isAuthenticated && memberships === undefined)`. Because `memberships` is fetched using a standard Convex `useQuery(api.organisations.myMemberships)` (which has no offline caching/fallback), it remains `undefined` if the device boots up offline.
*   **Impact**: When the app is launched or restarted offline, the landing controller `index.tsx` gets stuck on the loading spinner `"Verifying secure session tokens..."` indefinitely, rendering the app completely unusable offline despite local caching of products, customers, and orders.
*   **Status**: ⚠️ **Skipped/Deferred** (Highlighted app-breaking risk)

### 2. Business Validation Failures Freeze Sync Queue (Sequential Lock)
*   **Location**: [SyncContext.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/context/SyncContext.tsx#L351-L355) & [orders.ts](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/convex/orders.ts#L169-L171)
*   **Description**: The offline synchronization manager only discards failed operations if the exception message contains `"ArgumentValidationError"`. Business logic validation failures (e.g., credit limit breaches: `Transaction exceeds credit limit...`) throw regular `Error` objects from Convex.
*   **Impact**: Orders containing business validation failures are never discarded from the sync queue. The queue will attempt to replay them indefinitely when returning online, causing a sequential lock that blocks all subsequent sales, expenses, and updates from syncing.
*   **Status**: ⚠️ **Skipped/Deferred** (Highlighted app-breaking risk)

### 3. Expense Deletions Lost Offline (Silent Desync)
*   **Location**: [expenses.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/expenses.tsx#L112-L119) & [SyncContext.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/context/SyncContext.tsx#L189-L247)
*   **Description**: In `expenses.tsx`, `removeExpense` is wrapped in `useOfflineMutation` but is missing the `offlineOp` configuration object. In addition, `SyncContext.tsx` lacks the `removeExpense` resolver hook, does not define an `expense_delete` type, and has no switch handler for it.
*   **Impact**: Voiding an expense while offline successfully removes it from the local cache and screen, but the action is never queued. The delete is lost when the app returns online, leaving "ghost" expenses on the server database.
*   **Status**: ⚠️ **Skipped/Deferred** (Highlighted app-breaking risk)

### 4. POS State-Transition Sync Omission
*   **Location**: [pos.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/pos.tsx#L63-L66) & [SyncContext.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/context/SyncContext.tsx#L189-L247)
*   **Description**: Mutations for operation status transitions (`updateCarWashStatus`, `updateSalonBookingStatus`, `updateRestaurantTableStatus`, `updateRetailFulfillmentStatus`) are wrapped in `useOfflineMutation` but lack the `offlineOp` parameters mapping them to sync operations.
*   **Impact**: Operational board updates executed during offline checkouts are never queued, causing the boards (e.g. Car Wash queues, Salon booking lists, Restaurant tables) to remain desynchronized on the server.
*   **Status**: ⚠️ **Skipped/Deferred** (Highlighted app-breaking risk)

### 5. External Order Logging Offline Crash
*   **Location**: [RetailOps.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/ops/RetailOps.tsx#L60-L61)
*   **Description**: The mutations `createOnlineOrder` and `updateFulfillmentStatus` are declared using `useOfflineMutation` but are missing any queue parameters.
*   **Impact**: Modifying fulfillment lanes or registering external retail orders while offline causes a hard crash/throw (`"Device is offline"`) instead of preserving the record locally.
*   **Status**: ⚠️ **Skipped/Deferred** (Highlighted app-breaking risk)

---

## 📈 Financial & Calculation Gaps

### 6. Split-Payment Credit Limit Bypass
*   **Location**: [CheckoutWizard.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/CheckoutWizard.tsx#L1800-L1808)
*   **Description**: While `CheckoutWizard` disables the checkout button if a single payment method is `credit_wallet` and exceeds the customer's remaining cap, it does not validate credit caps for split-payment methods. 
*   **Impact**: Cashiers can finalize a sale via split payment where the credit wallet portion exceeds the customer's limit, leading to credit overflow and sync errors.

### 7. Discarded Addon Modifier Supply Costs
*   **Location**: [catalog.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/catalog.tsx#L1322-L1334) & [schema.ts](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/convex/schema.ts#L87-L98)
*   **Description**: The addon modifier creation dialog collects a "Supply Cost", but the state updater `setAddons` only appends `{ name, price }`.
*   **Impact**: Addon supply costs are discarded, preventing accurate Cost of Goods Sold (COGS) and profit margin calculations for customized inventory items.

### 8. Full Price Commission on Discounted Orders
*   **Location**: [orders.ts](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/convex/orders.ts#L138-L144)
*   **Description**: Staff commissions are calculated on `item.price * item.qty` (full list price). 
*   **Impact**: If a customer pays using a loyalty discount or cashback, the company collects less cash, but staff are still paid commissions on the full retail price, reducing the business's net margin.

---

## 📶 Offline Mode & Sync Architecture Issues

### 9. Missing Offline Support on History Tab
*   **Location**: [history.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/history.tsx#L59-L77)
*   **Description**: The history screen pulls data directly from Convex using standard `useQuery` hooks.
*   **Impact**: When offline, the sales history is blank/shows a loading screen, despite cached orders already being stored locally under `cache:orders:${activeOrgId}`.

### 10. Customer Credit Transactions Unavailable Offline
*   **Location**: [index.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/index.tsx#L188)
*   **Description**: The Customer Detail modal retrieves credit transactions using standard `useQuery(api.customerCreditTransactions.listForCustomer)`.
*   **Impact**: Cashiers cannot audit a customer's payment history while operating offline, despite recording offline repayments.

---

## 🎨 UI/UX & Formatting Inconsistencies

### 11. Conflicting Currency and Percentage Symbols
*   **Location**: [business-settings.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/modals/business-settings.tsx#L367-L376)
*   **Description**: The "Global Commission Percentage" input renders a left-side Currency prefix `R` and a right-side percentage suffix `%`.
*   **Impact**: Inconsistent label layout; should only show the percentage `%` symbol.

### 12. Hidden Addon Profit Metrics in Catalogue Selector
*   **Location**: [ProductCatalogSelector.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/ProductCatalogSelector.tsx#L456-L527)
*   **Description**: Modifiers in the catalogue selector drawer display only their name and selling price.
*   **Impact**: Cost and margin metrics entered in the inventory settings are completely hidden from the catalog page, making it difficult for cashiers to verify item margins.

---

## 🗑️ Scalability, Code Health & Dead Code

### 13. Boilerplate Residue / Dead Code Directory
*   **Location**: `apps/mobile/example/`
*   **Description**: The folder contains a complete boilerplate mobile app workspace (`src/app/`, `src/components/`, etc.) that is completely unused by the active mobile app in `apps/mobile/src/`.
*   **Impact**: Increases build workspace footprint and creates developer confusion.

### 14. Unbounded Database Scans (`.collect()`)
*   **Location**: Widespread across `convex/` database resolvers (`organisations.ts`, `expenses.ts`, `carWash.ts`, `orders.ts`, `products.ts`, `restaurant.ts`, `salon.ts`, `customers.ts`).
*   **Description**: Almost all query files fetch arrays using `.collect()`.
*   **Impact**: Violates `convex/_generated/ai/guidelines.md` (lines 242-243), which recommends returning bounded collections (`.take()` or pagination) to prevent read amplification and OCC transaction conflicts as historical data grows.
