# Implementation Plan: Offline-First POS & 4-Digit PIN Security Lock

This document maps out the step-by-step technical implementation phases for integrating offline-first transaction queues and a banking-grade PIN security lock. The execution is structured into **5 testable, independent phases** to ensure safety, robustness, and simple visual debugging.

---

## Architectural File Matrix

We will create and modify the following files across the mobile application:

| File Action | Path | Description |
| :--- | :--- | :--- |
| **[NEW]** | `apps/mobile/src/context/ConnectionContext.tsx` | Monitors internet status and displays the custom glassmorphism offline banner. |
| **[NEW]** | `apps/mobile/src/context/SyncContext.tsx` | Coordinates local AsyncStorage caches, transaction queues, and Convex syncer. |
| **[NEW]** | `apps/mobile/src/context/SecurityContext.tsx` | Observers AppState (background lock) and manages the 15-minute inactivity timer. |
| **[NEW]** | `apps/mobile/src/hooks/useOfflineQuery.ts` | Custom hook to intercept Convex queries with AsyncStorage fallbacks. |
| **[NEW]** | `apps/mobile/src/components/LockScreen.tsx` | Elegant, glassmorphic full-screen lock overlay with numeric keypad. |
| **[MODIFY]**| `apps/mobile/src/app/_layout.tsx` | Mounts Providers, sets up navigation root layers, and intercepts gestures. |
| **[MODIFY]**| `apps/mobile/src/app/(tabs)/index.tsx` | Integrates offline catalog queries and pulls caches instantly. |
| **[MODIFY]**| `apps/mobile/src/components/CheckoutWizard.tsx` | Bypasses direct cloud checkouts when offline, queueing transactions locally. |
| **[MODIFY]**| `apps/mobile/src/app/(tabs)/history.tsx` | Merges offline queue transactions into the active history list with indicators. |
| **[MODIFY]**| `apps/mobile/src/app/settings.tsx` | Adds PIN setup wizard, biometrics config, and custom duration settings. |

---

## Phase 1: Foundational Caching & Connectivity Infrastructure

In this phase, we establish the low-level adapters for network monitoring, storage read/writes, and state injection.

### Task 1.1: Connectivity Context & Status Listener
Create `ConnectionContext.tsx` leveraging `@react-native-community/netinfo`.
- **API Surface**:
  - `isOnline: boolean`
  - `connectionType: string | null`
- **Implementation Highlights**:
  - Reacts immediately to change triggers using `NetInfo.addEventListener`.
  - Injects a responsive, non-intrusive banner overlay at the bottom of the screen (styled with custom CSS/colors conforming to `theme-provider`) displaying `"Connection Severed • POS Operating Offline Mode"` when disconnected.

### Task 1.2: Local Storage Utility Wrappers
Create a unified utility `apps/mobile/src/lib/storage.ts` for handling data safely.
- **AsyncStorage Wrapper**:
  - `getCachedData<T>(key: string): Promise<T | null>`
  - `setCachedData<T>(key: string, data: T): Promise<void>`
  - `removeCachedData(key: string): Promise<void>`
- **SecureStore Wrapper**:
  - Encapsulates `SecureStore.setItemAsync`, `SecureStore.getItemAsync`, and `SecureStore.deleteItemAsync` with automatic error boundaries for biometrics and secret management.

### Phase 1 Verification Checklist
- [ ] Toggle Wi-Fi / cellular network on the emulator/device. Ensure `ConnectionContext` updates state reactively.
- [ ] Verify the visual connection banner is displayed at the bottom overlay of the active screen when offline and hidden when online.
- [ ] Run test scripts reading/writing dummy JSON structures through both `AsyncStorage` and `SecureStore` to ensure file read/write success without platform crashes.

---

## Phase 2: Offline-First Data Caching & Query Enhancements

Integrate high-speed local loading for the catalog database, customer books, and active memberships.

### Task 2.1: Custom `useOfflineQuery` React Hook
Create `apps/mobile/src/hooks/useOfflineQuery.ts` mapping:
```typescript
export function useOfflineQuery<T>(
  queryRef: any,
  args: any,
  cacheKey: string
): { data: T | undefined; isLoading: boolean; isOfflineData: boolean }
```
- **Execution Lifecycle**:
  1. Instantly tries to load JSON data from `AsyncStorage.getItem(cacheKey)` and returns it, preventing blank screens or loading skeletons.
  2. If the client is online, triggers the normal Convex `useQuery(queryRef, args)`.
  3. Once the fresh Convex query returns, automatically overwrites the AsyncStorage cache for subsequent offline sessions.

### Task 2.2: Refactor Catalog & Checkout Customer Queries
- Refactor the products database fetching in `apps/mobile/src/app/(tabs)/index.tsx`:
  - Replace `useQuery(api.products.list, ...)` with `useOfflineQuery(api.products.list, ..., 'cache:products')`.
- Refactor customer query fields in `CheckoutWizard.tsx` and `catalog.tsx` using `useOfflineQuery` pointing to `'cache:customers'`.

### Phase 2 Verification Checklist
- [ ] Open the POS app with an online connection to populated databases. Confirm all items load and populate successfully.
- [ ] Close the application, disconnect Wi-Fi entirely, and reopen the app.
- [ ] Confirm catalog and customer names load **instantly** without showing loading spinners or network timeouts.

---

## Phase 3: Offline Checkout Queue & Background Synchronization

Enable transactions to be registered offline, queued locally, and synced transparently to Convex upon reconnection.

### Task 3.1: Create Sync Context & Order Queuer
Build `SyncContext.tsx` managing `offline_order_queue` array locally in AsyncStorage.
- **Queue Order Payload**:
  - `id`: Generates structural ID starting with `offline_order_${Date.now()}`.
  - `status`: Stored as `"pending_sync"`.
  - `payload`: Contains all payload options expected by `api.orders.create` mutation.

### Task 3.2: Refactor `CheckoutWizard.tsx` Submission Logic
Modify the transaction completion code (`handleProcessCheckout`):
- If `isOnline === false`:
  1. Compose the order object locally.
  2. Call `addOfflineOrderToQueue(orderObject)`.
  3. Show the success step (Step 3) in the Checkout wizard instantly.
  4. Show a toast: `"Checkout completed! Order saved to local sync ledger."`

### Task 3.3: Merge History Screen Ledger
Modify `apps/mobile/src/app/(tabs)/history.tsx`:
- Retrieve Convex online history list from `useQuery(api.orders.list)`.
- Retrieve local offline pending queue using `useOfflineQuery`.
- Merge both lists client-side, ordering them descending by creation date.
- Render pending orders at the top of the history feed marked with a distinctive yellow badge: `Sync Pending ⏳`.

### Task 3.4: Auto-Synchronization Thread
Implement the synchronization trigger in `SyncContext.tsx`:
- Monitors the `isOnline` flag.
- When `isOnline` transitions from `false` to `true`:
  1. Retrieve all entries in `offline_order_queue`.
  2. Loop through each entry, calling `api.orders.create` Convex mutation in series.
  3. On success, remove the transaction from the local queue database.
  4. Display progress status messages using the app toast system: `"Synced 3 offline sales successfully! ⚡"`

### Phase 3 Verification Checklist
- [ ] Disconnect internet connection on POS device.
- [ ] Populate a cart in POS home screen and proceed to complete a checkout. Ensure the wizard completes successfully.
- [ ] Open the **History Screen**; check that the newly placed order is present, displaying the correct items, pricing, and a yellow `Sync Pending` badge.
- [ ] Reconnect internet connection.
- [ ] Confirm a toast notification shows up stating database sync is successful. Check order list online to ensure entries exist inside the Convex Dashboard.

---

## Phase 4: PIN Security State, Background & Inactivity Observers

Establish reactive app-state interception and inactivity tracking to enforce device lock thresholds.

### Task 4.1: Create Security Context
Create `SecurityContext.tsx` implementing:
- State variables: `isLocked: boolean`, `hasPinSet: boolean`, `lockTimeout: number` (defaults to 15 minutes).
- PIN verification actions against `SecureStore` values.

### Task 4.2: Inactivity Detection Layer
Track all user touches globally to reset the auto-lock counter.
- **React Native Touch Interception**:
  - In `apps/mobile/src/app/_layout.tsx`, wrap the entire inner layout within a standard `PanResponder` tracking touch signals:
  ```typescript
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        resetInactivityTimer();
        return false; // Propagate gestures normally to children
      },
    })
  ).current;
  ```
  - `resetInactivityTimer()`: Clears the active `setTimeout` thread and restarts a new timer pointing to the lock timeout (e.g. 15 minutes).

### Task 4.3: AppState Observer (Background State Handler)
Handle app lifecycle backgrounding/foregrounding.
- In `SecurityContext.tsx`, hook into `AppState.addEventListener('change', (nextState) => { ... })`:
  - When state changes from `active` to `background` or `inactive`:
    - Record a high-precision timestamp to AsyncStorage (`app_backgrounded_at`).
  - When state changes from `background` to `active`:
    - Fetch `app_backgrounded_at` timestamp.
    - If the time elapsed in the background exceeds 5 seconds, immediately set `isLocked = true` to force PIN verification.

### Phase 4 Verification Checklist
- [ ] Set testing lock timeout limit to **10 seconds** in Settings. Let the app sit without touches. Verify it automatically toggles the `isLocked` flag.
- [ ] Touch the screen continuously. Ensure the timer reset keeps the app unlocked.
- [ ] Minimize the POS app, wait 10 seconds, open it, and verify that it requires a PIN immediately.

---

## Phase 5: LockScreen Overlay UI & Configurations Wizard

Design and mount the premium LockScreen overlay UI and construct the settings management portal.

### Task 5.1: High-Fidelity LockScreen Component (`LockScreen.tsx`)
Create a custom component `apps/mobile/src/components/LockScreen.tsx` rendering:
- **Background**: Glassmorphic blur using `expo-glass-effect` overlay or dark translucent gradient layout.
- **PIN Dot indicators**: Horizontal layout representing the 4-digit input (empty circles filled with a solid dot `●` as the user types).
- **Physical-Looking Numeric Pad**: Large circular numeric touch targets (0-9, clear, and backspace).
- **Security Actions**:
  - Shakes the input dot array using `Animated` or `Reanimated` layout springs when an invalid PIN is entered, accompanied by a subtle red color transition.
  - Generates touch haptic vibrations on numeric entry presses.
  - Safe Logout button at the bottom of the lock screen viewport as an exit option.

### Task 5.2: Settings Management Wizard
Integrate management controls into `apps/mobile/src/app/settings.tsx`:
- **Enrollment Flow**: If no PIN exists, guides user: `"Setup Security PIN"` -> PIN Entry Keypad -> Verify Keypad -> Write SecureStore token.
- **Change Settings Portal**: Allows switching PIN, adjusting inactivity timeouts (Immediately, 5 Min, 15 Min, 30 Min), and toggling biometric FaceID validation locks.

### Task 5.3: Outermost Layout Overlay Mount
In `apps/mobile/src/app/_layout.tsx`, wrap the standard stack navigator with the `SecurityProvider` and evaluate locking state:
```tsx
const { isLocked, hasPinSet } = useSecurity();

return (
  <View style={{ flex: 1 }} {...panResponder.panHandlers}>
    <Stack>
       {/* Screens */}
    </Stack>
    {isLocked && hasPinSet && <LockScreen />}
  </View>
);
```

### Phase 5 Verification Checklist
- [ ] Perform onboarding setup of a new 4-digit PIN in the app's settings section.
- [ ] Close and re-open the application. Verify the blurred glass `LockScreen` replaces the screen viewport immediately.
- [ ] Enter an invalid PIN sequence. Ensure dot structures shake red and haptics trigger.
- [ ] Enter the correct PIN sequence. Ensure the overlay disappears instantly with a smooth fade animation, revealing the POS register.
- [ ] Test the "Sign Out" bypass button on the LockScreen to verify it clears the Convex session cleanly when confirmed.
