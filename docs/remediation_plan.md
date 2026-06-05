# BMS POS Remediation & Implementation Plan

This roadmap outlines the step-by-step phases required to fix the issues discovered in the [Production Readiness Audit](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/production_readiness_audit.md). The plan is organized chronologically, starting with critical app-breaking blockers and moving toward UX adjustments and database scalability.

---

## 📅 Roadmap Overview

```mermaid
graph TD
    Phase1[Phase 1: Boot & Sync Resilience] --> Phase2[Phase 2: Offline Operations & Voids]
    Phase2 --> Phase3[Phase 3: Financial Calculations]
    Phase3 --> Phase4[Phase 4: Offline UI & UX]
    Phase4 --> Phase5[Phase 5: Performance & Scaling]
```

---

## 🛠️ Phase 1: Boot & Sync Resilience (Critical Blockers)
*Focus: Eliminate app launch freezes while offline and resolve database queue locks.*

### Task 1.1: Resolve Offline Boot Loop
*   **Target File**: [OrganizationContext.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/context/OrganizationContext.tsx)
*   **Action**: 
    *   Cache user memberships in `AsyncStorage` whenever fetched successfully online.
    *   Fallback to the cached memberships list in `OrganizationProvider` when `memberships` returns `undefined` (offline).
    *   This ensures the spinner inside `app/index.tsx` resolves immediately and routes cashiers to the POS screen even when offline.

### Task 1.2: Business Validation Discard Policy in Sync Queue
*   **Target File**: [SyncContext.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/context/SyncContext.tsx)
*   **Action**: 
    *   Enhance the error-catching logic in `SyncContext.tsx` to discard operations that fail due to business logic rules (e.g. credit limits, double-booking, invalid states).
    *   Add key checks for common custom error messages to `executeMutation` and `orders` sync routines.
    *   This prevents a single invalid offline sale or operation from locking the sync queue for all subsequent entries.

---

## 🛠️ Phase 2: Offline Operations & Voids
*Focus: Ensure every critical offline mutation has its schema matching, local caching, and sync queues configured.*

### Task 2.1: Implement Expense Void Syncing
*   **Target Files**: [expenses.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/expenses.tsx) & [SyncContext.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/context/SyncContext.tsx)
*   **Action**:
    *   Map `removeExpense` in `expenses.tsx` to specify the `offlineOp` config object: `{ type: "expense_delete", mutationName: "api.expenses.removeExpense" }`.
    *   Add the `expense_delete` type to the sync engine's allowed queue operations and wire its resolver.

### Task 2.2: Add Operational Board State Transitions to Sync
*   **Target Files**: [pos.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/pos.tsx) & [SyncContext.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/context/SyncContext.tsx)
*   **Action**:
    *   Add configurations mapping the status updater mutations (`updateCarWashStatus`, `updateSalonBookingStatus`, `updateRestaurantTableStatus`, `updateRetailFulfillmentStatus`) to `offlineOp` objects.
    *   Expand `executeMutation` in `SyncContext.tsx` to process status changes sequentially.

### Task 2.3: Support Offline External Orders in Retail
*   **Target File**: [RetailOps.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/ops/RetailOps.tsx)
*   **Action**:
    *   Configure `offlineOp` on `createOnlineOrder` and `updateFulfillmentStatus` mutations.
    *   Wire these operations to the sync queue in `SyncContext.tsx`.

---

## 🛠️ Phase 3: Financial Calculations & Core Database Gaps
*Focus: Align checkout validations, cost tracking, and commissions with exact business constraints.*

### Task 3.1: Enforce Credit Limit Caps on Split Checkout
*   **Target File**: [CheckoutWizard.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/CheckoutWizard.tsx)
*   **Action**:
    *   Validate total split-payment credit allocations against the client-side calculated `creditWalletCap` prior to allowing the complete sale action.
    *   Render a warning label/restrict checkout confirmation if the credit wallet split portion exceeds the cap.

### Task 3.2: Capture Addon Modifier Supply Costs
*   **Target File**: [catalog.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/catalog.tsx)
*   **Action**:
    *   Modify the `addons` array typing and state hook to support `{ name: string; price: number; cost?: number }`.
    *   Update the addon submission function to capture `newAddonCost` and pass it properly to the backend.

### Task 3.3: Calculate Commissions Post-Discounts
*   **Target File**: [orders.ts](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/convex/orders.ts)
*   **Action**:
    *   Adjust the commission formula in the orders mutation resolver to calculate commission on the net selling price (factoring in loyalty discounts or coupons applied to the items) instead of pre-discount list prices.

---

## 🛠️ Phase 4: Offline UI/UX & Formatting Inconsistencies
*Focus: Enable offline viewing on secondary screens and fix visual inconsistencies.*

### Task 4.1: Offline Support on History Tab
*   **Target Files**: [history.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/history.tsx)
*   **Action**:
    *   Convert `useQuery(api.orders.list)` to `useOfflineQuery` with key fallback mapping.
    *   Wire the list to read cached history data when connection is lost.

### Task 4.2: Cache Customer Credit Transactions
*   **Target Files**: [index.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/index.tsx)
*   **Action**:
    *   Replace `useQuery(api.customerCreditTransactions.listForCustomer)` with `useOfflineQuery` in the Customer details screen, ensuring cashiers can review credit audit trails offline.

### Task 4.3: Fix Business Settings Commission Inputs
*   **Target File**: [business-settings.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/modals/business-settings.tsx)
*   **Action**:
    *   Remove the `R` currency symbol from the Commission Percentage input box, displaying only the percentage suffix `%`.

### Task 4.4: Show Margins in Product Catalog Drawer
*   **Target File**: [ProductCatalogSelector.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/ProductCatalogSelector.tsx)
*   **Action**:
    *   Display addon cost and estimated profit margins next to each item inside the selector drawer.

---

## 🛠️ Phase 5: Scale, Performance & Codebase Cleanup
*Focus: Clean up residue directories and optimize database fetches to support massive growth.*

### Task 5.1: Remove Boilerplate Example Directory
*   **Action**:
    *   Safely delete the dead folder `apps/mobile/example/` from the workspace to save build time and clear out stale files.

### Task 5.2: Replace Unbounded Scans (`.collect()`)
*   **Target Files**: All files in [convex/](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/convex/)
*   **Action**:
    *   Convert unbounded `.collect()` queries (like listing orders, customer lists, and expenses) to bounded collections using `.take(200)` or standard Convex paginated query helpers.
    *   Aligns backend performance directly with `convex/_generated/ai/guidelines.md`.
