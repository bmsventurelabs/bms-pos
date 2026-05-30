# BMS POS: Complete Offline-First Capabilities & Terminal Security Remediation Plan

This master plan document details the technical audit of the offline capabilities in the BMS POS React Native mobile application and outlines the exact blueprints and code structures to remediate all identified bugs, gaps, and missing features.

---

## Part 1: Comprehensive Offline Audit & Discovered Problems

We conducted a complete codebase audit scanning all pages, hooks, contexts, and components that should support robust offline-first functionality. The following five critical problem areas were identified:

### 1. Operations Screen is Completely Broken Offline
* **File Affected**: [operations.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/operations.tsx)
* **Status**: **FATAL GAP**
* **Detailed Problems**:
  * **Infinite Spinner Trap**: The entire screen (Car Wash Lane Queue, Salon Booking Scheduler, Restaurant Floor Grid, and Retail Online Order Manager) strictly uses standard Convex `useQuery` hooks. When the network is severed, all these queries return `undefined` simultaneously, leaving the cashier permanently trapped in an infinite skeleton loader or ActivityIndicator.
  * **No Offline Actions Support**: Operations mutations—such as checking in a vehicle (`api.carWash.addQueueItem`), assigning a worker (`api.carWash.assignWasherAndBay`), updating lane status (`api.carWash.updateStatus`), booking a haircut (`api.salon.createBooking`), adding restaurant orders (`api.restaurant.addItemsToTab`), or updating WhatsApp order status (`api.orders.updateFulfillmentStatus`)—have **no offline hooks**. When clicked while offline, they call live mutations, throw uncaught network exceptions, and crash or freeze the UI.
  * **No Synced State Indicators**: There is no caching of operations states, nor are there any visual tags to inform cashiers that their active queue, booking schedule, or dining tabs are running on cached offline ledgers.

### 2. Live Email Receipts Active Offline
* **Files Affected**: [CheckoutWizard.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/CheckoutWizard.tsx#L268-L290), [history.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/history.tsx#L175-L198)
* **Status**: **BROKEN UX**
* **Detailed Problems**:
  * **Unreachable Mutation Execution**: On completing an offline sale, the POS enters Step 3 (Success Screen). The UI presents the "Email Receipt" form and dispatch button. When clicked, it executes `api.orders.sendEmailReceipt`. This fails immediately because (1) the device is offline, and (2) the generated order ID is a temporary offline key (`offline_order_timestamp`) that does not yet exist in the Convex database. 
  * The same failure occurs when expanding an order in the history tab and attempting to email a receipt for a transaction marked as `Sync Pending ⏳`.

### 3. CRM Book Credit & Customer Mutations Mismatch
* **File Affected**: [customers.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/(tabs)/customers.tsx)
* **Status**: **PARTIAL GAP**
* **Detailed Problems**:
  * **Cache Only Read-Only**: The customers list successfully uses `useOfflineQuery` to load names from the SQLite cache. However, all CRM modifications—such as registering a customer (`api.customers.create`), updating credit limits (`api.customers.updateCreditLimit`), recording outstanding debt payments (`api.customers.recordPayment`), or recording informal credit purchases (`api.customers.adjustDebt`)—call direct mutations with **no offline safeguards**.
  * If a customer attempts to pay off debt or make a credit purchase while the shop is offline, the cashier receives a raw network error and cannot process the credit operation, blocking cash-flow reconciliation.

### 4. Settings Page Session Logout Trap & Security Leak
* **File Affected**: [settings.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/app/settings.tsx#L95-L120)
* **Status**: **SECURITY & USABILITY BUG**
* **Detailed Problems**:
  * **Convex Log-out Trap**: The settings page's "Sign Out" button executes the raw Convex `@convex-dev/auth` `signOut()` method directly. While offline, this method fails to hit the auth server, throwing an exception and trapping the cashier in their session indefinitely.
  * **Leaked Terminal PIN**: The logout button does **not** invoke `signOutAndClear()` from `SecurityContext`. As a result, the active PIN remains saved in `SecureStore`. If cashier A logs out, and cashier B logs in on the same device later, cashier B will be locked out unless they know cashier A's security passcode.

### 5. LockScreen Aesthetics and Haptics Mismatches
* **File Affected**: [LockScreen.tsx](file:///Users/nmathaga/Documents/BMS/projects/bms-pos/apps/mobile/src/components/LockScreen.tsx)
* **Status**: **DESIGN DEVIATION**
* **Detailed Problems**:
  * **Solid White Background**: The LockScreen's outer container is hardcoded to `#FFFFFF`, causing a bright flash on boot and failing the requirement to make the background completely black (removing any transparency) for high-end aesthetics.
  * **No Tactile Feedback**: The keypad circular touch buttons do not implement any haptic vibration upon press, rendering the key entries flat and non-tactile.

---

## Part 2: Structural Architecture updates for Offline Support

To turn the POS into a completely resilient offline application, we must implement three structural enhancements:

```mermaid
graph TD
    A[ConnectionState Listener] -->|isOnline: false| B[Offline Cache Ledger]
    
    subgraph "Operations Caching & Queuing"
        C1[Car Wash Cache: cache:carwash_queue]
        C2[Salon Cache: cache:salon_bookings]
        C3[Restaurant Cache: cache:restaurant_tables]
        C4[Retail Orders Cache: cache:retail_orders]
    end
    
    B --> C1 & C2 & C3 & C4
    
    subgraph "Sync Engine (SyncContext)"
        D[Order Sync Queue]
        E[Operations Sync Queue]
        F[CRM Sync Queue]
    end
    
    C1 -.-> E
    C2 -.-> E
    C3 -.-> E
    C4 -.-> D
    
    E & D & F -->|isOnline transitions to true| G[Background Serial Executor]
    G -->|Success| H[Clear Local Storage Queues / Update SQLite Cache]
```

### A. SQLite Cache-First Operations Queries
We must migrate the operations queries to `useOfflineQuery` to load the dashboard instantaneously from SQLite:
* `cache:carwash_queue:${organisationId}`
* `cache:carwash_bays:${organisationId}`
* `cache:salon_bookings:${organisationId}`
* `cache:restaurant_tables:${organisationId}`

### B. Unified Operations and CRM Offline Sync Queues
We will extend `SyncContext.tsx` to handle secondary operation logs when offline. We will provision a new local storage queue `offline_ops_queue` containing actions to run chronologically upon connection recovery.

---

## Part 3: Step-by-Step Code Remediation Blueprints

### Step 1: Extending the Sync Coordinator (`SyncContext.tsx`)
We will modify the sync engine to orchestrate the synchronization of both orders and operations queues, and to gracefully serialize operations.

```typescript
// Proposed updates to apps/mobile/src/context/SyncContext.tsx

export interface OfflineOp {
  id: string;
  type: "car_wash_add" | "car_wash_assign" | "car_wash_status" | "salon_booking" | "restaurant_tab_start" | "restaurant_tab_items" | "customer_create" | "customer_credit_limit" | "customer_repay" | "customer_charge";
  mutationName: string;
  payload: any;
  localCreatedAt: number;
}

// 1. Extend the SyncContextType interface
interface SyncContextType {
  offlineQueue: OfflineOrder[];
  offlineOpsQueue: OfflineOp[];
  addOfflineOrderToQueue: (payload: any) => Promise<string>;
  addOfflineOpToQueue: (type: OfflineOp["type"], mutationName: any, payload: any) => Promise<string>;
  isSyncing: boolean;
  triggerManualSync: () => Promise<void>;
}

// 2. Inside SyncProvider:
const [offlineOpsQueue, setOfflineOpsQueue] = useState<OfflineOp[]>([]);
const opsCacheKey = activeOrgId ? `offline_ops:${activeOrgId}` : "";

// Load ops queue on mount
useEffect(() => {
  if (!opsCacheKey) {
    setOfflineOpsQueue([]);
    return;
  }
  async function loadOps() {
    const cached = await getCachedData<OfflineOp[]>(opsCacheKey);
    setOfflineOpsQueue(cached || []);
  }
  loadOps();
}, [opsCacheKey]);

// Mutation execution dispatcher
const executeMutation = async (type: string, payload: any) => {
  // Map operation types to local convex mutation endpoints
  switch (type) {
    case "car_wash_add": return await addQueueItem(payload);
    case "car_wash_assign": return await assignWasherAndBay(payload);
    case "car_wash_status": return await updateStatus(payload);
    case "salon_booking": return await createSalonBooking(payload);
    case "customer_create": return await createCustomer(payload);
    case "customer_credit_limit": return await updateCreditLimit(payload);
    case "customer_repay": return await recordPayment(payload);
    case "customer_charge": return await adjustDebt(payload);
  }
};

// Orchestrate complete serialization of operations in background
const performSync = async () => {
  if (isSyncing || !isOnline || !activeOrgId) return;
  setIsSyncing(true);

  // Sync orders first to maintain catalog and customer integrity
  let ordersSynced = 0;
  if (offlineQueue.length > 0) {
    const queueToSync = [...offlineQueue];
    const remainingQueue: OfflineOrder[] = [];
    for (const order of queueToSync) {
      try {
        await createOrder(order.payload);
        ordersSynced++;
      } catch (err) {
        remainingQueue.push(order);
      }
    }
    setOfflineQueue(remainingQueue);
    await setCachedData(cacheKey, remainingQueue);
  }

  // Sync operations chronologically
  let opsSynced = 0;
  if (offlineOpsQueue.length > 0) {
    const opsToSync = [...offlineOpsQueue];
    const remainingOps: OfflineOp[] = [];
    for (const op of opsToSync) {
      try {
        await executeMutation(op.type, op.payload);
        opsSynced++;
      } catch (err) {
        console.error(`[Sync Engine] Op failed: ${op.type}`, err);
        remainingOps.push(op); // Retain to retry later
      }
    }
    setOfflineOpsQueue(remainingOps);
    await setCachedData(opsCacheKey, remainingOps);
  }

  if (ordersSynced > 0 || opsSynced > 0) {
    showToast(
      `Synced ${ordersSynced} sales and ${opsSynced} operations successfully! ⚡`,
      "success"
    );
  }
  setIsSyncing(false);
};
```

### Step 2: Fixing the Operations Dashboard (`operations.tsx`)
We must intercept all queries with `useOfflineQuery` and hook all mutations into the extended `addOfflineOpToQueue` fallback.

```typescript
// Proposed updates to apps/mobile/src/app/(tabs)/operations.tsx

// 1. Swap live useQuery hooks to useOfflineQuery
const { data: queueItems, isOfflineData: isQueueOffline } = useOfflineQuery<any[]>(
  api.carWash.listQueue,
  activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
  `cache:carwash_queue:${activeOrgId}`
);

const { data: bays, isOfflineData: isBaysOffline } = useOfflineQuery<any[]>(
  api.carWash.listBays,
  activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
  `cache:carwash_bays:${activeOrgId}`
);

const { data: salonBookings, isOfflineData: isBookingsOffline } = useOfflineQuery<any[]>(
  api.salon.listBookings,
  activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
  `cache:salon_bookings:${activeOrgId}`
);

const { data: restaurantTables, isOfflineData: isTablesOffline } = useOfflineQuery<any[]>(
  api.restaurant.listTables,
  activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
  `cache:restaurant_tables:${activeOrgId}`
);

// 2. Intercept Mutations with Connection checks
const handleAddVehicle = async () => {
  // validations here...
  const payload = {
    organisationId: activeOrgId,
    vehiclePlate: vehiclePlate.trim(),
    vehicleModel: vehicleModel.trim(),
    productId: selectedProductId,
    customerId: selectedCustomerId || undefined
  };

  if (!isOnline) {
    await addOfflineOpToQueue("car_wash_add", api.carWash.addQueueItem, payload);
    // Optimistic Cache update (allows offline card to display immediately)
    const localItem = {
      _id: `offline_vehicle_${Date.now()}`,
      status: "queue",
      ...payload
    };
    const currentQueue = queueItems || [];
    await setCachedData(`cache:carwash_queue:${activeOrgId}`, [...currentQueue, localItem]);
    showToast("Vehicle queued locally (operating offline) 🚗", "success");
    setIsAddModalOpen(false);
    return;
  }
  
  // standard live mutation run
  await addQueueItem(payload);
};
```

### Step 3: Resolving Receipt Dispatch Bugs (`CheckoutWizard.tsx` & `history.tsx`)
Both files must react to `isOnline === false` by disabling the email dispatcher and rendering warning messages.

```typescript
// Proposed updates to apps/mobile/src/components/CheckoutWizard.tsx

{/* Email receipt sender */}
<View row gap="xs" style={{ width: "100%" }}>
  <Input
    placeholder="customer@domain.co.za"
    value={emailInput}
    onChangeText={setEmailInput}
    editable={isOnline && !emailSent && !sendingEmail} // Disable input if offline
    containerStyle={{ flex: 1 }}
  />
  <Button
    size="md"
    variant="soft"
    color={emailSent ? "success" : "primary"}
    loading={sendingEmail}
    disabled={!isOnline || emailSent || !emailInput.trim()} // Disable button if offline
    iconLeft={emailSent ? <Check size={16} color={theme.success} /> : <Mail size={16} color={theme.primary} />}
    label={!isOnline ? "Offline" : emailSent ? "Sent" : "Email"}
    onPress={handleSendEmail}
    style={{ borderRadius: Radius.xl, height: 40 }}
  />
</View>

{/* Add descriptive warning text */}
{!isOnline && (
  <Text variant="caption" color="warningText" style={{ textAlign: "center", marginTop: 4 }}>
    ⚠️ Email receipts require internet connectivity and will be unlocked once synced.
  </Text>
)}
```

### Step 4: Settings Page Sign-Out and PIN Security Refactor (`settings.tsx`)
We must route the session exit mechanism through the `SecurityContext` coordinator to ensure full cache and credential hygiene.

```typescript
// Proposed updates to apps/mobile/src/app/settings.tsx

const { signOutAndClear } = useSecurity(); // 1. Grab clean cleanup action

const handleSignOut = async () => {
  setIsLoggingOut(true);
  try {
    // 2. Call unified session clearing method
    await signOutAndClear();
    showToast("Logged out & PIN security reset.", "success");
    router.replace("/auth");
  } catch (err: any) {
    showToast("Failed to clean session.", "error");
  } finally {
    setIsLoggingOut(false);
  }
};
```

### Step 5: LockScreen Premium Aesthetics & Subtle Haptics (`LockScreen.tsx`)
We will refactor the LockScreen to display a deep black background and add gentle, hardware-appropriate vibration feedback.

```typescript
// Proposed updates to apps/mobile/src/components/LockScreen.tsx

import { Vibration } from "react-native";

// 1. Refactor key press logic to trigger micro-haptic response
const handleKeyPress = async (key: string) => {
  if (isVerifying) return;
  
  // Subtle tactile feedback (10ms vibration on iOS/Android)
  try {
    Vibration.vibrate(Platform.OS === "ios" ? 8 : 15);
  } catch {}

  // ... rest of the code
};

// 2. Restyle the container to sleek black
const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000000", // Sleek, dark premium background
    zIndex: 999999,
    justifyContent: "center",
    alignItems: "center",
  },
  // Ensure the keypad buttons stand out cleanly in dark mode
  key: {
    width: 68,
    height: 68,
    borderRadius: Radius.full,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#1A1A1A", // Dark keys
    borderColor: "#333333",
    borderWidth: 1,
  },
  signOutButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    backgroundColor: "rgba(220, 38, 38, 0.15)", // Premium dark red pill button
    borderRadius: Radius.full,
    marginBottom: Spacing.lg,
  }
});
```

---

## Part 4: Rigorous Quality Assurance & Verification Plan

To guarantee that the POS operates flawlessly in zero-bandwidth environments, we will execute the following manual tests on mobile simulators and devices:

### Test Scenario A: Severed Network Operations Board
1. **Action**: Open the mobile app. Navigate to the **Operations** tab while online. Ensure all 4 lane lanes render correctly.
2. **Action**: Turn on Airplane Mode or turn off Wi-Fi on the test device.
3. **Action**: Close and hard-reboot the application while offline.
4. **Pass Criteria**:
   * The app boots up immediately, bypassing any loading skeletons.
   * The **floating warning banner** slides up: *"Connection Severed • POS Operating Offline Mode"* with pulsing orange dots.
   * The Operations tab opens instant views of the Car Wash Queue, Bookings, and Tables loaded directly from the SQLite database cache.
   * A clean "Offline Mode" badge is clearly displayed in the header.

### Test Scenario B: Queue Checkouts & Serial Background Sync
1. **Action**:sever connection. Complete a customer sale on POS Home.
2. **Action**: Navigate to operations, check in a new vehicle, and assign a wash worker to a bay.
3. **Action**: Check order history. Ensure the checkout displays `Sync Pending ⏳`.
4. **Action**: Re-enable Wi-Fi / Restore cell connection.
5. **Pass Criteria**:
   * The background sync engine wakes up automatically within 2 seconds of connection restoration.
   * The sale is synced chronologically first to Convex, and the status transitions to `Paid ✅`.
   * The operations queue check-in and worker assignment mutations are dispatched next.
   * A native success toast appears: *"Synced 1 sale and 2 operations successfully! ⚡"*.

### Test Scenario C: Session Exit and Clean PIN Re-authentication
1. **Action**: Enable a 4-digit PIN in settings. Logout of the terminal session using Settings > Sign Out.
2. **Action**: Log in with a different user credential.
3. **Pass Criteria**:
   * The old PIN is completely wiped from `SecureStore`.
   * The new user is not locked out by the previous cashier's passcode, but can choose to establish their own PIN securely.
