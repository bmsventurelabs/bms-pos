# Phase-by-Phase Operations Flow Implementation Plan

This implementation plan details the step-by-step technical execution for modernizing the BMS POS mobile and backend architectures. It is adapted directly from the custom [ops_flow_plan.md](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/ops_flow_plan.md).

---

## Phase 1: Database Schema & Offline Sync Foundation

This phase establishes the backend data models and equips the offline sync manager to handle transactional data for the new Expenses system and dynamic metadata configurations.

### 1. Schema Upgrades (`convex/schema.ts`)
We will add new tables for the Expense ledger and enrich existing customer and organization tables to support dynamic order channels and saved delivery addresses.

* **`expenseCategories` Table**: Reusable expense headers configured per-tenant.
* **`expenses` Table**: Daily cash outlays recorded by cashiers.
* **`organisations` Table**: Add `orderChannels` field to support dynamic channel customization.
* **`customers` Table**: Add `addresses` field to cache and select delivery locations.

```typescript
// Additions to convex/schema.ts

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
  date: v.number(), // Timestamp of the outlay
  cashierId: v.id("users"),
  localCreatedAt: v.number(),
}).index("by_organisation", ["organisationId"])
  .index("by_category", ["categoryId"]),

// Updates to existing tables
organisations: defineTable({
  // ... existing fields ...
  orderChannels: v.optional(v.array(v.string())), //whatsapp, ecommerce, etc.
}),

customers: defineTable({
  // ... existing fields ...
  addresses: v.optional(v.array(v.string())), // Saved fulfillment locations
}),
```

### 2. Convex Mutation and Query Endpoints (`convex/expenses.ts` & `convex/organisations.ts`)
* **Create `convex/expenses.ts`**:
  * `listExpenses`: Read query taking `organisationId` and optional date/category filters.
  * `listCategories`: Read query returning active (non-archived) expense categories.
  * `createCategory`: Mutation inserting a new category.
  * `archiveCategory`: Mutation to soft-delete a category.
  * `createExpense`: Mutation inserting a recorded outlay.
  * `removeExpense`: Mutation to void a ledger entry.
* **Add Channel Config in `convex/organisations.ts`**:
  * `updateOrderChannels`: Mutation accepting `organisationId` and `channels: string[]` to save customized channels.

### 3. Sync Engine Integration (`apps/mobile/src/context/SyncContext.tsx`)
We must extend the offline synchronization queue to capture expenses and categories recorded in offline modes.

* **Extend `OfflineOp["type"]`**:
  ```typescript
  export interface OfflineOp {
    id: string;
    type: 
      | ...
      | "expense_create"
      | "category_create";
    mutationName: string;
    payload: any;
    localCreatedAt: number;
  }
  ```
* **Map mutations in `executeMutation` inside `SyncProvider`**:
  * Instantiate:
    ```typescript
    const createExpense = useMutation(api.expenses.createExpense);
    const createCategory = useMutation(api.expenses.createCategory);
    ```
  * Handle Cases:
    ```typescript
    case "expense_create":
      return createExpense(convexPayload);
    case "category_create":
      return createCategory(convexPayload);
    ```
* **Offline Caching & Hook support**:
  * Ensure `useOfflineMutation` is fully updated to capture local writes for `expenses` and `expenseCategories` when connection drops.

---

## Phase 2: Shared Interactive UI Components

To ensure visual consistency and eliminate duplicate codebase layers, we will build reusable components to encapsulate critical selection and entry tasks.

### A. Customer Search & Quick Registration (`CustomerSelector`)
* **File Location**: [CustomerSelector.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/CustomerSelector.tsx)
* **API Details**:
  ```typescript
  interface CustomerSelectorProps {
    selectedCustomerId?: string;
    onSelect: (customer: any) => void;
    placeholder?: string;
  }
  ```
* **Key Features**:
  * Dynamic customer lookup input with smooth suggestions.
  * Interactive secondary Action button: `UserPlus` icon opening an overlay Bottom-Sheet to instantly register a customer.
  * Integration with standard formatting helpers for phone numbers and local avatars.

### B. Catalog, Products & Modifier Selection (`ProductCatalogSelector`)
* **File Location**: [ProductCatalogSelector.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/ProductCatalogSelector.tsx)
* **API Details**:
  ```typescript
  interface ProductCatalogSelectorProps {
    onSelectItems: (items: SelectedItem[]) => void;
    activeItems: SelectedItem[];
  }
  ```
* **Key Features**:
  * Sleek search-integrated grid showing catalogs.
  * Integrated **`AddonSelector`** overlay component (a slide-up glassmorphic drawer displaying modifiers with positive price parsing e.g., `+R20`).
  * Micro-animations using `react-native-reanimated` for smooth checkbox scales and selection increments.

---

## Phase 3: Core Bottom Navigation & Routing Overhaul

In this phase, we update the navigation layout of the mobile app to set the Customers screen as the default landing route, hide the manual POS cart from the tabbar, and inject the new Expenses ledger screen.

```mermaid
graph TD;
  Root[App Layout / Tabs] --> L1[(tabs)/index.tsx - CUSTOMERS DEFAULT];
  Root --> L2[(tabs)/catalog.tsx - CATALOGUE];
  Root --> L3[(tabs)/operations.tsx - OPERATIONS CENTER];
  Root --> L4[(tabs)/expenses.tsx - NEW EXPENSES];
  Root --> L5[(tabs)/history.tsx - ORDER HISTORY];
  L3 -.-> POS[Standalone /pos.tsx - HIDDEN TAB];
```

### 1. File Re-organization
* **Backup & Relocate the old POS route**:
  * Move the contents of `apps/mobile/src/app/(tabs)/index.tsx` (the POS Calculator Cart screen) into a new file `apps/mobile/src/app/(tabs)/pos.tsx`.
* **Reassign index route to Customers**:
  * Move the contents of `apps/mobile/src/app/(tabs)/customers.tsx` to `apps/mobile/src/app/(tabs)/index.tsx`.
  * Delete/deprecate `apps/mobile/src/app/(tabs)/customers.tsx`.
* **Create Expenses route**:
  * Create `apps/mobile/src/app/(tabs)/expenses.tsx`.

### 2. Tab Bar Layout Configuration (`apps/mobile/src/app/(tabs)/_layout.tsx`)
Configure the `Tabs` navigator structure:

```typescript
export default function TabsLayout() {
  // ...
  return (
    <Tabs screenOptions={...}>
      <Tabs.Screen
        name="index" // Now represents default Customers Landing
        options={{
          title: "Customers",
          tabBarIcon: ({ color }) => <Users size={20} color={color} />
        }}
      />
      <Tabs.Screen
        name="catalog"
        options={{
          title: "Catalogue",
          tabBarIcon: ({ color }) => <Tag size={20} color={color} />
        }}
      />
      <Tabs.Screen
        name="operations" // Prominent elevated button
        options={{
          title: operationsTitle,
          tabBarLabel: () => null,
          tabBarIcon: ({ focused }) => (
            // Elevated neon circle markup
          )
        }}
      />
      <Tabs.Screen
        name="expenses" // Replacing old Customers tab
        options={{
          title: "Expenses",
          tabBarIcon: ({ color }) => <Coins size={20} color={color} />
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "History",
          tabBarIcon: ({ color }) => <Clock size={20} color={color} />
        }}
      />
      <Tabs.Screen
        name="pos" // Accessible programmatically via router.push("/pos")
        options={{
          href: null, // Hidden from navigation bar
        }}
      />
    </Tabs>
  );
}
```

### 3. Catalog Archive UI Tweaks (`apps/mobile/src/app/(tabs)/catalog.tsx`)
* Replace the long, screen-hogging "Show Archived" toggle button with a sleek `Archive` icon button (e.g. using Lucide's `Archive` or `ArchiveRestore`).
* Position it immediately to the right of the search input field.
* Style the background dynamically: when `showArchived` is active, apply `theme.primaryLight` background with `theme.primaryText` foreground, and a standard dark neutral style when inactive.

### 4. Consistent Topbar Implementation
Inject a standardized layout structure into the header of every main tab (`index.tsx`, `catalog.tsx`, `operations.tsx`, `expenses.tsx`, `history.tsx`, `pos.tsx`):

```
+-------------------------------------------------------------+
| [Header Action Button]               [Sync Status] [Settings] |
+-------------------------------------------------------------+
```
* **Left Item**: Contextual action (e.g., "Add Customer" in `index.tsx`, "Add Item" in `catalog.tsx`, "Add Expense" in `expenses.tsx`, "Clear Cart" in `pos.tsx`).
* **Right Sync Status**:
  * Monitors `offlineQueue` and `offlineOpsQueue` lengths.
  * Shows a spin animation during synchronization.
  * Shows a vibrant numeric counter badge if pending actions > 0.
  * Pressing triggers a manual forced sync `triggerManualSync()`.
* **Right Settings Icon**: Pressing routes the slide-out panel `/settings`.

---

## Phase 4: Expenses & Reusable Categories System

This phase implements the frontend user interface for recording operational costs offline-first.

### 1. Expenses View UI (`apps/mobile/src/app/(tabs)/expenses.tsx`)
* **Design & Theme**: Elegant deep charcoal backdrop with glassmorphic cards and bright colored currency highlights.
* **Layout Blocks**:
  * **Top Summary Card**: Real-time total expenses recorded for the current day or active filter range.
  * **Interactive Date Filter**: Quick toggle pills (Today, This Week, Custom) and category filter dropdown.
  * **Ledger List**: Interactive cards showing: Expense name, Cashier name, Category badge, Timestamp, and amount.
* **Sync Indicators**:
  * Display a grayed-out layout with a "Pending Sync" clock icon for locally queued expenses.
* **Void Action**: Swipe-to-delete or icon button triggering `removeExpense` with a confirmation popup.

### 2. "Add Expense" Overlay Modal
* Form fields:
  * **Amount Input**: Focused numeric field.
  * **Category Selector**: Dropdown showing active categories. Includes a "Create New Category" button.
  * **Description**: Text area for details (e.g., "Buying milk & cleaning detergents").
* **Category Creation Dialog**:
  * Simple popup form prompting for Category Name and Description, saving it via `category_create` offline op.

---

## Phase 5: Operations Dashboard & Multi-Step Workflows

This phase delivers the core operational updates, decluttering the screens and implementing custom workflows for each business profile.

### 1. Dashboard Redesign & Page De-Cluttering (`(tabs)/operations.tsx`)
* **UI Cleanliness**: Strip away all raw blocks of helper copy and secondary links. Move configuration actions to settings.
* **Reactive Action Naming**: Bind the left-aligned Topbar action button's title based on the active organisation's business type:
  * **Car Wash** -> **"Add Vehicle"**
  * **Salon** -> **"Add Booking"**
  * **Dining / Restaurant** -> **"Book Table"**
  * **Shop / Retail** -> **"Add Order"**
* **POS Routing**: Place a prominent sky blue button labeled **"POS"** on the right side of the Topbar (adjacent to sync). Clicking this button will push the router to `/(tabs)/pos` for manual transactions.

### 2. Retail Operations (Shop Ops) Overhaul
* **Stats Cards**: Render a **2x2 Grid** representing orders in process (Pending, Preparing, Ready, Completed). Keep layout borders transparent and flat with high visual clarity.
* **Order Channels Configuration**:
  * Add a section in `apps/mobile/src/app/settings.tsx` to add/remove custom order channels.
  * Persist the array to `organisations.orderChannels`.
  * Dynamically fetch these channels in `operations.tsx` to display active statistics and filter pills.
* **Multi-Step Checkout Wizard**:
  * When clicking "Add Order", trigger a beautiful fullscreen modal step-by-step assistant:
    1. **Step 1: Select Channel**: Tap grid of custom configured channels (e.g. WhatsApp, WooCommerce).
    2. **Step 2: Select Customer**: Interactive lookup using the reusable `CustomerSelector` (or create a customer inside it).
    3. **Step 3: Select Products**: Add items and modifiers using `ProductCatalogSelector`.
    4. **Step 4: Fulfillment Options**: Pickup date time vs. Delivery. If Delivery, present customer's saved address selection. Provide an option to add a new address via a text box, which is saved to `customers.addresses`.
    5. **Step 5: Review & Notes**: Final notes and details.
    6. **Completion**: Click "Complete with Payment" which pushes the cart to the global `CheckoutWizard` context, opening the checkout payment screen to complete EFT, Cash, Card, or Split options.

### 3. Salon Operations Optimization
* **Customer & Service Pickers**: Integrate `CustomerSelector` and `ProductCatalogSelector` for booking forms.
* **30-Min Schedule Intervals**:
  * Format the timetable with standard 30-minute intervals (e.g., 08:00, 08:30, 09:00).
  * Update scheduling layout so that if a booked service has a duration longer than 30 minutes, the visual block spans multiple 30-min slots accordingly on the scheduler dashboard.

### 4. Dining Operations Optimization
* **Table Selector**: Retain physical dining layout selection.
* **Visual Menu Selector**: Use `ProductCatalogSelector` for table menu additions with live addon modification.
* **Takeaway Support**:
  * Implement a dedicated "Takeaway Queue" container beside the tables grid.
  * Allows registering orders and taking direct POS payments without assigning a customer to a physical table.

---

## Phase 6: Quality Assurance & Verification

A robust checklist to ensure schema, sync mechanics, and user interactions perform flawlessly.

### 1. Automated Validation Tests
* Run Convex schema tests (`npm run test` or package-level reconciliation tests) to confirm new fields and indices map perfectly.
* Verify offline queues and translation keys in `apps/mobile/scripts/test-offline-sync.js` to ensure generated IDs resolve cleanly for new expenses.

### 2. Manual Verification Matrix

| Flow | Action under Test | Expected Behavior | Status |
| :--- | :--- | :--- | :--- |
| **Sync Status** | Toggle Airplane Mode; queue 2 Expenses. Toggle Wi-Fi. | Topbar badge displays `2` in red; turns to `0` upon reconnection with success Toast. | Pending |
| **Tab Transition** | Boot POS app. | Automatically loads the default landing screen (Customers) instead of raw POS checkout. | Pending |
| **POS Routing** | Press "POS" from Operations. | Seamless transition to POS screen; clearing cart doesn't break history stack. | Pending |
| **Retail Wizard** | Complete a multi-step WhatsApp Order. | Successfully prompts address selection, inputs custom addons, and opens Payment Wizard. | Pending |
| **30-Min Bookings** | Book a 60-min service. | Timetable accurately blocks two consecutive 30-min slots. | Pending |
| **Channels Config** | Add "Shopify" channel in Settings. | Operational dashboard dynamically adds "Shopify" stats pill. | Pending |
