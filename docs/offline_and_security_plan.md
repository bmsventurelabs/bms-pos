# Architectural Plan: Offline-First Capabilities & 4-Digit PIN Security Lock

This document outlines the detailed technical design, architectural patterns, and file structure to implement offline-first POS capabilities and banking-grade PIN security locks in the BMS POS React Native (Expo) mobile application.

---

## Part 1: Offline-First Capabilities Architecture

### 1. The Core Objective
Point-of-Sale (POS) devices must never halt operations due to intermittent internet connection. A cashier must be able to:
1. **Browse the catalogue** (products and services) without a loading delay, even when completely disconnected.
2. **Add items to the cart** and check out to complete a sale while offline.
3. **Link customers** to the order if they are already stored locally.
4. **View transaction history**, showing both successfully synced orders and pending offline transactions.
5. **Synchronize transactions automatically** in the background once internet connectivity is restored, resolving any data conflicts gracefully.

### 2. Tech Stack & Existing Packages
The mobile application already has all necessary dependencies installed in `apps/mobile/package.json`:
- **State & Cloud Storage**: `convex` (for real-time cloud data streams).
- **Local Persistence (Unsecured)**: `@react-native-async-storage/async-storage` (ideal for larger JSON caches, e.g., catalogues, order list).
- **Local Persistence (Secured)**: `expo-secure-store` (for credentials, auth state, and active org tokens).
- **Network Status Monitoring**: `@react-native-community/netinfo` (listens to connection changes reactively).

### 3. Key Architecture & Data Flow

```mermaid
graph TD
    A[React Components: POS, Catalog, CRM] --> B{Network Status Hook}
    B -- Online --> C[Fetch from Convex / Update Local Cache]
    B -- Offline --> D[Fetch from AsyncStorage Cache]
    
    E[Checkout Action] --> F{Network Status}
    F -- Online --> G[Trigger api.orders.create Mutation]
    F -- Offline --> H[Save Order to Local AsyncStorage Sync Queue]
    
    H --> I[History Screen: Shows 'Pending Sync ⏳']
    
    J[SyncManager: Listens to Network Restoration] --> K{Network Online & Queue Not Empty?}
    K -- Yes --> L[Push Offline Orders to Convex]
    L -- Success --> M[Remove from Local Queue / Update History to 'Paid ✅']
```

---

### 4. Detailed Component Design (Offline)

#### A. Global Connectivity Provider (`ConnectionContext.tsx`)
Create a high-level React Context that polls and listens to `NetInfo` state. It exposes simple APIs for the entire app.
- **Path**: `apps/mobile/src/context/ConnectionContext.tsx`
- **State**:
  - `isOnline: boolean`
  - `connectionType: string | null`
- **Features**:
  - Renders a floating, premium, non-intrusive offline indicator (e.g. glassmorphic badge "Offline Mode • Changes will sync later") at the bottom of the screen when disconnected.

#### B. Unified Data Hooks (`useOfflineQuery.ts`)
Instead of rewriting screen logic, wrap the standard `useQuery` from Convex with local storage fallbacks.
- **Path**: `apps/mobile/src/hooks/useOfflineQuery.ts`
- **Behavior**:
  - **Read**: Returns the cached AsyncStorage data immediately to avoid any screen flashes or loading indicators. Simultaneously fetches from Convex if `isOnline === true`.
  - **Write**: On a successful Convex fetch, write the JSON payload back to the local AsyncStorage cache.
  - **Keys**: `cache:products:${organisationId}`, `cache:customers:${organisationId}`, `cache:orders:${organisationId}`.

#### C. Offline Mutation Queue & Background Synchronizer (`SyncManager.tsx`)
A silent background coordinator mounted in the root layout (`_layout.tsx`).
- **Path**: `apps/mobile/src/context/SyncContext.tsx` & `apps/mobile/src/lib/sync.ts`
- **Local Database Keys**:
  - `offline_order_queue`: Array of offline completed transactions.
- **Order Structure (Offline)**:
  - Generates a temporary ID: `offline_${timestamp}_${random}`.
  - Keeps tracks of: `organisationId`, `customerId`, `items`, `subtotal`, `discount`, `total`, `paymentMethod`, `amountPaid`, `changeGiven`, `status: "pending_sync"`, `localCreatedAt`.
- **Sync Routine**:
  1. Triggered immediately when `isOnline` transitions to `true` or when the app is foregrounded.
  2. Grabs the array from `offline_order_queue`.
  3. Iterates and calls `api.orders.create` via standard Convex mutation.
  4. On server success, deletes the corresponding record from `offline_order_queue`.
  5. Shows a native-style progress toast: `"Synced 3 offline transactions successfully! ⚡"`.

---

## Part 2: 4-Digit PIN Security Lock Architecture

### 1. The Core Objective
Protect the terminal's financial records and operations from unauthorized access (e.g. staff switching shifts, walking away from a counter, or leaving the phone unlocked) without logging them out from Convex.
- **Trigger A (Backgrounding)**: If the app is closed (minimized, screen locked, or switched away) and re-opened.
- **Trigger B (Inactivity)**: If the device registers no touch interactions for a continuous duration of 15 minutes.
- **Action**: Blur the screen or display a persistent full-screen overlay showing a sleek 4-digit PIN pad. The user cannot access any part of the POS until the correct PIN is inputted.

### 2. Tech Stack & Existing Packages
- **PIN Storage**: `expo-secure-store` (essential for secure, encrypted key-value storage).
- **Biometric Integration (Optional/Bonus)**: `expo-local-authentication` (for future upgrades to allow FaceID / TouchID bypass).
- **Navigation Interception**: `expo-router` and root layout overrides.

### 3. Detailed Component Design (PIN Lock)

```mermaid
graph TD
    A[User Activity & Touches] --> B[Reset 15-Min Timer]
    B -- Timer Expires --> C[Toggle isLocked = true]
    
    D[AppState Listener] --> E{App Backgrounded?}
    E -- Yes --> F[Store timestamp & Lock State]
    E -- Returned to Foreground --> G[Toggle isLocked = true]
    
    H[SecurityContext] --> I{isLocked === true?}
    I -- Yes --> J[Render Full-screen Premium LockScreen Overlay]
    I -- No --> K[Render Normal Stack Navigation]
```

---

#### A. Security State Coordinator (`SecurityContext.tsx`)
Create a context manager that encapsulates security timers, AppState listeners, and lock overlays.
- **Path**: `apps/mobile/src/context/SecurityContext.tsx`
- **State**:
  - `isLocked: boolean`
  - `hasPinSet: boolean`
  - `remainingTime: number`
- **Features**:
  - **AppState Listener**: Hooks into standard React Native `AppState.addEventListener('change', ...)`:
    - On transitioning to `background` or `inactive`, record a background timestamp.
    - On returning to `active`, compare current time with background timestamp. If backgrounded for more than a few seconds, immediately toggle `isLocked = true` to force prompt lock upon reopen.
  - **15-Min Inactivity Timer**:
    - Keeps a timer active. Resets the timer whenever a user activity event is dispatched.
    - To catch interactions globally in React Native, wrap the outermost node of the application (e.g., inside `_layout.tsx`) with a full-screen `GestureHandlerRootView` or a customized `PanResponder` touch listener that catches all bubbles/touches and invokes `resetInactivityTimer()`.
  - **PIN Verification**:
    - Reads the secure hash stored under `SecureStore.getItemAsync('user_security_pin')`.
    - Verification: Compares raw inputs. If matched, sets `isLocked = false` and resets the interaction timer.

#### B. Premium Lockscreen Interface (`LockScreen.tsx`)
A stunning, high-fidelity lock screen overlay that replaces the viewport when `isLocked === true`.
- **Path**: `apps/mobile/src/components/LockScreen.tsx`
- **Design Specifications**:
  - **Visuals**: Dark mode themed by default, sleek gradient backgrounds, elegant micro-animations for keyboard entry, subtle glassmorphism overlay using the preset `expo-glass-effect` or custom themed colors.
  - **PIN Inputs**: Adapts the existing `OtpInput.tsx` styled to 4 characters. Renders hollow secure dot symbols (`●` or customized shapes) as characters are entered.
  - **Tactile Keypad**: A custom 3x4 layout physical-looking numeric grid featuring large circular buttons with beautiful hover/press micro-animations.
  - **Safety/Authentication Outflow**:
    - A secondary button to sign out of the account (requires visual confirmation to prevent accidental clicks) in case the PIN is completely forgotten.
    - Gentle haptic feedback on button clicks via React Native `Vibration` module.
    - Error animations: Shake animation on the PIN dots if the entered combination is invalid.

#### C. Settings Configuration (`PINSettings.tsx` & Settings Page Modification)
Add custom sections within the `settings.tsx` page allowing merchants to manage their locking behavior.
- **Path**: `apps/mobile/src/app/settings.tsx` (modifications)
- **Controls**:
  - **Enable/Disable PIN Lock** (requires currently set PIN to disable).
  - **Create/Change Security PIN** (Guides user: "Enter New 4-Digit PIN" -> "Confirm PIN").
  - **Adjust Auto-Lock Duration** (Select: Immediately, 5 mins, 15 mins, 1 hour).

---

## Part 3: Proposed Directory & File Additions

Here is the exact file structural addition map proposed for this implementation:

```bash
apps/mobile/src/
├── context/
│   ├── ConnectionContext.tsx     # Holds NetInfo state & displays the offline banner
│   ├── SyncContext.tsx           # Coordinates cache synchronization & queues offline transactions
│   └── SecurityContext.tsx       # Oversees inactivity timers, background states, and PIN flags
│
├── hooks/
│   └── useOfflineQuery.ts        # Reusable cache-first wrapper hook for Convex queries
│
├── components/
│   ├── LockScreen.tsx            # Beautiful full-screen glassmorphic lock screen with keypad
│   └── OfflineBanner.tsx         # Tactile visual warning when net connection is severed
│
└── app/
    ├── _layout.tsx               # Register SecurityProvider, ConnectionProvider, and catch user touches
    └── settings.tsx              # Inject PIN security settings panel and biometrics config
```

---

## Part 4: Technical Verification & Robustness Plan

To ensure the features operate flawlessly, a dual automated & manual testing plan is proposed:

### 1. Simulated Offline Scenarios
- **Verification Command (Mobile Simulator/Device)**:
  - Turn off Wi-Fi / Simulator cellular connection.
  - Verify that the floating `OfflineBanner` renders smoothly with an animation.
  - Verify catalog item browsing works seamlessly, utilizing `AsyncStorage` caches.
  - Verify cart checkout flows do not crash, storing the transaction into `offline_order_queue` successfully and displaying a friendly sync-pending alert.
  - Verify orders show up in history with a yellow `Pending Sync ⏳` status.
  - Restore Wi-Fi / connection. Ensure all stored offline checkouts sync to Convex in chronological order and transition to `Paid ✅` state automatically.

### 2. PIN Locking Interactivity Scenarios
- **Background test**: Minimize the app, lock screen, wait 3 seconds, reopen, and ensure the full-screen `LockScreen` overlay renders instantly before any POS dashboard content flashes.
- **Inactivity test**: Set the lock timer to a fast testing interval (e.g. 10 seconds), wait without interacting, and ensure the lock screen launches correctly. Touch the screen and verify the timer is reset successfully.
- **Brute force resilience**: Ensure that entering an incorrect PIN triggers haptic feedback and a visual shake layout, blocking access, while correct PIN entry unlocks the app instantly.
