import React, { createContext, useContext, useState, useEffect } from "react";
import { useMutation } from "convex/react";
import { useConnection } from "./ConnectionContext";
import { useOrganization } from "./OrganizationContext";
import { useToast } from "../components/ui/Toast";
import { getCachedData, setCachedData } from "../lib/storage";
import { api } from "../../../../convex/_generated/api";

const deepReplaceValue = (obj: any, targetValue: string, newValue: string): any => {
  if (obj === null || obj === undefined) {
    return obj;
  }
  if (typeof obj === "string") {
    return obj === targetValue ? newValue : obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(item => deepReplaceValue(item, targetValue, newValue));
  }
  if (typeof obj === "object") {
    const updated: any = {};
    for (const key of Object.keys(obj)) {
      updated[key] = deepReplaceValue(obj[key], targetValue, newValue);
    }
    return updated;
  }
  return obj;
};

const updateLocalCacheId = async (cacheKey: string, tempId: string, serverId: string) => {
  try {
    const cached = await getCachedData<any[]>(cacheKey);
    if (cached) {
      const updated = cached.map(item => {
        if (item._id === tempId) {
          return { ...item, _id: serverId };
        }
        return item;
      });
      await setCachedData(cacheKey, updated);
    }
  } catch (err) {
    console.error(`[Sync Engine] Failed to update local cache ID for ${tempId}:`, err);
  }
};

const isFatalSyncError = (error: any): boolean => {
  if (!error || !error.message) {
    return false;
  }
  const msg = error.message;

  // Fatal validation or schema mismatch errors
  if (msg.includes("ArgumentValidationError")) {
    return true;
  }

  // Business logic rejection patterns that will never succeed on replay
  const fatalPatterns = [
    "exceeds credit limit",
    "insufficient credit",
    "already paid",
    "already booked",
    "double booking",
    "not found in this organisation",
    "not found",
    "already exists",
    "unauthorized",
    "insufficient permissions",
    "cannot remove the organisation owner",
    "pin must be",
    "invalid status",
    "transition not allowed",
    "cannot transition",
    "incorrect code",
    "expired",
    "unauthenticated",
  ];

  return fatalPatterns.some(pattern => msg.toLowerCase().includes(pattern.toLowerCase()));
};

export interface OfflineOrder {
  id: string;
  status: "pending_sync";
  payload: any;
}

export interface OfflineOp {
  id: string;
  type: 
    | "car_wash_add" 
    | "car_wash_assign" 
    | "car_wash_status" 
    | "salon_booking" 
    | "customer_create" 
    | "customer_update"
    | "customer_credit_limit" 
    | "customer_repay" 
    | "customer_charge"
    | "restaurant_add_items"
    | "restaurant_table_status"
    | "salon_status"
    | "salon_assign"
    | "product_create"
    | "product_update"
    | "product_delete"
    | "expense_create"
    | "expense_delete"
    | "online_order_create"
    | "order_fulfillment_update"
    | "category_create"
    | "category_update"
    | "category_archive"
    | "order_pay";
  mutationName: string;
  payload: any;
  localCreatedAt: number;
}

interface SyncContextType {
  offlineQueue: OfflineOrder[];
  offlineOpsQueue: OfflineOp[];
  addOfflineOrderToQueue: (payload: any) => Promise<string>;
  addOfflineOpToQueue: (type: OfflineOp["type"], mutationName: string, payload: any) => Promise<string>;
  isSyncing: boolean;
  triggerManualSync: () => Promise<void>;
}

const SyncContext = createContext<SyncContextType | undefined>(undefined);

export const SyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isOnline } = useConnection();
  const { activeOrgId } = useOrganization();
  const { showToast } = useToast();
  
  const [offlineQueue, setOfflineQueue] = useState<OfflineOrder[]>([]);
  const [offlineOpsQueue, setOfflineOpsQueue] = useState<OfflineOp[]>([]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // Convex mutations
  const createOrder = useMutation(api.orders.create);
  const payOrder = useMutation(api.orders.pay);
  const addQueueItem = useMutation(api.carWash.addQueueItem);
  const assignWasherAndBay = useMutation(api.carWash.assignWasherAndBay);
  const updateStatus = useMutation(api.carWash.updateStatus);
  const createSalonBooking = useMutation(api.salon.createBooking);
  const createCustomer = useMutation(api.customers.create);
  const updateCustomer = useMutation(api.customers.update);
  const updateCreditLimit = useMutation(api.customers.updateCreditLimit);
  const recordPayment = useMutation(api.customers.recordPayment);
  const adjustDebt = useMutation(api.customers.adjustDebt);
  
  // Restaurant mutations
  const addItemsToTab = useMutation(api.restaurant.addItemsToTab);
  const updateTableStatus = useMutation(api.restaurant.updateTableStatus);
  
  // Salon scheduler mutations
  const updateSalonBookingStatus = useMutation(api.salon.updateBookingStatus);
  const assignSalonStylist = useMutation(api.salon.assignStylist);

  // Product catalogue mutations
  const createProduct = useMutation(api.products.create);
  const updateProduct = useMutation(api.products.update);
  const removeProduct = useMutation(api.products.remove);

  // Expense/Category mutations
  const createExpense = useMutation(api.expenses.createExpense);
  const createCategory = useMutation(api.expenses.createCategory);
  const archiveCategory = useMutation(api.expenses.archiveCategory);
  const updateCategory = useMutation(api.expenses.updateCategory);
  const removeExpense = useMutation(api.expenses.removeExpense);
  const createOnlineOrder = useMutation(api.orders.createOnlineOrder);
  const updateFulfillmentStatus = useMutation(api.orders.updateFulfillmentStatus);

  const cacheKey = activeOrgId ? `offline_orders:${activeOrgId}` : "";
  const opsCacheKey = activeOrgId ? `offline_ops:${activeOrgId}` : "";

  // Load offline orders queue on organization mount or change
  useEffect(() => {
    if (!cacheKey) {
      setOfflineQueue([]);
      return;
    }

    let isMounted = true;
    async function loadQueue() {
      const cached = await getCachedData<OfflineOrder[]>(cacheKey);
      if (isMounted) {
        setOfflineQueue(cached || []);
      }
    }
    loadQueue();

    return () => {
      isMounted = false;
    };
  }, [cacheKey]);

  // Load offline operations queue on organization mount or change
  useEffect(() => {
    if (!opsCacheKey) {
      setOfflineOpsQueue([]);
      return;
    }

    let isMounted = true;
    async function loadOpsQueue() {
      const cached = await getCachedData<OfflineOp[]>(opsCacheKey);
      if (isMounted) {
        setOfflineOpsQueue(cached || []);
      }
    }
    loadOpsQueue();

    return () => {
      isMounted = false;
    };
  }, [opsCacheKey]);

  // Timeout helper — prevents sync mutations from hanging forever if connection drops mid-sync
  const SYNC_MUTATION_TIMEOUT_MS = 10000;
  const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T> =>
    Promise.race([
      promise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Sync mutation timed out after ${ms}ms`)), ms)
      ),
    ]);

  // Dispatch individual operational mutations
  const executeMutation = async (type: OfflineOp["type"], payload: any) => {
    const { tempId, tempCustomerId, ...convexPayload } = payload || {};

    const run = (): Promise<any> => {
      switch (type) {
        case "car_wash_add":
          return addQueueItem(convexPayload);
        case "car_wash_assign":
          return assignWasherAndBay(convexPayload);
        case "car_wash_status":
          return updateStatus(convexPayload);
        case "salon_booking":
          return createSalonBooking(convexPayload);
        case "customer_create":
          return createCustomer(convexPayload);
        case "customer_update":
          return updateCustomer(convexPayload);
        case "customer_credit_limit":
          return updateCreditLimit(convexPayload);
        case "customer_repay":
          return recordPayment(convexPayload);
        case "customer_charge":
          return adjustDebt(convexPayload);
        case "restaurant_add_items": {
          const { localCreatedAt, ...restPayload } = convexPayload;
          return addItemsToTab(restPayload);
        }
        case "restaurant_table_status":
          return updateTableStatus(convexPayload);
        case "salon_status":
          return updateSalonBookingStatus(convexPayload);
        case "salon_assign":
          return assignSalonStylist(convexPayload);
        case "product_create":
          return createProduct(convexPayload);
        case "product_update":
          return updateProduct(convexPayload);
        case "product_delete": {
          const { localCreatedAt, ...deletePayload } = convexPayload;
          return removeProduct(deletePayload);
        }
        case "expense_create":
          return createExpense(convexPayload);
        case "expense_delete":
          return removeExpense(convexPayload);
        case "online_order_create":
          return createOnlineOrder(convexPayload);
        case "order_fulfillment_update":
          return updateFulfillmentStatus(convexPayload);
        case "category_create": {
          const { tempId: unusedTempId, ...categoryPayload } = convexPayload;
          return createCategory(categoryPayload);
        }
        case "category_update":
          return updateCategory(convexPayload);
        case "category_archive":
          return archiveCategory(convexPayload);
        case "order_pay":
          return payOrder(convexPayload);
        default:
          throw new Error(`Unsupported mutation type: ${type}`);
      }
    };
    return withTimeout(run(), SYNC_MUTATION_TIMEOUT_MS);
  };

  // Synchronize orders and operations to Convex cloud (atomic transaction safety)
  const performSync = async () => {
    if (isSyncing || !isOnline || !activeOrgId) {
      return;
    }

    setIsSyncing(true);
    let ordersSyncedCount = 0;
    let opsSyncedCount = 0;

    let currentOrders = [...offlineQueue];

    // 1. Sync secondary operations chronologically first (using atomic unique ID filtering)
    if (offlineOpsQueue.length > 0 && opsCacheKey) {
      const opsToSync = [...offlineOpsQueue].sort((a, b) => a.localCreatedAt - b.localCreatedAt);
      const syncedOpIds = new Set<string>();

      for (let i = 0; i < opsToSync.length; i++) {
        const op = opsToSync[i];
        try {
          const resultId = await executeMutation(op.type, op.payload);
          syncedOpIds.add(op.id);
          opsSyncedCount++;

          // ID translation logic: if this was a product or customer creation,
          // find and replace the temporary ID with the real server ID in subsequent ops and orders.
          if (op.type === "product_create" && op.payload.tempId && resultId) {
            const tempId = op.payload.tempId;
            console.log(`[Sync Engine] Translating product tempId ${tempId} -> ${resultId}`);
            
            // Replace in remaining operations in the queue
            for (let j = i + 1; j < opsToSync.length; j++) {
              opsToSync[j].payload = deepReplaceValue(opsToSync[j].payload, tempId, resultId);
            }
            // Replace in orders
            currentOrders = deepReplaceValue(currentOrders, tempId, resultId);

            // Update local products cache
            if (activeOrgId) {
              await updateLocalCacheId(`cache:products:${activeOrgId}`, tempId, resultId);
            }
          } else if (op.type === "customer_create" && op.payload.tempCustomerId && resultId) {
            const tempCustomerId = op.payload.tempCustomerId;
            console.log(`[Sync Engine] Translating customer tempId ${tempCustomerId} -> ${resultId}`);

            // Replace in remaining operations in the queue
            for (let j = i + 1; j < opsToSync.length; j++) {
              opsToSync[j].payload = deepReplaceValue(opsToSync[j].payload, tempCustomerId, resultId);
            }
            // Replace in orders
            currentOrders = deepReplaceValue(currentOrders, tempCustomerId, resultId);

            // Update local customers cache
            if (activeOrgId) {
              await updateLocalCacheId(`cache:customers:${activeOrgId}`, tempCustomerId, resultId);
            }
          } else if (op.type === "car_wash_add" && op.payload.tempId && resultId) {
            const tempId = op.payload.tempId;
            console.log(`[Sync Engine] Translating car wash tempId ${tempId} -> ${resultId}`);

            // Replace in remaining operations in the queue
            for (let j = i + 1; j < opsToSync.length; j++) {
              opsToSync[j].payload = deepReplaceValue(opsToSync[j].payload, tempId, resultId);
            }
            // Replace in orders
            currentOrders = deepReplaceValue(currentOrders, tempId, resultId);

            // Update local car wash queue cache
            if (activeOrgId) {
              await updateLocalCacheId(`cache:carwash_queue:${activeOrgId}`, tempId, resultId);
            }
          } else if (op.type === "salon_booking" && op.payload.tempId && resultId) {
            const tempId = op.payload.tempId;
            console.log(`[Sync Engine] Translating salon booking tempId ${tempId} -> ${resultId}`);

            // Replace in remaining operations in the queue
            for (let j = i + 1; j < opsToSync.length; j++) {
              opsToSync[j].payload = deepReplaceValue(opsToSync[j].payload, tempId, resultId);
            }
            // Replace in orders
            currentOrders = deepReplaceValue(currentOrders, tempId, resultId);

            // Update local salon bookings cache
            if (activeOrgId) {
              await updateLocalCacheId(`cache:salon_bookings:${activeOrgId}`, tempId, resultId);
            }
          } else if (op.type === "category_create" && op.payload.tempId && resultId) {
            const tempId = op.payload.tempId;
            console.log(`[Sync Engine] Translating category tempId ${tempId} -> ${resultId}`);

            // Replace in remaining operations in the queue
            for (let j = i + 1; j < opsToSync.length; j++) {
              opsToSync[j].payload = deepReplaceValue(opsToSync[j].payload, tempId, resultId);
            }

            // Update local categories cache
            if (activeOrgId) {
              await updateLocalCacheId(`cache:expense_categories:${activeOrgId}`, tempId, resultId);
            }
          } else if (op.type === "expense_create" && op.payload.tempId && resultId) {
            const tempId = op.payload.tempId;
            console.log(`[Sync Engine] Translating expense tempId ${tempId} -> ${resultId}`);

            for (let j = i + 1; j < opsToSync.length; j++) {
              opsToSync[j].payload = deepReplaceValue(opsToSync[j].payload, tempId, resultId);
            }
            currentOrders = deepReplaceValue(currentOrders, tempId, resultId);

            if (activeOrgId) {
              await updateLocalCacheId(`cache:expenses:${activeOrgId}`, tempId, resultId);
            }
          } else if (op.type === "online_order_create" && op.payload.tempId && resultId) {
            const tempId = op.payload.tempId;
            console.log(`[Sync Engine] Translating online order tempId ${tempId} -> ${resultId}`);

            for (let j = i + 1; j < opsToSync.length; j++) {
              opsToSync[j].payload = deepReplaceValue(opsToSync[j].payload, tempId, resultId);
            }
            currentOrders = deepReplaceValue(currentOrders, tempId, resultId);

            if (activeOrgId) {
              await updateLocalCacheId(`cache:orders:${activeOrgId}`, tempId, resultId);
            }
          }
        } catch (error: any) {
          console.error(`[Sync Engine] Failed to sync operation ${op.id} (${op.type}):`, error);
          if (isFatalSyncError(error)) {
            console.warn(`[Sync Engine] Discarding corrupt operation ${op.id} due to fatal validation or business logic error: ${error.message}`);
            syncedOpIds.add(op.id);
          }
        }
      }

      // Update state and storage after replaying operations
      if (syncedOpIds.size > 0) {
        setOfflineOpsQueue(prevQueue => {
          const remainingOps = opsToSync.filter(op => !syncedOpIds.has(op.id));
          setCachedData(opsCacheKey, remainingOps);
          return remainingOps;
        });
      }

      // Write updated/translated orders back to state and storage (in case any IDs were translated)
      if (cacheKey) {
        setOfflineQueue(prevQueue => {
          setCachedData(cacheKey, currentOrders);
          return currentOrders;
        });
      }
    }

    // 2. Sync retail orders second (using atomic unique ID filtering)
    if (currentOrders.length > 0 && cacheKey) {
      const queueToSync = [...currentOrders];
      const syncedOrderIds = new Set<string>();

      for (const order of queueToSync) {
        try {
          await withTimeout(createOrder(order.payload), SYNC_MUTATION_TIMEOUT_MS);
          syncedOrderIds.add(order.id);
          ordersSyncedCount++;
        } catch (error: any) {
          console.error(`[Sync Engine] Failed to sync order ${order.id}:`, error);
          if (isFatalSyncError(error)) {
            console.warn(`[Sync Engine] Discarding corrupt order ${order.id} due to fatal validation or business logic error: ${error.message}`);
            syncedOrderIds.add(order.id);
          }
        }
      }

      if (syncedOrderIds.size > 0) {
        setOfflineQueue(prevQueue => {
          const updated = prevQueue.filter(order => !syncedOrderIds.has(order.id));
          setCachedData(cacheKey, updated);
          return updated;
        });
      }
    }

    // 3. Trigger Toast reports on sync completion
    if (ordersSyncedCount > 0 || opsSyncedCount > 0) {
      const parts = [];
      if (ordersSyncedCount > 0) {
        parts.push(`${ordersSyncedCount} ${ordersSyncedCount === 1 ? "sale" : "sales"}`);
      }
      if (opsSyncedCount > 0) {
        parts.push(`${opsSyncedCount} ${opsSyncedCount === 1 ? "operation" : "operations"}`);
      }
      showToast(
        `Synced ${parts.join(" and ")} successfully! ⚡`,
        "success"
      );
    }
    
    setIsSyncing(false);
  };

  // Trigger auto sync on online transition or whenever queue changes while online
  useEffect(() => {
    if (isOnline && (offlineQueue.length > 0 || offlineOpsQueue.length > 0) && !isSyncing) {
      performSync();
    }
  }, [isOnline, offlineQueue.length, offlineOpsQueue.length]);

  const addOfflineOrderToQueue = async (payload: any): Promise<string> => {
    if (!cacheKey) {
      throw new Error("No active organisation selected to queue order");
    }

    const orderId = `offline_order_${Date.now()}`;
    const newOrder: OfflineOrder = {
      id: orderId,
      status: "pending_sync",
      payload: {
        ...payload,
        localCreatedAt: payload.localCreatedAt || Date.now(),
      },
    };

    setOfflineQueue(prevQueue => {
      const updated = [...prevQueue, newOrder];
      setCachedData(cacheKey, updated);
      return updated;
    });

    return orderId;
  };

  const addOfflineOpToQueue = async (
    type: OfflineOp["type"],
    mutationName: string,
    payload: any
  ): Promise<string> => {
    if (!opsCacheKey) {
      throw new Error("No active organisation selected to queue operation");
    }

    const opId = `offline_op_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newOp: OfflineOp = {
      id: opId,
      type,
      mutationName,
      payload: {
        ...payload,
        localCreatedAt: payload.localCreatedAt || Date.now(),
      },
      localCreatedAt: payload.localCreatedAt || Date.now(),
    };

    setOfflineOpsQueue(prevQueue => {
      const updated = [...prevQueue, newOp];
      setCachedData(opsCacheKey, updated);
      return updated;
    });

    return opId;
  };

  const triggerManualSync = async () => {
    if (!isOnline) {
      showToast("Cannot sync: device is currently offline", "error");
      return;
    }
    await performSync();
  };

  return (
    <SyncContext.Provider
      value={{
        offlineQueue,
        offlineOpsQueue,
        addOfflineOrderToQueue,
        addOfflineOpToQueue,
        isSyncing,
        triggerManualSync,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
};

export const useSync = () => {
  const context = useContext(SyncContext);
  if (context === undefined) {
    throw new Error("useSync must be used within a SyncProvider");
  }
  return context;
};

