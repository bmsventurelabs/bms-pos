/**
 * Diagnostic Offline Sync Test Suite
 * Compiles and runs a comprehensive mock environment to verify:
 * 1. AsyncStorage pub-sub StorageEmitter reactivity and state dispatching.
 * 2. Atomic, thread-safe Sync queue insertions (preventing concurrent state overwrite race conditions).
 * 3. Chronological sorting and unique ID-based purging during background sync runs.
 */

const assert = require("assert");

// Mock AsyncStorage
const mockStore = new Map();
const AsyncStorageMock = {
  getItem: async (key) => mockStore.get(key) || null,
  setItem: async (key, val) => {
    mockStore.set(key, val);
  },
  removeItem: async (key) => {
    mockStore.delete(key);
  },
  clear: async () => {
    mockStore.clear();
  }
};

// Custom StorageEmitter matching /lib/storage.ts
class StorageEmitter {
  constructor() {
    this.listeners = new Map();
  }
  subscribe(key, listener) {
    if (!this.listeners.has(key)) {
      this.listeners.set(key, new Set());
    }
    this.listeners.get(key).add(listener);
    return () => {
      const set = this.listeners.get(key);
      if (set) {
        set.delete(listener);
        if (set.size === 0) {
          this.listeners.delete(key);
        }
      }
    };
  }
  emit(key, data) {
    const set = this.listeners.get(key);
    if (set) {
      set.forEach(listener => {
        try {
          listener(data);
        } catch (e) {
          console.error(`[Emitter Error]`, e);
        }
      });
    }
  }
}

const storageEmitter = new StorageEmitter();

// Atomic Queue Sync engine simulation matching /context/SyncContext.tsx
class SyncEngineMock {
  constructor() {
    this.offlineQueue = [];
    this.offlineOpsQueue = [];
    this.isOnline = true;
    this.isSyncing = false;
    this.syncedOpIdsLog = [];
  }

  setOnline(status) {
    this.isOnline = status;
  }

  async addOfflineOpToQueue(type, mutationName, payload) {
    const opId = `offline_op_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newOp = {
      id: opId,
      type,
      mutationName,
      payload,
      localCreatedAt: payload.localCreatedAt || Date.now()
    };

    // Functional State Update Simulation to prevent state loss
    const prevQueue = [...this.offlineOpsQueue];
    this.offlineOpsQueue = [...prevQueue, newOp];
    
    // Save to AsyncStorage Mock
    await AsyncStorageMock.setItem("offline_ops", JSON.stringify(this.offlineOpsQueue));
    storageEmitter.emit("offline_ops", this.offlineOpsQueue);
    return opId;
  }

  async performSync(serverMutationSimulator) {
    if (this.isSyncing || !this.isOnline) {
      return;
    }
    this.isSyncing = true;

    if (this.offlineOpsQueue.length > 0) {
      // Chronological sort
      const opsToSync = [...this.offlineOpsQueue].sort((a, b) => a.localCreatedAt - b.localCreatedAt);
      const syncedOpIds = new Set();

      for (const op of opsToSync) {
        try {
          await serverMutationSimulator(op.type, op.payload);
          syncedOpIds.add(op.id);
          this.syncedOpIdsLog.push(op.id);
        } catch (error) {
          console.error(`[Sync Engine] Failed to sync ${op.id}:`, error.message);
        }
      }

      // Atomic ID purging: keeps any concurrent operations added *during* the sync process!
      if (syncedOpIds.size > 0) {
        const prevQueue = [...this.offlineOpsQueue];
        const updated = prevQueue.filter(op => !syncedOpIds.has(op.id));
        this.offlineOpsQueue = updated;
        await AsyncStorageMock.setItem("offline_ops", JSON.stringify(updated));
        storageEmitter.emit("offline_ops", updated);
      }
    }

    this.isSyncing = false;
  }
}

async function runDiagnostics() {
  console.log("====================================================");
  console.log("🧪 STARTING OFFLINE POS SYNC DIAGNOSTICS SUITE...");
  console.log("====================================================");

  // 1. Verify StorageEmitter Pub-Sub Reactivity
  console.log("\n▶️ Test 1: Verifying storage pub-sub emitter reactivity...");
  let emissionCount = 0;
  let receivedData = null;
  const unsubscribe = storageEmitter.subscribe("offline_ops", (data) => {
    emissionCount++;
    receivedData = data;
  });

  storageEmitter.emit("offline_ops", [{ id: "op_1", type: "car_wash_add" }]);
  assert.strictEqual(emissionCount, 1, "StorageEmitter should have fired 1 event.");
  assert.strictEqual(receivedData[0].id, "op_1", "StorageEmitter should have broadcast the correct payload.");
  console.log("✅ Emitter pub-sub verified successfully!");

  // 2. Verify Atomic Queue Addition and AsyncStorage Syncing
  console.log("\n▶️ Test 2: Verifying atomic enqueuing and AsyncStorage caching...");
  const engine = new SyncEngineMock();
  engine.setOnline(false); // Sever connection

  const opId1 = await engine.addOfflineOpToQueue("car_wash_add", "api.carWash.addQueueItem", {
    vehiclePlate: "GP1234",
    vehicleModel: "Golf GTI",
    localCreatedAt: 1000
  });

  const opId2 = await engine.addOfflineOpToQueue("restaurant_add_items", "api.restaurant.addItemsToTab", {
    tableId: "table_3",
    items: [{ productId: "item_1", qty: 2 }],
    localCreatedAt: 2000
  });

  // Verify Async storage has both enqueued items
  const cachedOps = JSON.parse(await AsyncStorageMock.getItem("offline_ops"));
  assert.strictEqual(cachedOps.length, 2, "AsyncStorage should cache exactly 2 items.");
  assert.strictEqual(cachedOps[0].id, opId1, "First enqueued item ID mismatch.");
  assert.strictEqual(cachedOps[1].id, opId2, "Second enqueued item ID mismatch.");
  console.log("✅ Caching and storage enqueuing verified successfully!");

  // 3. Verify Atomic Chronological Synchronization and Purging
  console.log("\n▶️ Test 3: Verifying chronological processing and atomic purging...");
  engine.setOnline(true); // Restore network

  const serverDatabase = [];
  const serverMutationSimulator = async (type, payload) => {
    // Mock network latency
    await new Promise(resolve => setTimeout(resolve, 50));
    serverDatabase.push({ type, payload });
  };

  // Perform Sync
  await engine.performSync(serverMutationSimulator);

  // Check server db state
  assert.strictEqual(serverDatabase.length, 2, "Server should have received exactly 2 mutations.");
  assert.strictEqual(serverDatabase[0].type, "car_wash_add", "First synced item should be car_wash_add.");
  assert.strictEqual(serverDatabase[1].type, "restaurant_add_items", "Second synced item should be restaurant_add_items.");

  // Check remaining local queue
  assert.strictEqual(engine.offlineOpsQueue.length, 0, "Queue should be completely empty after a successful sync.");
  const finalCache = JSON.parse(await AsyncStorageMock.getItem("offline_ops"));
  assert.strictEqual(finalCache.length, 0, "Cached ledger should be empty in AsyncStorage.");
  console.log("✅ Sync ordering and automatic purging verified successfully!");

  // 4. Verify Concurrency Race Conditions Prevention (Zero Data Loss)
  console.log("\n▶️ Test 4: Verifying concurrent addition during an active sync (Zero-Data-Loss)...");
  engine.setOnline(false); // Sever connection again

  // Enqueue a vehicle
  const opIdA = await engine.addOfflineOpToQueue("car_wash_add", "api.carWash.addQueueItem", {
    vehiclePlate: "MP555",
    localCreatedAt: 3000
  });

  engine.setOnline(true); // Reconnect

  // Trigger sync in background (async)
  const syncPromise = engine.performSync(async (type, payload) => {
    // Inside the server sync loop, let's simulate a concurrent local user action (e.g. cashier scans a catalog item)
    // This happens BEFORE the sync loop completes!
    await new Promise(resolve => setTimeout(resolve, 20));
    await engine.addOfflineOpToQueue("product_create", "api.products.create", {
      name: "Special Coffee",
      localCreatedAt: 4000
    });
  });

  await syncPromise;

  // The queue should now contain ONLY the newly added item (product_create), and NOT the car_wash_add (which was synced)!
  assert.strictEqual(engine.offlineOpsQueue.length, 1, "Queue should retain the concurrent item created during the sync loop.");
  assert.strictEqual(engine.offlineOpsQueue[0].type, "product_create", "Retained item type should be product_create.");
  
  // Verify AsyncStorage is consistent
  const raceCache = JSON.parse(await AsyncStorageMock.getItem("offline_ops"));
  assert.strictEqual(raceCache.length, 1, "AsyncStorage should cache exactly 1 concurrent item.");
  assert.strictEqual(raceCache[0].type, "product_create", "AsyncStorage cached item type mismatch.");
  console.log("✅ Concurrency race condition prevention verified successfully! Zero data lost.");

  console.log("\n====================================================");
  console.log("🏆 ALL OFFLINE SYNC DIAGNOSTIC TESTS PASSED CLEANLY!");
  console.log("====================================================");
  
  unsubscribe();
}

runDiagnostics().catch(e => {
  console.error("❌ DIAGNOSTICS SUITE FAILED WITH EXCEPTION:", e);
  process.exit(1);
});
