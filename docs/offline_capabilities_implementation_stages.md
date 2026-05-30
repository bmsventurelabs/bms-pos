# Implementation Roadmap: Offline-First POS & Terminal Security Lock

This document outlines the step-by-step phases, checkpoints, and structural work packages to systematically implement offline POS capabilities and security fixes in the BMS POS mobile application.

---

## 🗺️ Architectural Implementation Stages at a Glance

We have divided the implementation into **7 sequential stages** to ensure the codebase remains stable, fully testable, and robust at every checkpoint.

```mermaid
gantt
    title Implementation Stages Roadmap
    dateFormat  YYYY-MM-DD
    section Backend & Contexts
    Stage 1: Core Foundation & Sync Extension   :active, des1, 2026-05-30, 2d
    section Safeguards & Session
    Stage 2: Checkout & History Safeguards      :after des1, 1d
    Stage 3: Settings & PIN Security Session     :after des1, 1d
    section Aesthetics & UI
    Stage 4: Premium LockScreen Styling & Haptics:after des1, 1d
    section Operational Dashboards
    Stage 5: Operations Dashboard Offline        :after des1, 3d
    Stage 6: CRM Credit Offline Operations       :after des1, 2d
    section Verification
    Stage 7: End-to-End QA & Sign-off            :after des1, 2d
```

---

## 📋 Detailed Stage Breakdown

### Stage 1: Core Foundation & Sync Engine Extension
* **Goal**: Expand the background synchronizer and local database cache capabilities to handle generic operational actions.
* **Files Impacted**:
  * [SyncContext.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/context/SyncContext.tsx)
  * [storage.ts](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/lib/storage.ts)
* **Tasks**:
  * Define `OfflineOp` data interface structure to represent generic operational transactions (car wash additions, bay assignments, status updates, salon bookings, credit adjustments).
  * Extend `SyncContextType` to expose `offlineOpsQueue` and `addOfflineOpToQueue`.
  * Update `SyncProvider` state to mount, read, and write `offline_ops:${organisationId}` from SQLite.
  * Implement background serialized scheduler in `performSync()`:
    1. Check online connection state.
    2. Synchronize outstanding POS retail sales first.
    3. Synchronize outstanding operational logs chronologically.
    4. Provide native-style toast reports upon successful synchronization.
* **Verification Checkpoint**:
  * Logged operations queues can be stored in and retrieved from the SQLite `kv_store` database.

---

### Stage 2: Checkout Wizard & History Ledger Safeguards
* **Goal**: Disable live receipt emails when transactions are pending synchronization or when the POS is running offline.
* **Files Impacted**:
  * [CheckoutWizard.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/CheckoutWizard.tsx)
  * [history.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/history.tsx)
* **Tasks**:
  * **Checkout Wizard**:
    * Disable the "Email Receipt" input and button if `isOnline === false`.
    * If offline, show a subtle glassmorphic alert: *"⚠️ Email receipts are disabled while operating offline. They will unlock once your sale synchronizes with the server."*
  * **Sales History Ledger**:
    * Disable the "Send Email" action button for any order whose status is marked as `Sync Pending ⏳`.
    * Render a clean warning message explaining that the transaction is pending local queue synchronization.
* **Verification Checkpoint**:
  * Toggle airplane mode during checkout. The email dispatcher fields should lock down gracefully with clear warning tooltips.

---

### Stage 3: Settings Page & PIN Security Session Refactor
* **Goal**: Wipe terminal security passcodes on session logout and prevent offline logout crashes.
* **Files Impacted**:
  * [settings.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/settings.tsx)
  * [SecurityContext.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/context/SecurityContext.tsx)
* **Tasks**:
  * Replace the raw Convex `signOut()` call in `settings.tsx` with the unified `signOutAndClear()` hook from the `SecurityContext`.
  * Modify `SecurityContext.tsx` > `signOutAndClear()` to:
    1. Purge `bms_terminal_security_pin` from `SecureStore`.
    2. Toggle `hasPinSet` to `false` and `isLocked` to `false`.
    3. Run Convex `signOut()` inside a `try/catch` block to ensure that if a cashier signs out while completely offline, the local app state is still cleared and redirects the user to the login screen.
* **Verification Checkpoint**:
  * Enable the PIN lock, click sign out, log back in under a different test user, and verify that the PIN lock prompt is completely removed.

---

### Stage 4: Premium LockScreen Styling & Tactile Haptics
* **Goal**: Apply high-end aesthetics (pitch black background) and physical touch micro-haptics to key entries.
* **Files Impacted**:
  * [LockScreen.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/LockScreen.tsx)
* **Tasks**:
  * Modify `styles.container` background color from solid white `#FFFFFF` to solid premium dark `#000000` to avoid screen flashes and improve dark mode alignment.
  * Restyle keypad circle buttons to `#1A1A1A` with a dark `#333333` border and clear white text.
  * Add the `Vibration` module from `react-native`.
  * Inject a micro-vibration trigger (8ms on iOS, 15ms on Android) on pressing keypad number circle buttons.
* **Verification Checkpoint**:
  * Ensure LockScreen is pitch-black and triggers short physical vibrations upon each keypress.

---

### Stage 5: Operations Dashboard Offline Integration
* **Goal**: Enable the operations board to load from the cache and execute queue, bay, table, and booking actions offline.
* **Files Impacted**:
  * [operations.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/operations.tsx)
* **Tasks**:
  * Replace standard Convex `useQuery` hooks with the unified `useOfflineQuery` wrapper for:
    * `api.carWash.listQueue` -> `cache:carwash_queue:${organisationId}`
    * `api.carWash.listBays` -> `cache:carwash_bays:${organisationId}`
    * `api.salon.listBookings` -> `cache:salon_bookings:${organisationId}`
    * `api.restaurant.listTables` -> `cache:restaurant_tables:${organisationId}`
  * Intercept active dashboard mutations (`handleAddVehicle`, `handleStartWash`, `handleUpdateStatus`, `handleCreateBooking`) with `isOnline` checks.
  * If offline:
    1. Route the payload to `addOfflineOpToQueue()`.
    2. Perform an **optimistic cache update** by writing the temporary offline item directly to SQLite (ensuring it renders immediately in the lanes).
    3. Dismiss the action modal and show a clean confirmation toast.
* **Verification Checkpoint**:
  * Cut internet connections, add a car wash vehicle, and check if the vehicle card appears instantly in the "Queue" lane with offline status signs.

---

### Stage 6: CRM Book Credit Offline Operations
* **Goal**: Allow cashiers to create customer profiles and log credit purchases/repayments offline.
* **Files Impacted**:
  * [customers.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/customers.tsx)
* **Tasks**:
  * Intercept customer dashboard mutations (`handleCreateCustomer`, `handleUpdateCreditLimit`, `handleRecordPayment`, `handleRecordPurchase`) with connection checks.
  * If offline:
    1. Route customer creation, repayment, or credit charging payloads to the operations sync ledger.
    2. Perform an optimistic local database write to update customer card cache details on the UI.
    3. Show confirmation toasts indicating the changes will reconcile upon recovery.
* **Verification Checkpoint**:
  * Sever connections, record a R100 debt payment on a cached customer card, and verify that the debt balance reduces dynamically on the screen while offline.

---

### Stage 7: End-to-End Quality Assurance & Sign-off
* **Goal**: Validate that all queues synchronize in exact chronological order without conflicts and verify session hygiene.
* **Tasks**:
  * Perform Test Scenario A (Offline Reboot): Hard close and restart the POS while completely disconnected. Ensure the app boots into offline cached states within 1 second.
  * Perform Test Scenario B (Parallel Sync): severed connection, complete two sales checkouts, create a customer, and register a vehicle. Re-enable Wi-Fi. Ensure the sync coordinator reconciles everything seamlessly in chronological order.
  * Verify that all indicators and badge tags transition from offline warning styles to fully synchronized states.

---

## 📈 Quality Assurance Matrix

| Stage | Targeted Component | Offline Success Metrics | Code Verification Cmd |
|---|---|---|---|
| **Stage 1** | Sync Coordinator | Chronological operations queuing and atomic serial background sync. | `pnpm --filter mobile test` (or simulated run) |
| **Stage 2** | Checkout Wizard | Receipt email button completely disabled and warning badge shown offline. | Wi-Fi Severed simulated test |
| **Stage 3** | Settings & Security | Local PIN cleared immediately on logout, logging out works offline. | Manual logout in Airplane Mode |
| **Stage 4** | LockScreen UX | Pitch-black container styling, 8ms/15ms touch feedback. | Keypad pressing test |
| **Stage 5** | Operations Board | Instant loading of queues from cache, optimistic lane additions offline. | Complete disconnect vehicle checks |
| **Stage 6** | CRM Customer Tab | Informal credit purchase additions and repayments logged offline. | Credit balance cache checks |
