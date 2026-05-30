import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Unified Local Storage Utilities for the BMS POS Mobile Application.
 * Powered by standard, high-performance, non-blocking AsyncStorage,
 * with clean browser fallback (localStorage) and in-memory caches to prevent crashes.
 */

// A reliable in-memory cache fallback
const memoryCache = new Map<string, string>();

// Event emitter listener type
type StorageListener = (data: any) => void;

/**
 * Super-lightweight Pub-Sub Event Emitter for reactive local storage updates.
 * Direct cross-component cache-first query reactivity.
 */
class StorageEmitter {
  private listeners = new Map<string, Set<StorageListener>>();

  subscribe(key: string, listener: StorageListener): () => void {
    if (!this.listeners.has(key)) {
      this.listeners.set(key, new Set());
    }
    this.listeners.get(key)!.add(listener);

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

  emit(key: string, data: any) {
    const set = this.listeners.get(key);
    if (set) {
      set.forEach(listener => {
        try {
          listener(data);
        } catch (e) {
          console.error(`[StorageEmitter Error] Listener failed for key "${key}":`, e);
        }
      });
    }
  }
}

export const storageEmitter = new StorageEmitter();

/**
 * Helper to check if standard Web localStorage is available.
 */
const getWebStorage = () => {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  return null;
};

// ==========================================
// 1. AsyncStorage / Web / Memory Caching Wrapper
// ==========================================

/**
 * Retrieves cached data by key and parses it as type T.
 * Checks AsyncStorage, falls back to web localStorage or in-memory caches.
 */
export async function getCachedData<T>(key: string): Promise<T | null> {
  try {
    let rawData: string | null = null;
    const webStorage = getWebStorage();

    if (webStorage) {
      rawData = webStorage.getItem(key);
    } else {
      rawData = await AsyncStorage.getItem(key);
    }

    if (!rawData) {
      // Fallback: Check if we have this cached in-memory
      rawData = memoryCache.get(key) || null;
    }

    if (!rawData) {
      return null;
    }
    return JSON.parse(rawData) as T;
  } catch (error: any) {
    console.warn(`[Storage Warning] Fetch failed for key "${key}". Using in-memory:`, error.message);
    const rawData = memoryCache.get(key);
    if (!rawData) {
      return null;
    }
    try {
      return JSON.parse(rawData) as T;
    } catch {
      return null;
    }
  }
}

/**
 * Serializes and saves data under the specified key inside AsyncStorage.
 * Automatically synchronizes with in-memory backups and triggers pub-sub alerts.
 */
export async function setCachedData<T>(key: string, data: T): Promise<void> {
  const serializedData = JSON.stringify(data);
  memoryCache.set(key, serializedData);

  try {
    const webStorage = getWebStorage();
    if (webStorage) {
      webStorage.setItem(key, serializedData);
    } else {
      await AsyncStorage.setItem(key, serializedData);
    }
    
    // Broadcast state updates to all active useOfflineQuery hooks
    storageEmitter.emit(key, data);
  } catch (error: any) {
    console.warn(`[Storage Warning] Write failed for key "${key}". Cached in-memory:`, error.message);
  }
}

/**
 * Removes cached data associated with the specified key from AsyncStorage, memory, and pub-sub layers.
 */
export async function removeCachedData(key: string): Promise<void> {
  memoryCache.delete(key);

  try {
    const webStorage = getWebStorage();
    if (webStorage) {
      webStorage.removeItem(key);
    } else {
      await AsyncStorage.removeItem(key);
    }
    
    // Broadcast deletion update
    storageEmitter.emit(key, null);
  } catch (error: any) {
    console.warn(`[Storage Warning] Delete failed for key "${key}":`, error.message);
  }
}

// ==========================================
// 2. SecureStore (Keychain) Cryptographic Wrapper
// ==========================================

/**
 * Retrieves a cryptographically secured secret from SecureStore.
 * Implements clean error boundaries in case of locked keystores or biometric changes.
 */
export async function getSecureData(key: string): Promise<string | null> {
  try {
    const value = await SecureStore.getItemAsync(key);
    return value;
  } catch (error) {
    console.error(`[SecureStore Error] Failed to retrieve secure key "${key}". This can happen when keychain is locked or biometrics changed:`, error);
    return null;
  }
}

/**
 * Saves a cryptographically secured secret to SecureStore.
 * Automatically wraps errors such as storage limitations or hardware encryption failures.
 */
export async function setSecureData(key: string, value: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(key, value);
  } catch (error) {
    console.error(`[SecureStore Error] Failed to save secure key "${key}":`, error);
  }
}

/**
 * Deletes a cryptographically secured secret from SecureStore.
 */
export async function removeSecureData(key: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(key);
  } catch (error) {
    console.error(`[SecureStore Error] Failed to delete secure key "${key}":`, error);
  }
}
