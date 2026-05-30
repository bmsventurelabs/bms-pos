import { useCallback, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { useConnection } from "../context/ConnectionContext";
import { useSync, type OfflineOp } from "../context/SyncContext";
import { useToast } from "../components/ui/Toast";

/** Sentinel value returned when a mutation is queued offline instead of executed live. */
export const QUEUED_OFFLINE = "queued_offline" as const;

/** Timeout error thrown when a mutation exceeds the configured deadline. */
class MutationTimeoutError extends Error {
  constructor(ms: number) {
    super(`Mutation timed out after ${ms}ms — treating as offline`);
    this.name = "MutationTimeoutError";
  }
}

interface OfflineOpConfig {
  /** The OfflineOp type key used by SyncContext (e.g. "product_create") */
  type: OfflineOp["type"];
  /** Human-readable mutation name for logging (e.g. "api.products.create") */
  mutationName: string;
}

interface UseOfflineMutationOptions<Args> {
  /**
   * If provided, mutations that fail due to timeout or pre-flight offline check
   * will automatically be enqueued to the offline sync queue.
   * Omit this to get timeout-only protection (e.g. for auth mutations).
   */
  offlineOp?: OfflineOpConfig;

  /**
   * Timeout in milliseconds before treating a mutation as an offline failure.
   * Default: 8000ms (8 seconds).
   */
  timeoutMs?: number;

  /**
   * Callback executed when a mutation is queued offline.
   * Use this for optimistic local cache updates (e.g. writing to AsyncStorage).
   */
  onOfflineQueue?: (args: Args) => Promise<void> | void;
}

/**
 * Offline-safe wrapper around Convex's `useMutation`.
 *
 * Solves the race condition where the app fires a Convex mutation during the
 * brief window between the network dropping and `ConnectionContext` detecting
 * the offline state. The Convex client retries indefinitely with no timeout,
 * so without this wrapper the mutation promise hangs forever.
 *
 * Three layers of protection:
 * 1. **Pre-flight check**: Reads `isOnlineRef` synchronously before firing.
 * 2. **Timeout**: Races the mutation against a configurable deadline.
 * 3. **Auto-queue**: On failure, enqueues the operation for later sync.
 */
export function useOfflineMutation<Args extends Record<string, any>, Result = any>(
  mutationRef: any,
  options?: UseOfflineMutationOptions<Args>
) {
  const { isOnlineRef, checkConnectivity } = useConnection();
  const { addOfflineOpToQueue } = useSync();
  const { showToast } = useToast();

  const timeoutMs = options?.timeoutMs ?? 8000;

  // Track whether the last call was queued offline
  const [isOfflineQueued, setIsOfflineQueued] = useState(false);

  // Standard Convex mutation hook
  const rawMutate = useMutation(mutationRef);

  // Stable ref for the options callbacks to avoid stale closures
  const optionsRef = useRef(options);
  optionsRef.current = options;

  /**
   * Execute the mutation with offline protection.
   *
   * @returns The mutation result, or `QUEUED_OFFLINE` if the operation was
   *          queued for later sync.
   */
  const mutate = useCallback(
    async (args?: Args): Promise<Result | typeof QUEUED_OFFLINE> => {
      const opts = optionsRef.current;
      setIsOfflineQueued(false);
      const finalArgs = args || ({} as Args);

      // ── Layer 1: Pre-flight synchronous check ─────────────────────
      if (!isOnlineRef.current) {
        // Already known offline — skip the network call entirely
        if (opts?.offlineOp || opts?.onOfflineQueue) {
          if (opts?.offlineOp) {
            await addOfflineOpToQueue(
              opts.offlineOp.type,
              opts.offlineOp.mutationName,
              finalArgs
            );
          }
          await opts?.onOfflineQueue?.(finalArgs);
          setIsOfflineQueued(true);
          return QUEUED_OFFLINE;
        }
        // No queue config — just throw so the caller can handle it
        throw new Error("Device is offline. Please check your connection and try again.");
      }

      // ── Layer 2: Fire with timeout race ───────────────────────────
      try {
        const { tempId, tempCustomerId, localCreatedAt, ...convexArgs } = finalArgs;
        const result = await Promise.race([
          rawMutate(convexArgs as any) as Promise<Result>,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new MutationTimeoutError(timeoutMs)), timeoutMs)
          ),
        ]);

        return result;
      } catch (error: any) {
        // ── Layer 3: Auto-queue on timeout ────────────────────────
        if (error instanceof MutationTimeoutError) {
          // Double-check connectivity with a fresh NetInfo probe
          const stillOnline = await checkConnectivity();

          if (!stillOnline && (opts?.offlineOp || opts?.onOfflineQueue)) {
            // Confirmed offline — queue for later sync
            if (opts?.offlineOp) {
              await addOfflineOpToQueue(
                opts.offlineOp.type,
                opts.offlineOp.mutationName,
                finalArgs
              );
            }
            await opts?.onOfflineQueue?.(finalArgs);
            setIsOfflineQueued(true);
            showToast("Saved locally — will sync when back online", "info");
            return QUEUED_OFFLINE;
          }

          if (!stillOnline && !opts?.offlineOp && !opts?.onOfflineQueue) {
            // Offline but no queue config (e.g. auth mutation)
            throw new Error("Connection lost. Please check your network and try again.");
          }

          // Still online but mutation timed out — could be server issue.
          // Re-throw so the caller's catch block handles it normally.
          throw new Error("Request timed out. Please try again.");
        }

        // Non-timeout error — propagate as-is
        throw error;
      }
    },
    [rawMutate, isOnlineRef, checkConnectivity, addOfflineOpToQueue, showToast, timeoutMs]
  );

  return { mutate, isOfflineQueued };
}
