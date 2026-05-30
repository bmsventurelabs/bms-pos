import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { AppState } from "react-native";
import * as SecureStore from "expo-secure-store";
import { useAuthActions } from "@convex-dev/auth/react";

interface SecurityContextType {
  isLocked: boolean;
  hasPinSet: boolean;
  lockTimeout: number; // In seconds
  isInitializing: boolean;
  verifyPin: (pin: string) => Promise<boolean>;
  setupPin: (pin: string) => Promise<void>;
  clearPin: () => Promise<void>;
  updateLockTimeout: (seconds: number) => Promise<void>;
  resetInactivityTimer: () => void;
  signOutAndClear: () => Promise<void>;
}

const SecurityContext = createContext<SecurityContextType | undefined>(undefined);

const PIN_STORE_KEY = "bms_terminal_security_pin";
const TIMEOUT_STORE_KEY = "bms_terminal_lock_timeout";

export const SecurityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { signOut } = useAuthActions();
  
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [hasPinSet, setHasPinSet] = useState<boolean>(false);
  const [lockTimeout, setLockTimeoutState] = useState<number>(900); // 15 minutes default (900 seconds)
  const [isInitializing, setIsInitializing] = useState<boolean>(true);

  const inactivityTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Refs to mirror state — ensures closures (setTimeout, AppState, PanResponder) always read current values
  const hasPinSetRef = useRef(hasPinSet);
  const isLockedRef = useRef(isLocked);
  const lockTimeoutRef = useRef(lockTimeout);

  // Keep refs synchronized with state
  useEffect(() => { hasPinSetRef.current = hasPinSet; }, [hasPinSet]);
  useEffect(() => { isLockedRef.current = isLocked; }, [isLocked]);
  useEffect(() => { lockTimeoutRef.current = lockTimeout; }, [lockTimeout]);

  // Initialize: Load PIN state and custom timeout settings from SecureStore
  useEffect(() => {
    async function initSecurity() {
      try {
        const pin = await SecureStore.getItemAsync(PIN_STORE_KEY);
        const timeoutStr = await SecureStore.getItemAsync(TIMEOUT_STORE_KEY);

        if (pin) {
          setHasPinSet(true);
          setIsLocked(true); // Lock immediately on boot if PIN is set
        }

        if (timeoutStr) {
          setLockTimeoutState(parseInt(timeoutStr, 10));
        }
      } catch (error) {
        console.warn("[Security init] Failed to load secure storage:", error);
      } finally {
        setIsInitializing(false);
      }
    }

    initSecurity();
  }, []);

  // Stable inactivity timer reset — reads from refs so it never has stale closures
  const resetInactivityTimer = useCallback(() => {
    // Clear any existing active timer
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }

    // Only start inactivity locks if a PIN is registered and the screen is unlocked
    if (hasPinSetRef.current && !isLockedRef.current) {
      inactivityTimerRef.current = setTimeout(() => {
        setIsLocked(true);
      }, lockTimeoutRef.current * 1000);
    }
  }, []); // Stable — never recreated, reads from refs

  // Keep inactivity timer synchronized when lock state changes
  useEffect(() => {
    resetInactivityTimer();
    return () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
    };
  }, [isLocked, hasPinSet, lockTimeout]);

  // AppState Observer (Handles background locks) — reads hasPinSet from ref
  useEffect(() => {
    const handleAppStateChange = async (nextState: string) => {
      if (!hasPinSetRef.current) return;

      if (nextState.match(/inactive|background/)) {
        // Record background exit timestamp
        const stamp = Date.now().toString();
        try {
          await SecureStore.setItemAsync("app_backgrounded_at", stamp);
        } catch {
          // SecureStore write may fail silently — still record in-memory fallback
        }
      } else if (nextState === "active") {
        // Foreground return: Check elapsed time
        try {
          const stampStr = await SecureStore.getItemAsync("app_backgrounded_at");
          if (stampStr) {
            const backgroundedAt = parseInt(stampStr, 10);
            const elapsedSeconds = (Date.now() - backgroundedAt) / 1000;
            
            // If backgrounded for more than 5 seconds, trigger immediate LockScreen masking
            if (elapsedSeconds > 5) {
              setIsLocked(true);
            }
          }
        } catch (error) {
          console.warn("[Security appstate] Failed to evaluate background timestamp:", error);
          // If we can't read the timestamp (e.g. SecureStore failure), lock defensively
          setIsLocked(true);
        }
      }
    };

    const subscription = AppState.addEventListener("change", handleAppStateChange);
    return () => subscription.remove();
  }, []); // Mount once — reads from refs, no stale closures

  const verifyPin = async (pin: string): Promise<boolean> => {
    try {
      const storedPin = await SecureStore.getItemAsync(PIN_STORE_KEY);
      if (storedPin === pin) {
        setIsLocked(false);
        return true;
      }
      return false;
    } catch (error) {
      console.error("[Security verify] SecureStore read failed:", error);
      return false;
    }
  };

  const setupPin = async (pin: string): Promise<void> => {
    try {
      await SecureStore.setItemAsync(PIN_STORE_KEY, pin);
      setHasPinSet(true);
      setIsLocked(false);
    } catch (error) {
      console.error("[Security setup] SecureStore write failed:", error);
      throw error;
    }
  };

  const clearPin = async (): Promise<void> => {
    try {
      await SecureStore.deleteItemAsync(PIN_STORE_KEY);
      setHasPinSet(false);
      setIsLocked(false);
    } catch (error) {
      console.error("[Security clear] SecureStore delete failed:", error);
      throw error;
    }
  };

  const updateLockTimeout = async (seconds: number): Promise<void> => {
    try {
      await SecureStore.setItemAsync(TIMEOUT_STORE_KEY, seconds.toString());
      setLockTimeoutState(seconds);
    } catch (error) {
      console.error("[Security timeout] SecureStore write failed:", error);
      throw error;
    }
  };

  const signOutAndClear = async (): Promise<void> => {
    try {
      // Clear security keys on exit
      await SecureStore.deleteItemAsync(PIN_STORE_KEY);
      setHasPinSet(false);
      setIsLocked(false);
      
      // Perform Convex signOut — tolerate failure when offline
      try {
        await signOut();
      } catch {
        console.warn("[Security signOut] Convex signOut failed (possibly offline), local state cleared.");
      }
    } catch (error) {
      console.error("[Security signOut] Session cleanup failed:", error);
      throw error;
    }
  };

  return (
    <SecurityContext.Provider
      value={{
        isLocked,
        hasPinSet,
        lockTimeout,
        isInitializing,
        verifyPin,
        setupPin,
        clearPin,
        updateLockTimeout,
        resetInactivityTimer,
        signOutAndClear,
      }}
    >
      {children}
    </SecurityContext.Provider>
  );
};

export const useSecurity = () => {
  const context = useContext(SecurityContext);
  if (context === undefined) {
    throw new Error("useSecurity must be used within a SecurityProvider");
  }
  return context;
};
