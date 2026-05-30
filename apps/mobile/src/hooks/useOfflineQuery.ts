import { useState, useEffect } from "react";
import { useQuery } from "convex/react";
import { getCachedData, setCachedData, storageEmitter } from "../lib/storage";
import { useConnection } from "../context/ConnectionContext";
import { useSync } from "../context/SyncContext";

/**
 * Custom React hook to intercept Convex queries with AsyncStorage fallbacks.
 * Enables instant data loads (preventing skeletons/spinners) and fully offline query capabilities.
 * 
 * @param queryRef The Convex query reference (e.g., api.products.list)
 * @param args The query arguments, or "skip" to skip execution
 * @param cacheKey The unique AsyncStorage key used to cache these specific query results
 */
export function useOfflineQuery<T>(
  queryRef: any,
  args: any,
  cacheKey: string
): { data: T | undefined; isLoading: boolean; isOfflineData: boolean } {
  const isSkipped = args === "skip";
  
  // Dynamic network reachability status
  const { isOnline } = useConnection();
  const { offlineQueue, offlineOpsQueue, isSyncing } = useSync();

  // Determine if there are active unsynced offline operations that could conflict with this cacheKey
  const hasUnsyncedOperations = (() => {
    // If currently performing a sync, hold cache updates to prevent flashing of stale data
    if (isSyncing) return true;

    // Check targeted resource categories
    if (cacheKey.includes("products")) {
      return offlineOpsQueue.some(op => op.type.startsWith("product"));
    }
    if (cacheKey.includes("customers")) {
      return offlineOpsQueue.some(op => op.type.startsWith("customer"));
    }
    if (cacheKey.includes("orders")) {
      return offlineQueue.length > 0;
    }
    if (cacheKey.includes("carWash")) {
      return offlineOpsQueue.some(op => op.type.startsWith("car_wash"));
    }
    if (cacheKey.includes("salon")) {
      return offlineOpsQueue.some(op => op.type.startsWith("salon"));
    }
    if (cacheKey.includes("restaurant") || cacheKey.includes("tables")) {
      return offlineOpsQueue.some(op => op.type.startsWith("restaurant"));
    }

    // Default fallback: if any operation or order is unsynced, hold
    return offlineOpsQueue.length > 0 || offlineQueue.length > 0;
  })();

  // 1. Unconditionally execute the standard Convex useQuery hook
  const queryData = useQuery(queryRef, isSkipped ? "skip" : args) as T | undefined;

  // 2. Maintain local cache state loaded from AsyncStorage
  const [cachedData, setCachedDataState] = useState<T | undefined>(undefined);

  // 3. Load initial cached data and subscribe to storageEmitter events
  useEffect(() => {
    if (isSkipped) {
      setCachedDataState(undefined);
      return;
    }

    let isMounted = true;
    async function loadCache() {
      const cached = await getCachedData<T>(cacheKey);
      if (isMounted) {
        // Fix endless loading freeze: set to null if there is no cache
        setCachedDataState(cached !== null ? cached : (null as any));
      }
    }
    
    loadCache();

    // Subscribe to reactive cache writes on this key!
    const unsubscribe = storageEmitter.subscribe(cacheKey, (newData) => {
      if (isMounted) {
        setCachedDataState(newData !== null ? newData : (null as any));
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [cacheKey, isSkipped]);

  // 4. Overwrite AsyncStorage cache whenever fresh, live Convex data arrives
  useEffect(() => {
    if (isSkipped || queryData === undefined) {
      return;
    }
    
    // Hold cache overwrites from server if there are pending offline mutations for this entity type
    if (hasUnsyncedOperations) {
      return;
    }
    
    setCachedDataState(queryData);
    setCachedData(cacheKey, queryData);
  }, [queryData, cacheKey, isSkipped, hasUnsyncedOperations]);

  // 5. Determine status flags and target data
  // When offline, we prefer cachedData (to capture optimistic offline updates), even if Convex retains the stale queryData in memory
  const data = (isOnline && queryData !== undefined) ? queryData : (cachedData || undefined);
  const isLoading = !isSkipped && (isOnline ? (queryData === undefined && cachedData === undefined) : cachedData === undefined);
  const isOfflineData = !isOnline;

  return {
    data,
    isLoading,
    isOfflineData,
  };
}
