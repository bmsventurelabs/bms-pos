# BMS Mobile POS (Point of Sale) System
## Revised Technical & Design Master Plan

This document outlines the master design plan for **BMS Mobile POS**, a premium, offline-first, multi-tenant mobile point-of-sale system tailored for informal and small businesses in South Africa (spaza shops, salons, car washes, and home-based micro-enterprises).

---

## 1. Architecture & Design System

The app leverages the existing premium components in `apps/mobile/src/components/ui/` (Avatar, BottomSheet, Button, Card, CheckboxCard, Input, Toast, Tabs, theme, etc.) and adheres to **rich, vibrant mobile aesthetics** optimized for sub-Saharan mobile devices (supporting lower-end screens via fast rendering and adaptive layouts).

### Color Palette (South African Harmony)
*   **Primary (BMS Purple-Blue)**: Royal purple gradient (`#6366F1` to `#4F46E5`) representing professionalism and tech enablement.
*   **Secondary (Gold/Amber)**: Sunburst gold (`#F59E0B`) for loyalty, success badges, and high-tier products.
*   **Accents**: Warm emerald green (`#10B981`) for successful checkouts, and light amber/rose for warning/error notifications.
*   **Dark & Glassmorphic Details**: True dark-mode backing using high-contrast surfaces (`#0F172A`) for high sunlight readability on mobile devices.

### Typography
*   Clean, highly readable sans-serif font system (Outfit or Inter) utilizing the responsive size scaling in `src/components/ui/theme.ts`.

---

## 2. Offline-First Sync Engine (powered by expo-sqlite)

Micro-businesses in South African townships and rural areas face frequent connectivity challenges (load shedding, spotty mobile networks, high data costs). The app **must continue working 100% offline** for sales registering, bookings, queue status updates, and catalog browsing.

```mermaid
graph TD
    A[User Tap Product / Add to Cart] --> B[Perform Local Checkout]
    B --> C{Network Connected?}
    C -- Yes --> D[Execute Convex Mutation]
    C -- No --> E[Write Order to local SQLite DB]
    E --> F[Write to SQLite Outbox Transaction Queue]
    G[NetInfo / Online Restored] --> H[Fetch SQLite Outbox Queue]
    H --> I[Execute Transactions on Convex Backend]
    I --> J[Clear Outbox & Update Local DB Caches]
```

### Sync Strategy
1.  **Local SQLite Cache**: Use `expo-sqlite` to store and query local tables:
    *   `products` and `services` (Catalogue)
    *   `customers` list
    *   `bays`, `washers`, and active `car wash queue`
    *   `bookings` and `restaurant tables`
    *   `offline_orders` (Outbox queue of unregistered sales with chronological local timestamps)
2.  **State Management**:
    *   Use a custom `SyncProvider` containing an `isOnline` status listener powered by Expo's connection state or a simple server-ping check.
    *   A custom React Hook (`useOfflineMutation`) that checks connection. If offline, it inserts the transaction into the local SQLite `offline_orders` queue and triggers a local state update, keeping the UI fast and responsive.
3.  **Conflict Resolution**:
    *   **Orders**: Chronological order queue. Server automatically aggregates matching sequences on sync.
    *   **Inventory/Stock**: Last-write-wins (LWW) based on local timestamps, or server-side math decrement checks to prevent negative stock numbers.

---

## 3. POS Checkout & Transaction Flow

A streamlined, three-tap sales layout specifically built for quick operations.

*   **Direct Product Tapping**: There is **no "Add to Cart" button** on the products list. Tapping a product card immediately increments its quantity in the cart. Double-tapping or long-pressing opens modifiers/addons.
*   **Checkout Completion Action**: The primary action button at the bottom of the cart registers the transaction as a **"Complete Order"** operation.

### Multi-Step Checkout Flow (Simple Modal Wizard)
*   **Step 1: Customer Selection**
    *   Interactive lookup list featuring instant typing search.
    *   **Add Customer Button**: Launches a sliding card modal with name, phone number, and loyalty enrollment.
    *   *Option to bypass* (Anonymous Cash Customer).
*   **Step 2: Payment Method & Change Calculator**
    *   Selectable payment chips: `Cash`, `Card`, `EFT`, or `Loyalty Points`.
    *   If **Cash**: Numerical quick-pad showing common South African Rand bills (R50, R100, R200) for fast input, calculating the change in real-time.
*   **Step 3: Receipt Dispatch**
    *   **Direct Whatsapp Dispatch**: Triggers native sharing/deep link (`whatsapp://send?phone=27...&text=...`) containing a beautifully formatted text receipt.
    *   **Email Receipt**: Triggers Convex backend function (resend/email integration) to mail a clean receipt.
    *   **Local PDF**: Option to export or trigger standard bluetooth printing on informal thermal printers (58mm/80mm format).

---

## 4. Industry-Specific Workflows (Business Operations)

Based on the `businessType` stored in the active organisation, the secondary page changes layout to support specific business operations.

### A. Car Wash Bay Manager
*   **Status Board**: Simplified Kanban boards tracking 4 statuses:
    1.  `In Queue` (Cars Checked-In with license plate, make, color, and selected wash package).
    2.  `In Progress` (Assigned to specific Washing Bay and Washer/Staff).
    3.  `Completed` (Washed and ready for inspection).
    4.  `Collected` (Paid, collected, and removed from active queue).
*   **Bays & Washers Settings**: Modal pages to add/remove active washing bays (e.g., Bay 1, Bay 2) and staff washers (to calculate performance-based commissions).

### B. Salon Booking Manager (Filterable by Staff)
*   **Timeline / Grid Calendar**: Displays bookings by hour/day.
*   **Staff/Stylist Filter**: A horizontal scrolling pill navigation bar at the top of the calendar showing stylist avatars. Selecting a stylist filters the calendar to show *only* bookings assigned to them (e.g., "All Stylists", "Jane Smith", "John Doe").
*   **Resource/Stylist Allocation**: Allows booking of specific salon chairs or specific beauty experts/stylists, automatically showing availability windows.
*   **Interactive Booking**: Quick booking form allowing entry of customer name, phone, service, price, and stylist.

### C. Restaurant Table Manager
*   **Table Grid**: Shows real-time statuses of dining tables (e.g. `Free` (Green), `Occupied` (Blue), `Pending Bill` (Amber), `Needs Cleaning` (Red)).
*   **Active Table Tabs**: Waiter selects Table 3 ➡️ adds draft drinks/food to tab ➡️ clicks "Send to Kitchen" (registers order status) ➡️ adds more later ➡️ checkouts table at the end of the meal.

### D. Retail Orders Queue
*   A simpler system for typical retail/spaza businesses tracking order fulfillment.
*   Shows active orders, picked orders, shipped/delivered, and paid status.

---

## 5. Commission Engine (Flexible Staff Incentives)

To incentivize workers and stylists in South African informal businesses, a built-in **Commission Engine** computes performance earnings.

### Configuration Hierarchy
1.  **Global Switch (Business Level)**: 
    *   Set inside `Business Settings` modal.
    *   Toggle `commissionEnabled: boolean`.
    *   Define `globalCommissionRate: number` (default percentage of service/product value, e.g., 20%).
2.  **Staff Switch (Individual Employee Level)**:
    *   Set inside `Team Management` modal on a per-staff profile basis.
    *   Toggle `commissionEnabled: boolean` (allows disabling commission for salaried managers while keeping it on for stylists/washers).
    *   Define custom `commissionRate: number` (e.g., Jane gets 30%, while a junior washer gets 15%, overriding the global rate).

### Execution Flow
*   When a sale is recorded (e.g., "Car Wash Combo" assigned to washer "Sipho", or "Hair Extension" performed by stylist "Lerato"):
    *   The system checks if commission is enabled globally and for that specific employee.
    *   Computes earnings: $\text{Commission Earned} = \text{Item Price} \times \text{Staff Commission Rate \%}$.
    *   Stores commission entries linked to the order item.
    *   Provides quick analytics reports for weekly payout calculations.

---

## 6. Catalogue, Stock, & Addon Management

A detailed, hierarchical stock system designed to maximize margins and easily track micro-business profitability.

### Key Data Fields
*   `type`: "product" (stock-controlled) or "service" (no physical stock bounds).
*   `cost`: Purchase/production cost (essential for margin calculation).
*   `price`: Retail selling price.
*   `profit` & `margin`: Automatically calculated fields displayed during creation:
    $$\text{Margin \%} = \frac{\text{Price} - \text{Cost}}{\text{Price}} \times 100$$

### Complex Catalogue Features
1.  **Addons & Modifiers**:
    *   Linked modifiers that can be added to standard items.
    *   Examples: Car Wash: "Add Interior Wax (+R50)", Salon: "Add Head Massage (+R100)", Restaurant: "Add Extra Cheese (+R15)".
2.  **Product Bundles**:
    *   Combines products and services into a discounted package.
    *   Example: "Tuesday Special: Haircut + Beard Trim + Shampoo (R180 instead of R220)".
3.  **Low Stock Alerts**:
    *   Warning badge when `qtyAvailable` drops below a customizable threshold (e.g., less than 5 items left).

---

## 7. Loyalty & Customer Management

A multi-tenant loyalty module designed to build returning customer bases.

### Loyalty Archetypes
*   **Points Program**: R1 spent = 1 Point. Set redemption ratios (e.g., 100 points = R10 discount).
*   **Stamp Program**: Ideal for car washes and coffee shops (e.g., Buy 9 washes, get the 10th free). Shows a visual stamp card with checkmark icons.
*   **Cashback Program**: X% of the transaction amount gets credited back to the customer's local credit balance, which can be spent during future visits.

### Customer Management Dashboard
*   **Profile Card**: Shows name, phone number, loyalty tier, lifetime value (LTV), and transaction history.
*   **South African Customer Credits ("Book" Accounts)**: Allows businesses to let trusted customers buy on credit (informal tabs). Tracks credit balance, payments, and outstanding balances.

---

## 8. Navigation, Multi-Tenancy, & Drawer Interfaces

The navigation utilizes standard Expo Router tabs and drawers to offer a clean, robust, and intuitive experience.

### Side Drawer Menu Structure
The slide-out drawer has been organized with a refined structural list taking the user directly to configured lists, settings, or overlay modals:

1.  **Switchers**:
    *   A beautifully styled, clickable grid listing all organisations/companies the user belongs to, enabling instantaneous multi-tenant context switching.
2.  **My Profile**:
    *   Personal user profile information (Name, Avatar photo, Email, Phone number).
3.  **My Credentials**:
    *   Security settings, PIN/Password configurations, Phone Number verification checks.
4.  **My Preferences**:
    *   Light/Dark mode selectors, language settings, currency rendering formats.
5.  **Business Settings**:
    *   Modal to update company name, currency symbol, address, invoice prefixes, and the **Global Commission Toggle & Rate**.
6.  **Customers**:
    *   CRM modal allowing quick search, profile additions, and South African "book account" credits tracking.
7.  **Loyalty**:
    *   Configure Points ratios, Stamp Card goals, or Cashback default percentages.
8.  **Team**:
    *   Manage staff listings, add cashiers or technicians, and configure **Individual Staff Commission Switches & Rates**.

---

## 9. Revised Database Schema (Convex additions)

```typescript
// Proposed additions to convex/schema.ts

export default defineSchema({
  // ... existing users, organisations, members, invitations, products ...

  // 1. Updated Organisation Settings (Commission Engine)
  organisations: defineTable({
    name: v.string(),
    logoUrl: v.optional(v.string()),
    createdBy: v.id("users"),
    businessType: v.optional(v.union(v.literal("car wash"), v.literal("salon"), v.literal("retail"), v.literal("restaurant"))),
    currency: v.optional(v.string()),
    loyaltyType: v.optional(v.union(v.literal("points"), v.literal("stamps"), v.literal("cashback"))),
    loyaltyRewards: v.optional(
      v.array(
        v.object({
          name: v.string(),
          requirement: v.number(),
          rewardValue: v.optional(v.number()),
        })
      )
    ),
    // Commission Engine additions
    commissionEnabled: v.optional(v.boolean()),
    globalCommissionRate: v.optional(v.number()), // Percentage, e.g., 20
  }),

  // 2. Updated Members / Team (with Individual Commissions)
  members: defineTable({
    organisationId: v.id("organisations"),
    userId: v.id("users"),
    role: v.string(), // "owner" | "admin" | "cashier" | "member"
    // Commission Engine staff toggles
    commissionEnabled: v.optional(v.boolean()),
    commissionRate: v.optional(v.number()), // Overrides global commission rate
  })
    .index("by_user_id", ["userId"])
    .index("by_organisation_id", ["organisationId"])
    .index("by_organisation_id_and_user_id", ["organisationId", "userId"]),

  // 3. Customer Table
  customers: defineTable({
    organisationId: v.id("organisations"),
    name: v.string(),
    phone: v.string(), // Normalized E.164 South African format
    email: v.optional(v.string()),
    loyaltyPoints: v.optional(v.number()),
    loyaltyStamps: v.optional(v.number()),
    cashbackBalance: v.optional(v.number()),
    creditLimit: v.optional(v.number()),
    creditBalance: v.optional(v.number()),
  })
    .index("by_organisation_id", ["organisationId"])
    .index("by_organisation_id_and_phone", ["organisationId", "phone"]),

  // 4. Orders / Transactions (Syncable)
  orders: defineTable({
    organisationId: v.id("organisations"),
    customerId: v.optional(v.id("customers")),
    cashierId: v.id("users"),
    items: v.array(
      v.object({
        productId: v.id("products"),
        name: v.string(),
        qty: v.number(),
        price: v.number(),
        cost: v.optional(v.number()),
        staffId: v.optional(v.id("users")), // Assigned stylist/washer who performed service
        commissionEarned: v.optional(v.number()), // Computed Rand commission value
        selectedAddons: v.optional(
          v.array(
            v.object({
              addonId: v.id("products"),
              name: v.string(),
              price: v.number(),
            })
          )
        ),
      })
    ),
    subtotal: v.number(),
    discount: v.number(),
    total: v.number(),
    paymentMethod: v.union(v.literal("cash"), v.literal("card"), v.literal("eft"), v.literal("loyalty")),
    amountPaid: v.number(),
    changeGiven: v.number(),
    status: v.string(), // "paid" | "refunded"
    localCreatedAt: v.number(), // Local SQLite timestamp
  })
    .index("by_organisation_id", ["organisationId"])
    .index("by_organisation_id_and_customer_id", ["organisationId", "customerId"]),

  // 5. Car Wash Queue & Bays
  carWashQueue: defineTable({
    organisationId: v.id("organisations"),
    vehiclePlate: v.string(),
    vehicleModel: v.string(),
    productId: v.id("products"),
    bayId: v.optional(v.id("carWashBays")),
    washerId: v.optional(v.id("users")),
    status: v.union(v.literal("queue"), v.literal("progress"), v.literal("completed"), v.literal("collected")),
    orderId: v.optional(v.id("orders")),
  })
    .index("by_organisation_id", ["organisationId"])
    .index("by_organisation_id_and_status", ["organisationId", "status"]),

  carWashBays: defineTable({
    organisationId: v.id("organisations"),
    name: v.string(),
    status: v.string(),
  }).index("by_organisation_id", ["organisationId"]),

  // 6. Salon Bookings
  salonBookings: defineTable({
    organisationId: v.id("organisations"),
    customerId: v.id("customers"),
    productId: v.id("products"),
    stylistId: v.id("users"),
    bookingTime: v.number(),
    durationMinutes: v.number(),
    status: v.union(v.literal("scheduled"), v.literal("in_progress"), v.literal("completed"), v.literal("cancelled")),
    notes: v.optional(v.string()),
    orderId: v.optional(v.id("orders")),
  })
    .index("by_organisation_id", ["organisationId"])
    .index("by_organisation_id_and_time", ["organisationId", "bookingTime"]),

  // 7. Restaurant Tables
  restaurantTables: defineTable({
    organisationId: v.id("organisations"),
    name: v.string(),
    status: v.union(v.literal("free"), v.literal("occupied"), v.literal("dirty"), v.literal("billing")),
    activeOrderId: v.optional(v.id("orders")),
  }).index("by_organisation_id", ["organisationId"]),
});
```
