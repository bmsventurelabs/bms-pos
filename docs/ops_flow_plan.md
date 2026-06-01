# Modernization & Operations Flow Optimization Plan

This custom design and implementation plan details the architectural blueprint for upgrading the BMS POS application. The enhancements focus on interactive operations flows, consistent topbar navigation, a new Expenses tracking system, reusable product/service addon components, and advanced multi-step workflows for Retail, Salon, and Dining operations.

---

## 1. Reusable Checkout & Operations Components
To eliminate duplicate code, ensure UI consistency, and create a highly premium, responsive experience, we will extract key interactive workflows from our checkout design into standalone reusable components that are shared across all pages, workflows, and operations:

### A. Customer Selector & Quick-Add Component (`CustomerSelector`)
* **Purpose**: Provide a unified, instant customer lookup and on-the-fly registration.
* **Design & Aesthetics**:
  * Extracted directly from the checkout search & registration layout.
  * Compact, clean search bar with a quick `UserPlus` icon action immediately adjacent.
  * Displays search results using the high-fidelity list card pattern (similar to order history/customers list).
  * Triggers a fast modal form (Bottom-Sheet or Glassmorphism dialog) to register new customers without leaving the current wizard screen.
* **Component Location**: `apps/mobile/src/components/CustomerSelector.tsx`

### B. Product & Addon Selector Component (`ProductCatalogSelector`)
* **Purpose**: Integrate item catalogue browsing, live product searching, and custom modifier/addon selections in one place.
* **Design & Aesthetics**:
  * Extracted from the main checkout cart catalog selection.
  * Layered card catalog browsing and quick search, responsive and keyboard-aware.
  * Houses the integrated **`AddonSelector`** which presents modifier packages (e.g., "Add Cheese", "30-min Extra Buffing") using semi-transparent blur-backed glassmorphic bottom sheets.
  * **Micro-Animations**: Smooth scale transitions when toggling modifiers using `react-native-reanimated`.
  * **State Management**:
    * Receives selected items/addons and exposes callbacks for additions/removals.
    * Dynamically parses price additions (e.g., `+R20`) using the standard parser and calculates total values in real-time.
* **Component Location**: `apps/mobile/src/components/ProductCatalogSelector.tsx`

---

## 2. Catalog Search & Archive Experience
* **Search Bar Optimization**: The long "Show Archived" / "Archived" button in the catalog topbar takes up valuable vertical and horizontal real estate. 
* **Refinement**: We will place a sleek `Archive` icon button directly to the right of the search input text field (inside or immediately adjacent to the search card).
* **Visual Cue**: When `showArchived` is active, the button background turns to `theme.primaryLight` with a `theme.primaryText` colored icon, providing clear and vibrant feedback.

---

## 3. Core Bottom Navigation & Routing Overhaul
The navigation hierarchy is updated to reflect customer-first operations and introduce operational cost tracking.

### New Bottom Navigation Structure
1. **Customers Screen (`(tabs)/index.tsx`)**: Replaces the POS screen as the default landing route, allowing immediate check-in and lookup of client history.
2. **Catalogue Screen (`(tabs)/catalog.tsx`)**: Unchanged location.
3. **Operations Screen (`(tabs)/operations.tsx`)**: Central elevated primary dashboard button.
4. **Expenses Screen (`(tabs)/expenses.tsx`)**: A new tab replacing the old customer tab, allowing instant recording of cash outlays.
5. **History Screen (`(tabs)/history.tsx`)**: Unchanged location.

### POS Access Transition
* We remove POS (`pos.tsx`) from the bottom tab navigation bar (`href: null` in layout options).
* **OPS Screen Access**: A dedicated high-priority button named **"POS"** is placed in the topbar of the operations screen (`operations.tsx`). Pressing this button immediately routes the cashier to `/pos` for manual or customized sales creation.

---

## 4. Expenses & Reusable Categories System
We will design a comprehensive, offline-ready expense ledger allowing tenants to manage outlays (utilities, salaries, stock, rent) with reusable categories.

### Backend Architecture (`convex/schema.ts` & `convex/expenses.ts`)

```typescript
// Proposed updates to convex/schema.ts
expenseCategories: defineTable({
  organisationId: v.id("organisations"),
  name: v.string(), // e.g. "Rent", "Utilities", "Inventory", "Salaries"
  description: v.optional(v.string()),
  archived: v.optional(v.boolean()),
}).index("by_organisation", ["organisationId"]),

expenses: defineTable({
  organisationId: v.id("organisations"),
  categoryId: v.id("expenseCategories"),
  amount: v.number(),
  description: v.string(),
  date: v.number(), // Timestamp of expense
  cashierId: v.id("users"),
  localCreatedAt: v.number(),
}).index("by_organisation", ["organisationId"])
  .index("by_category", ["categoryId"]),
```

### Convex API Endpoints (`convex/expenses.ts`)
* `listExpenses`: Read query listing expenses with filtering by date range, category, and cashier.
* `listCategories`: Read query listing reusable categories.
* `createCategory` & `archiveCategory`: Category configuration endpoints.
* `createExpense`: Mutation creating a new expense.
* `removeExpense`: Mutation to delete/void an expense.

### Offline & Sync Support
* Extend `OfflineOp` in `SyncContext.tsx` to handle `"expense_create"` and `"category_create"`.
* Implement local cache fallbacks in the mobile app using `useOfflineQuery` and `useOfflineMutation`.

---

## 5. Consistent Topbar Design System
Every tab and primary screen will share a unified layout format to simplify user interactions.

```
+-------------------------------------------------------------+
| [Page Action Button]                 [Sync Status] [Settings] |
+-------------------------------------------------------------+
```

### Elements
1. **Page-Specific Action Button (Left-aligned or dominant Left)**:
   * *POS*: Clear Cart or Loyalty toggle
   * *Catalogue*: "Add Item" button
   * *Operations*: "Add Vehicle" / "Add Order" / "Add Booking" depending on business type
   * *Customers*: "Add Customer" button
   * *Expenses*: "Add Expense" button
2. **Sync Status Button Icon (Right-aligned)**:
   * Shows rotating animation during sync operations.
   * Shows a small indicator badge if there are pending offline transactions in `offlineQueue` or `offlineOpsQueue`.
   * Pressing triggers a manual sync (`triggerManualSync()`).
3. **Settings Cog Button Icon (Right-aligned)**:
   * Solid visual button that opens the slide-in `/settings` panel directly from any page.

---

## 6. Operations Dashboard Redesign & Page De-Cluttering
* **Uncluttering**: Remove the large descriptive text blocks, generic helper titles, and secondary action buttons from the screen body. Keep the UI clean, content-focused, and card-based.
* **Renaming Actions**: Renaming the action buttons in the topbar reactively based on the active organisation's business type:
  * **Car Wash**: Header action is **"Add Vehicle"**.
  * **Salon**: Header action is **"Add Booking"**.
  * **Restaurant / Dining**: Header action is **"Book Table"** or **"Add Order"**.
  * **Retail / Shop**: Header action is **"Add Order"**.

---

## 7. Shop Ops (Retail) Layout Optimization
* **Stats Cards Grid**: Transform stats cards (Pending, Preparing, Ready, Completed) from a single list/carousel into a highly scannable **2x2 Grid** with zero unnecessary dividers between stats and channels.
* **Manageable Order Channels**: 
  * Right now channels are statically defined in code (`whatsapp`, `ecommerce`, `marketplace`).
  * We will add an Order Channels configuration section to Settings.
  * Save configured channels to the active organisation's record or in a dedicated `channels` database table.
  * Re-populate the operational stats filter pills dynamically from these configured channels.
* **Top Bar Addition**: Simply **"Add Order"** replaces all complex labels.

---

## 8. Multi-Step Operations Flows

### Retail Operations Workflow (Multi-Step Wizard)
```mermaid
graph TD;
  A[Step 1: Select Channel] --> B[Step 2: Select/Add Customer];
  B --> C[Step 3: Select Products & Addons];
  C --> D[Step 4: Fulfillment Options];
  D --> E[Step 5: Review & Notes];
  E --> F[Payment Step of Checkout];
```

1. **Step 1: Select Channel**: Display configured order sources (e.g. WhatsApp, WooCommerce, Shopify) in a visual grid with elegant matching icons.
2. **Step 2: Customer Selection**: Interactive search and selection utilizing the new reusable **`CustomerSelector`** component. Cashiers can easily search or press the `UserPlus` button to register a new customer in an overlay popup.
3. **Step 3: Cart / Catalog Integration**: Select product items and their modifiers using the new reusable **`ProductCatalogSelector`** component (with built-in **`AddonSelector`** bottom sheets), displaying real-time total updates.
4. **Step 4: Fulfillment Options (Pickup vs Delivery Tab)**:
   * **Pickup Tab**: Basic info regarding scheduled pickup time.
   * **Delivery Tab**: Address picker showing customer's saved addresses. Includes a button to add a new address via a multiline popup input. Address is saved directly to the customer database record so it can be reused for subsequent orders.
5. **Step 5: Review & Notes**: Final notes, discount entry.
6. **Completion**: Instead of bypassing checkout or marking as complete directly, the "Complete with Payment" action (with a Card/Cash icon) transitions the flow directly to the payment step of the `CheckoutWizard` to process Card, Cash, EFT, Split Payments, or Loyalty Credits.

### Salon Operations Workflow
* **Customer Selection**: Standardized step utilizing the reusable **`CustomerSelector`** component.
* **Product/Service & Reusable Addons Selection**: Integrated service and modifier selection utilizing the reusable **`ProductCatalogSelector`** component.
* **30-Min Timetable Slots**:
  * Broken down into 30-minute intervals (e.g., 09:00, 09:30, 10:00).
  * If a booked service has a duration greater than 30 minutes, the booking element dynamically spans/stretches across multiple slot blocks on the scheduler view and timetable graph for visual precision.

### Dining Operations Workflow
1. **Step 1: Customer Selection**: Standardized step utilizing the reusable **`CustomerSelector`** component.
2. **Step 2: Menu Selection**: Beautiful visual menu item selection utilizing the reusable **`ProductCatalogSelector`** component (supporting custom addons like "Add Cheese (+R10)", "Extra Patty (+R25)").
3. **Takeaway Support**: 
  * Provision a specialized "Takeaway Queue" section.
  * Allows ordering and payments without assigning orders to a physical dining table.

---

## 9. Verification & Quality Assurance Plan

### Automated Testing
* **Schema Validation**: Verify new `expenses`, `expenseCategories`, and `channels` tables using standard Convex type checks and validation rules.
* **Sync Integrity**: Verify offline expense queuing and replay sequences inside `SyncContext` by running mock connection toggles.

### Manual Verification
* **Multi-Step Checkout Flow**: Run end-to-end multi-step flows on Retail, Salon, and Dining setups. Verify that clicking "Complete with Payment" safely opens the Payment screen in `CheckoutWizard` with the cart fully loaded.
* **Offline Resilience**: Turn off network capabilities, log an expense or add a custom channel, then turn network back on and verify that the sync status button badge increments and resolves cleanly.
