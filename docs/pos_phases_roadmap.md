# BMS Mobile POS Page-by-Page Building Roadmap
## Granular Step-by-Step Implementation & Verification Guide

This document is your step-by-step master recipe for building the **BMS Mobile Point of Sale (POS)** features. It breaks down the entire application architecture into **15 highly detailed, page-by-page builds** so that you can develop, review, and verify one screen at a time.

Each build contains specific file paths, UI/UX premium design guidelines (using our established design tokens in `src/components/ui/theme.ts`), Convex backend implementations, offline SQLite support rules, and robust developer testing recipes.

---

## Navigation & Core Foundation

### Build 1: Convex Schema Additions & Data Seeding
*   **Target File**: `convex/schema.ts`
*   **Focus**: Establishing the multi-tenant database models to support customers, transactions, vertical operating workflows (Car Wash, Salon, Restaurant), and staff commission metadata.
*   **Database Schema Additions**:
    *   `organisations`: Add `commissionEnabled` (boolean) and `globalCommissionRate` (number, representing percentage).
    *   `members`: Add `commissionEnabled` (boolean) and `commissionRate` (number, staff-specific override percentage).
    *   `customers` Table: `organisationId`, `name`, `phone` (E.164), `email`, `loyaltyPoints`, `loyaltyStamps`, `cashbackBalance`, `creditLimit`, `creditBalance`.
    *   `orders` Table: `organisationId`, `customerId`, `cashierId`, `items` (array of items with `productId`, `name`, `qty`, `price`, `cost`, `staffId` (stylist/washer who performed service), `commissionEarned`, `selectedAddons`), `subtotal`, `discount`, `total`, `paymentMethod` ("cash" | "card" | "eft" | "loyalty"), `amountPaid`, `changeGiven`, `status` ("paid" | "refunded"), `localCreatedAt` (timestamp).
    *   `carWashQueue` Table: `organisationId`, `vehiclePlate`, `vehicleModel`, `productId`, `bayId`, `washerId`, `status` ("queue" | "progress" | "completed" | "collected"), `orderId`.
    *   `carWashBays` Table: `organisationId`, `name`, `status`.
    *   `salonBookings` Table: `organisationId`, `customerId`, `productId`, `stylistId`, `bookingTime`, `durationMinutes`, `status`, `notes`, `orderId`.
    *   `restaurantTables` Table: `organisationId`, `name`, `status` ("free" | "occupied" | "dirty" | "billing"), `activeOrderId`.
*   **Developer Action Steps**:
    1.  Modify `convex/schema.ts` to include the schema updates.
    2.  Create a seeding function `convex/seed.ts` containing default mock products (e.g., "Haircut", "Full Wash", "Spaza Bread"), mock washers, stylists, bays, and test customers.
*   **Testable Verification Recipe**:
    *   **Step 1**: Run the Convex dev server (`npx convex dev`) and confirm the schema generates and registers with the Convex cloud backend with zero validation warnings.
    *   **Step 2**: Execute a terminal seed command (or run a Convex script runner) to seed mock data.
    *   **Step 3**: Verify on your online Convex Dashboard that the `customers`, `products`, `carWashBays`, and updated `organisations` documents are successfully populated.

---

### Build 2: Navigation Foundation & Shell
*   **Target Files**:
    *   [NEW] `apps/mobile/src/app/(tabs)/_layout.tsx`
    *   [NEW] `apps/mobile/src/app/(tabs)/index.tsx` (POS Home)
    *   [NEW] `apps/mobile/src/app/(tabs)/operations.tsx` (Operational boards)
    *   [NEW] `apps/mobile/src/app/(tabs)/catalog.tsx` (Catalogue and Stock)
    *   [NEW] `apps/mobile/src/app/(tabs)/history.tsx` (Sales & Payouts history)
*   **Focus**: Establishing the premium, responsive tab layout featuring bottom navigation and active screen setups.
*   **UI & Aesthetic Specifications**:
    *   Use standard Tab navigation configured with `@expo/vector-icons` (using `Ionicons` for visual clarity: `cart-outline`, `business-outline`, `list-outline`, `receipt-outline`).
    *   Active tabs styled with a modern glowing gradient line underneath the icon using our theme primary color (`#6366F1`) and passive tabs in medium-gray.
    *   Vibrant dark surface styling background (`#0F172A`) for optimal daylight readability.
*   **Developer Action Steps**:
    1.  Create `apps/mobile/src/app/(tabs)/_layout.tsx` using `Tabs` from `expo-router`. Set dynamic tab-bar transitions.
    2.  Write base mock structural screens for the 4 core pathways to prevent load crashes.
*   **Testable Verification Recipe**:
    *   **Step 1**: Open the app inside the iOS or Android simulator. Verify the bottom tab navigation is fully visible.
    *   **Step 2**: Click through all four bottom tabs. Ensure the screens transition fluidly without any white-screen flashes, visual jitter, or page load errors.

---

### Build 3: Side Drawer Navigation Overlay
*   **Target Files**:
    *   [NEW] `apps/mobile/src/components/SidebarDrawer.tsx`
    *   [MODIFY] `apps/mobile/src/app/_layout.tsx`
*   **Focus**: A slide-out navigation panel providing secondary paths, user profiles, and active business switches.
*   **UI & Aesthetic Specifications**:
    *   A drawer panel that slides open from the left side of the screen using `react-native-gesture-handler` and `reanimated` for 60fps responsiveness.
    *   **Header Section**: Renders the logged-in user profile, displaying their custom circular initials avatar (using `Avatar.tsx`) and an active organization badge (e.g. "Spaza Shop - Pretoria").
    *   **List Item Roster**: Includes exactly 8 vertical items in a scrollable list (using `ListGroup.tsx` or similar):
        1. **Switchers** (Modal trigger for changing tenant organizations)
        2. **My Profile** (Personal user metadata)
        3. **My Credentials** (PIN security changes)
        4. **My Preferences** (Theme toggles & regional formats)
        5. **Business Settings** (Company parameters & commission switches)
        6. **Customers** (CRM database & South African book credit logs)
        7. **Loyalty** (Rules settings for point rewards/stamps)
        8. **Team** (Staff roster list & individual employee commission rates)
*   **Developer Action Steps**:
    1.  Build `SidebarDrawer.tsx` to handle side sliding gestures, styling, and navigation links.
    2.  Add a top-left hamburger icon button to the navigation bars of our bottom tab screens that triggers `SidebarDrawer` to slide open.
*   **Testable Verification Recipe**:
    *   **Step 1**: Tap the hamburger icon button on the POS index page. Verify the `SidebarDrawer` slides out smoothly.
    *   **Step 2**: Swipe left on the drawer panel or tap the semi-transparent black overlay mask to verify the drawer slides shut cleanly.

---

### Build 4: Drawer Modal - Switchers Page (Tenant Swapping)
*   **Target Files**:
    *   [NEW] `apps/mobile/src/app/modals/switchers.tsx`
*   **Focus**: A fast, grid-based interface allowing operators to change active business contexts instantly.
*   **UI & Aesthetic Specifications**:
    *   Displays a clean grid layout of square cards (using `CheckboxCard.tsx` or `Card.tsx`) representing all organizations the logged-in user belongs to.
    *   Each card highlights company initials, logo images, and employee role badges (e.g. "Owner", "Cashier").
    *   The active organization card is emphasized with an elegant emerald-green outline.
*   **Backend Integration**:
    *   Uses `useOrganization()` hook to pull memberships and call `setActiveOrgId(id)`.
*   **Developer Action Steps**:
    1.  Create `switchers.tsx` as a standard modal route.
    2.  Build a grid mapper iterating over `memberships`.
    3.  Wire cards to `setActiveOrgId(id)` and trigger an immediate drawer close and redirection upon selection.
*   **Testable Verification Recipe**:
    *   **Step 1**: Open the drawer, tap **Switchers**. Ensure a modal slides up showing all joined businesses.
    *   **Step 2**: Click on a different business. Verify that the modal closes automatically, the header's business title updates instantly, and the change persists when you reload the application.

---

### Build 5: Drawer Modals - Profile, Credentials, & Preferences
*   **Target Files**:
    *   [NEW] `apps/mobile/src/app/modals/profile.tsx`
    *   [NEW] `apps/mobile/src/app/modals/credentials.tsx`
    *   [NEW] `apps/mobile/src/app/modals/preferences.tsx`
*   **Focus**: Handling operator identity, security details, and custom localization preferences.
*   **UI & Aesthetic Specifications**:
    *   Use premium form layouts containing custom `Input.tsx` and `Toggle.tsx` elements.
    *   **My Profile**: First Name, Last Name, Email, and Phone Number inputs, plus a circular avatar preview.
    *   **My Credentials**: Secure layout designed to update the 4-digit POS checkout security PIN. Uses customized `OtpInput.tsx` for PIN verification.
    *   **My Preferences**: Theme selectors (Light/Dark Mode toggle), South African Rand currency display default symbols, and language selectors.
*   **Developer Action Steps**:
    1.  Create the 3 screen files inside the `modals` folder.
    2.  Wire Profile to update `users` table via Convex mutations.
    3.  Wire Preferences to context states so toggling "Dark Mode" updates the app-wide design theme immediately.
*   **Testable Verification Recipe**:
    *   **Step 1**: Open **My Profile**, modify the First Name field, and tap **Save**. Re-open to confirm the change saved successfully.
    *   **Step 2**: Go to **My Preferences**, toggle Dark Mode. Verify the system-wide colors transition instantly from dark slate (`#0F172A`) to clean bright styling or vice-versa.

---

### Build 6: Drawer Modal - Business Settings (Global Commissions)
*   **Target File**:
    *   [NEW] `apps/mobile/src/app/modals/business-settings.tsx`
*   **Focus**: Setting up business parameters and establishing the **Global Commission Toggle & Rate** configurations.
*   **UI & Aesthetic Specifications**:
    *   Fields for: Business Name, Address details, Logo uploader preview box.
    *   **Commission Card Section**: High-contrast, custom styled container card housing:
        *   An elegant toggle switcher labeled *"Enable Staff Commissions"*.
        *   A numeric input field for *"Global Commission Percentage"* (e.g. 20%) that displays a custom South African Rand icon on the left side of the input.
*   **Developer Action Steps**:
    1.  Create `business-settings.tsx` matching our schema settings.
    2.  Write Convex mutations to update the `organisations` fields `commissionEnabled` and `globalCommissionRate`.
*   **Testable Verification Recipe**:
    *   **Step 1**: Open **Business Settings**. Toggle Commissions to **ON** and type "15" into the Commission rate.
    *   **Step 2**: Click **Save Changes**. Close the modal, open it again, and verify that the switches and 15% rate load accurately from Convex.

---

### Build 7: Drawer Modal - Loyalty Rules Configurator
*   **Target File**:
    *   [NEW] `apps/mobile/src/app/modals/loyalty.tsx`
*   **Focus**: Creating a visual rule setter supporting Points, Stamps, and Cashback loyalty mechanics.
*   **UI & Aesthetic Specifications**:
    *   A custom tab selector showing 3 Chips: `Points`, `Stamps`, `Cashback`.
    *   **Points Rules**: Inputs to define Point-to-Rand exchange ratio (e.g., 100 Points = R10.00).
    *   **Stamp Program Settings**: A numeric selector defining the goal count (e.g., 9 stamps before reward). Renders a simulated stamp card displaying circular slot cards with stamp icons.
    *   **Cashback Rules**: Percentage slider allowing Y% cash value refund to credit accounts.
*   **Developer Action Steps**:
    1.  Create `loyalty.tsx`. Write mutations to update `loyaltyType` and loyalty rules inside the active organisation document.
*   **Testable Verification Recipe**:
    *   **Step 1**: Toggle to **Stamps** and select stamp count limit as "8".
    *   **Step 2**: Verify the mock stamp card preview updates instantly to show exactly 8 circular stamp slots. Save and verify these fields are updated in Convex.

---

### Build 8: Drawer Modal - Team & Staff Roster Manager
*   **Target File**:
    *   [NEW] `apps/mobile/src/app/modals/team.tsx`
*   **Focus**: Staff listing, role assignment, and setting **Individual Commission Switches & Rates** which override global parameters.
*   **UI & Aesthetic Specifications**:
    *   A clean list of team members showing names, contact numbers, roles ("Manager", "Technician", "Cashier"), and active status badges.
    *   **Add / Edit Staff Screen**: Modal sheet showcasing:
        *   Staff metadata fields (First Name, Last Name, Phone Number).
        *   Roster role select chips.
        *   *Staff Commission override section*: An individual toggle for *"Earns Commission"* and an input field for *"Custom Commission %"* (e.g. 25%).
*   **Developer Action Steps**:
    1.  Create `team.tsx`. Query list from the `members` and `users` tables.
    2.  Write mutation to add/modify `members` documents, saving `commissionEnabled` and `commissionRate`.
*   **Testable Verification Recipe**:
    *   **Step 1**: Open **Team Manager**, tap **Add Staff member**. Create "Lerato", set role to "Stylist", enable commissions, and set rate to "25%".
    *   **Step 2**: Save and verify that Lerato is added to the roster list showing a tag labeled *"25% Comm"*.

---

### Build 9: Drawer Modal - Customer CRM & Book Accounts
*   **Target File**:
    *   [NEW] `apps/mobile/src/app/modals/customers.tsx`
*   **Focus**: Customer profile lookup, loyalty statuses, and managing South African Book-Account credits (informal tabs).
*   **UI & Aesthetic Specifications**:
    *   A dynamic list displaying customer names, E.164 phone formats (prefilled with +27 flag symbols), LTV totals, and outstanding credit balances.
    *   **Credit Account Manager (Book Accounts)**: An amber themed card allowing the store owner to:
        *   Define *"Credit Limit"* values (e.g. R500.00 max).
        *   Show *"Outstanding Credit Balance"* in real-time.
        *   Provide button actions: **Record Payment** (replaces credit deficit) and **Increase Credit Limit**.
*   **Developer Action Steps**:
    1.  Create `customers.tsx`. Query customers from `customers` table filtered by `organisationId`.
    2.  Write mutations to insert new customer records and adjust credit balances.
*   **Testable Verification Recipe**:
    *   **Step 1**: Create a customer "Jack", set phone number, and click save.
    *   **Step 2**: Inside Jack's details card, input a credit limit of R500.00 and save. Record a payment of R100.00 to verify the outstanding balance updates accurately.

---

## Catalogue & Offline Capabilities

### Build 10: Catalogue Grid & Real-Time Margin Calculator
*   **Target File**:
    *   [MODIFY] `apps/mobile/src/app/(tabs)/catalog.tsx`
*   **Focus**: Inventory/service management screen featuring an instant profit margin calculation wizard.
*   **UI & Aesthetic Specifications**:
    *   Top Tab bar to toggle between "Products" and "Services".
    *   Search input field + Add Product button. Grid displays of items showing name, description, cost, price, and active stock counts.
    *   **Add / Edit Product Modal**:
        *   Contains fields for Name, Cost, and Price.
        *   **Real-time Margin Calculator**: Displays a dynamic green card that updates *instantly as the user types*:
            $$\text{Profit} = \text{Price} - \text{Cost}$$
            $$\text{Margin \%} = \frac{\text{Profit}}{\text{Price}} \times 100$$
            *Rendered Text:* **"Profit: R20.00 (20% Margin)"** in bright emerald-green typography.
        *   Low stock alert threshold input (e.g. badge lights up red if stock < 5).
        *   Link Addon modifier items (e.g., linking "Wax Extra (+R50)").
*   **Developer Action Steps**:
    1.  Build the layout inside `catalog.tsx`. Integrate product schema fields.
    2.  Calculate profit and margin using React state variables wired to the Cost and Price `onChangeText` fields.
*   **Testable Verification Recipe**:
    *   **Step 1**: Tap **Add Product**. Type "80" in Cost, and "100" in Price.
    *   **Step 2**: Verify the calculated output immediately renders **"Profit: R20.00 (20.0% Margin)"** in real-time. Save and check that the catalog grid lists this item with the correct details.

---

### Build 11: Offline Cache & Sync Middleware (expo-sqlite)
*   **Target Files**:
    *   [NEW] `apps/mobile/src/lib/offlineDb.ts`
    *   [NEW] `apps/mobile/src/hooks/useOfflineMutation.ts`
*   **Focus**: Local SQLite caching and chronological transaction queue syncing for spotty network environments.
*   **Offline Data Layout**:
    *   SQLite tables: `sqlite_products`, `sqlite_customers`, `sqlite_orders_outbox`.
*   **Developer Action Steps**:
    1.  Initialize database tables inside `offlineDb.ts` using `expo-sqlite` on app boot.
    2.  Create `useOfflineMutation.ts` which hooks into `@react-native-community/netinfo`.
        *   *Online Status*: Runs standard Convex mutations.
        *   *Offline Status*: Writes chronological transactions to `sqlite_orders_outbox` and sends an amber warning toast: *"Order saved locally (Offline Mode)"*.
    3.  Create an auto-sync engine that triggers on connection restoration to process `sqlite_orders_outbox` queue rows sequentially, calling bulk Convex mutations and deleting local rows upon completion.
*   **Testable Verification Recipe**:
    *   **Step 1**: Run the app, sync catalog online, then activate **Airplane Mode** on the device.
    *   **Step 2**: Navigate the Catalog. Verify product lists render smoothly from the local SQLite cache.
    *   **Step 3**: Turn off Airplane Mode. Monitor terminal logs to verify the sync engine detects the network recovery and automatically syncs any cached transactions to Convex.

---

## Transaction & Checkout Flows

### Build 12: POS Index Screen & Tap-to-Add Cart System
*   **Target File**:
    *   [MODIFY] `apps/mobile/src/app/(tabs)/index.tsx`
*   **Focus**: Fast direct product card tapping additions (no slow "Add to Cart" button steps).
*   **UI & Aesthetic Specifications**:
    *   Catalog layout of product and service cards in a fast, responsive scroll view.
    *   **Direct Tapping**: Tapping a card adds it immediately to the active cart with subtle tactile vibration.
    *   **Long-Press Action**: Long-pressing a service card slides up a premium `BottomSheet` allowing selection of pre-configured extras/addons before item addition.
    *   **Floating Summary Footer**: Sticky floating checkout button at the bottom displaying: **"Complete Order (X Items - RTotal)"** in a high-contrast purple layout.
*   **Developer Action Steps**:
    1.  Implement cart array management using React state/context inside `index.tsx`.
    2.  Wire `onPress` of product cards directly to increment cart counts. Wire `onLongPress` to trigger the Addons `BottomSheet`.
*   **Testable Verification Recipe**:
    *   **Step 1**: Tap three product cards. Verify they are added instantly with zero latency, and the bottom floating cart button updates to show the correct item count and sum.
    *   **Step 2**: Long press a service. Verify that the addons bottom sheet slides up, letting you check options before adding to the cart.

---

### Build 13: Multi-Step "Complete Order" Checkout Wizard
*   **Target File**:
    *   [NEW] `apps/mobile/src/components/CheckoutWizard.tsx`
*   **Focus**: rand-focused, multi-step cash register and receipt dispatch workflow.
*   **UI & Aesthetic Specifications**:
    *   **Step 1: Customer Selection**: Quick search lookup of customers with a prominent **"Anonymous Cash Customer"** bypass button.
    *   **Step 2: Payment Page**: Payment method chips (`Cash`, `Card`, `EFT`, `Loyalty`).
        *   *If Cash*: Numerical keyboard along with R50, R100, R200 cash note chips. Computes change using giant, high-visibility green digits:
            $$\text{Change} = \text{Cash Paid} - \text{Total}$$
    *   **Step 3: Receipt Splash**: Success screen displaying three action buttons:
        *   **WhatsApp Receipt**: Deep-links to WhatsApp pre-populating standard textual sales layout.
        *   **Email Receipt**: Triggers Convex backend function to send receipt email.
        *   **Local PDF**: System PDF generator.
*   **Developer Action Steps**:
    1.  Create `CheckoutWizard.tsx` component mounted inside a checkout modal path.
    2.  Implement change calculator logic. Add deep linking methods (`Linking.openURL`) for WhatsApp sharing formats.
*   **Testable Verification Recipe**:
    *   **Step 1**: Click **Complete Order** with a R130 total. Select **Cash**, then tap the **R200** note chip.
    *   **Step 2**: Verify that the calculated change displays **R70.00** in large, bright digits.
    *   **Step 3**: Tap **Send WhatsApp**. Verify the native WhatsApp app opens with a receipt summary pre-filled in the chat input.

---

## Industry Operation Verticals

### Build 14: Operations - Car Wash Kanban Board
*   **Target File**:
    *   [MODIFY] `apps/mobile/src/app/(tabs)/operations.tsx`
*   **Focus**: Car wash operating board layout supporting wash bays and washer assignments.
*   **UI & Aesthetic Specifications**:
    *   Renders only when active organization's `businessType` equals "car wash".
    *   Horizontal sliding Kanban layout containing exactly 4 columns: `In Queue` ➡️ `In Progress` ➡️ `Completed` ➡️ `Collected`.
    *   Tapping cards in the queue triggers a bottom sheet where the operator assigns a Washer and Wash Bay (e.g. "Bay 1"), moving the card to "In Progress".
*   **Developer Action Steps**:
    1.  Add operations switchboard logic inside `operations.tsx` checking `activeOrg.businessType`.
    2.  Map active car wash items from `carWashQueue` table into Kanban columns. Write mutations to update state columns.
*   **Testable Verification Recipe**:
    *   **Step 1**: Change organization type to **Car Wash**. Go to the Operations tab and verify the Kanban board is active.
    *   **Step 2**: Add a vehicle to the queue. Click on it, assign stylist/washer "Sipho" and "Bay 1", and verify the card transitions seamlessly to the **In Progress** column.

---

### Build 15: Operations - Salon Scheduler with Stylist Filters
*   **Target File**:
    *   [MODIFY] `apps/mobile/src/app/(tabs)/operations.tsx`
*   **Focus**: Hourly timeline booking scheduler filterable by scrolling stylist avatars.
*   **UI & Aesthetic Specifications**:
    *   Renders when `businessType` is "salon".
    *   **Stylist Avatar Filter**: Scrollable horizontal chip bar at the top displaying stylist names and initials (prefaced with an **"All Stylists"** option).
    *   **Booking Grid**: Vertical list of calendar blocks representing hourly intervals (e.g., 09:00, 10:00). Clicking a block launches the scheduling modal pre-populated with time parameters.
*   **Developer Action Steps**:
    1.  Integrate the calendar component in `operations.tsx`.
    2.  Write stylist filtering logic:
        ```typescript
        const filteredBookings = stylistFilter === "all" 
          ? bookings 
          : bookings.filter(b => b.stylistId === stylistFilter);
        ```
*   **Testable Verification Recipe**:
    *   **Step 1**: Change business type to **Salon**. Navigate to the Operations tab. Tap stylist avatar "Lerato".
    *   **Step 2**: Verify the calendar timeline updates to display *only* bookings assigned to Lerato. Tap an empty hour block to verify the prefilled booking modal slides up.

---

### Build 16: Operations - Restaurant Table Grid & Dining Tabs
*   **Target File**:
    *   [MODIFY] `apps/mobile/src/app/(tabs)/operations.tsx`
*   **Focus**: A dining floor table manager supporting open tabs instead of instant checkouts.
*   **UI & Aesthetic Specifications**:
    *   Renders when `businessType` is "restaurant".
    *   Table floor layout displaying interactive circular/square tables labeled with their statuses: `Free` (Green outline), `Occupied` (Blue backing), `Pending Bill` (Amber flashing badge).
    *   Selecting an Occupied table displays its open tab drawer listing items ordered. Tap **"Add Items"** to append new drinks, or tap **"Final Checkout"** to trigger the cash register step.
*   **Developer Action Steps**:
    1.  Map restaurant tables array from `restaurantTables` collection.
    2.  Write mutations to transition table statuses and link active tabs to order records in Convex.
*   **Testable Verification Recipe**:
    *   **Step 1**: Select "Table 3". Add an item to the tab and click **Send to Kitchen**. Verify the table status turns to **Occupied** (Blue) on the grid.
    *   **Step 2**: Reopen Table 3, select **Final Checkout**, complete payment, and verify the table returns to **Free** (Green) status automatically.

---

## Analytics & Earnings Reports

### Build 17: History Tab & Staff Payout Ledger
*   **Target File**:
    *   [MODIFY] `apps/mobile/src/app/(tabs)/history.tsx`
*   **Focus**: Past transaction records, receipt reprints, and performance-based staff commission analytics.
*   **UI & Aesthetic Specifications**:
    *   Collapsible chronological ledger of past orders. Tapping an order expands to show full breakdown and receipt sharing buttons.
    *   **Earnings Report Sub-Tab**: High-contrast, clean analytics page containing:
        *   Horizontal scrolling date selector chips (*"Today"*, *"This Week"*, *"This Month"*).
        *   Total payout sum calculated and displayed in high-tier gold colors.
        *   List of staff members showing calculated individual commissions.
*   **Commission Calculation Logic**:
    *   During order checkout: Check if commission is enabled globally and for the assigned staff.
    *   Use staff override rate if present; otherwise fallback to global commission rate:
        $$\text{Commission Earned} = \text{Service price} \times \frac{\text{Rate}}{100}$$
*   **Developer Action Steps**:
    1.  Build layout inside `history.tsx`. Read transaction histories.
    2.  Calculate aggregate commissions grouped by `staffId` matching the selected date ranges.
*   **Testable Verification Recipe**:
    *   **Step 1**: Set global commission to **ON** at **15%**. Set Lerato's custom staff commission rate to **25%**.
    *   **Step 2**: Complete two checkouts:
        1. Checkout A (R100 service, assigned to stylist "Lerato").
        2. Checkout B (R100 service, no staff assigned).
    *   **Step 3**: Go to the **Earnings Report** tab. Verify that the system registers **R25.00** for Lerato and **R15.00** for the global default bucket.
