import React, { createContext, useContext, useState, useEffect } from "react";
import * as SecureStore from "expo-secure-store";
import { useQuery, useConvexAuth, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { getCachedData, setCachedData, removeCachedData } from "../lib/storage";

const SECURE_STORE_KEY = "bms_active_organisation_id";

export interface Membership {
  organisationId: string;
  name: string;
  logoUrl?: string;
  role: string;
  businessType?: string;
  orderChannels?: any[];
  numTables?: number;
}

interface OrganizationContextType {
  memberships: Membership[];
  activeOrg: Membership | null;
  activeOrgId: string | null;
  setActiveOrgId: (id: string) => Promise<void>;
  isLoading: boolean;
  isSwitching: boolean;
}

const OrganizationContext = createContext<OrganizationContextType | undefined>(undefined);

export function OrganizationProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  
  // Fetch user memberships from Convex
  const membershipsQuery = useQuery(api.organisations.myMemberships);
  
  // Fetch user profile from Convex
  const currentUser = useQuery(api.users.viewer);

  // Mutation to update user's last active organisation
  const updateLastActiveOrg = useMutation(api.users.updateLastActiveOrg);
  
  // Local state for cached memberships
  const [cachedMemberships, setCachedMemberships] = useState<Membership[] | null>(null);
  const [isCacheLoading, setIsCacheLoading] = useState(true);
  
  const [activeOrgId, setActiveOrgIdState] = useState<string | null>(null);
  const [isStoreLoading, setIsStoreLoading] = useState(true);
  const [isSwitching, setIsSwitching] = useState(false);

  // Reset isSwitching after the state updates have propagated and visual transition finishes
  useEffect(() => {
    if (activeOrgId) {
      const timer = setTimeout(() => {
        setIsSwitching(false);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [activeOrgId]);

  // Load cached memberships on mount/auth changes
  useEffect(() => {
    async function loadCachedMemberships() {
      try {
        const cached = await getCachedData<Membership[]>("cache:my_memberships");
        if (cached) {
          setCachedMemberships(cached);
        }
      } catch (error) {
        console.warn("Failed to load cached memberships:", error);
      } finally {
        setIsCacheLoading(false);
      }
    }
    
    if (isAuthenticated) {
      loadCachedMemberships();
    } else {
      setIsCacheLoading(false);
    }
  }, [isAuthenticated]);

  // Update cached memberships in AsyncStorage when query returns successfully
  useEffect(() => {
    if (membershipsQuery !== undefined) {
      setCachedMemberships(membershipsQuery);
      setCachedData("cache:my_memberships", membershipsQuery).catch((error) => {
        console.warn("Failed to cache memberships:", error);
      });
    }
  }, [membershipsQuery]);

  // Load active organisation from user profile on login/refresh
  useEffect(() => {
    if (isAuthenticated && currentUser?.lastActiveOrganisationId) {
      setActiveOrgIdState(currentUser.lastActiveOrganisationId);
      SecureStore.setItemAsync(SECURE_STORE_KEY, currentUser.lastActiveOrganisationId).catch(() => {});
    }
  }, [currentUser, isAuthenticated]);

  // Load selected organisation ID from SecureStore on launch (if not set by currentUser yet)
  useEffect(() => {
    async function loadActiveOrg() {
      try {
        const storedId = await SecureStore.getItemAsync(SECURE_STORE_KEY);
        if (storedId && !activeOrgId) {
          setActiveOrgIdState(storedId);
        }
      } catch (error) {
        console.warn("Failed to load active organisation from SecureStore:", error);
      } finally {
        setIsStoreLoading(false);
      }
    }
    
    if (isAuthenticated) {
      loadActiveOrg();
    } else {
      setIsStoreLoading(false);
    }
  }, [isAuthenticated]);

  // Update SecureStore, database and state when active ID changes
  const setActiveOrgId = async (id: string) => {
    try {
      setIsSwitching(true);
      await SecureStore.setItemAsync(SECURE_STORE_KEY, id);
      setActiveOrgIdState(id);
      if (isAuthenticated) {
        await updateLastActiveOrg({ organisationId: id });
      }
    } catch (error) {
      console.warn("Failed to save active organisation:", error);
      setIsSwitching(false);
    }
  };

  // Derive resolved memberships
  const memberships = membershipsQuery !== undefined ? membershipsQuery : (cachedMemberships || []);

  // Determine active organisation.
  // Falls back to the first available membership if the stored ID is not found or invalid
  let activeOrg: Membership | null = null;
  if (memberships && memberships.length > 0) {
    activeOrg = memberships.find((m) => m.organisationId === activeOrgId) || memberships[0];
    
    // Auto-persist active organisation if it's the fallback and different from state
    if (activeOrg && activeOrg.organisationId !== activeOrgId) {
      const fallbackId = activeOrg.organisationId;
      SecureStore.setItemAsync(SECURE_STORE_KEY, fallbackId)
        .then(() => setActiveOrgIdState(fallbackId))
        .catch(() => {});
    }
  }

  // Clear context state and cache if user logs out
  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      setActiveOrgIdState(null);
      setCachedMemberships(null);
      setIsSwitching(false);
      removeCachedData("cache:my_memberships").catch(() => {});
    }
  }, [isAuthenticated, isAuthLoading]);

  const isLoading = 
    isAuthLoading || 
    isStoreLoading || 
    isCacheLoading || 
    (isAuthenticated && membershipsQuery === undefined && !cachedMemberships);

  return (
    <OrganizationContext.Provider
      value={{
        memberships,
        activeOrg,
        activeOrgId: activeOrg?.organisationId || null,
        setActiveOrgId,
        isLoading,
        isSwitching,
      }}
    >
      {children}
    </OrganizationContext.Provider>
  );
}

export function useOrganization() {
  const context = useContext(OrganizationContext);
  if (context === undefined) {
    throw new Error("useOrganization must be used within an OrganizationProvider");
  }
  return context;
}
