import React, { createContext, useContext, useState, useEffect } from "react";
import * as SecureStore from "expo-secure-store";
import { useQuery, useConvexAuth } from "convex/react";
import { api } from "../../../../convex/_generated/api";

const SECURE_STORE_KEY = "bms_active_organisation_id";

export interface Membership {
  organisationId: string;
  name: string;
  logoUrl?: string;
  role: string;
  businessType?: string;
}

interface OrganizationContextType {
  memberships: Membership[];
  activeOrg: Membership | null;
  activeOrgId: string | null;
  setActiveOrgId: (id: string) => Promise<void>;
  isLoading: boolean;
}

const OrganizationContext = createContext<OrganizationContextType | undefined>(undefined);

export function OrganizationProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  
  // Fetch user memberships from Convex
  const memberships = useQuery(api.organisations.myMemberships);
  
  const [activeOrgId, setActiveOrgIdState] = useState<string | null>(null);
  const [isStoreLoading, setIsStoreLoading] = useState(true);

  // Load selected organisation ID from SecureStore on launch
  useEffect(() => {
    async function loadActiveOrg() {
      try {
        const storedId = await SecureStore.getItemAsync(SECURE_STORE_KEY);
        if (storedId) {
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

  // Update SecureStore and state when active ID changes
  const setActiveOrgId = async (id: string) => {
    try {
      await SecureStore.setItemAsync(SECURE_STORE_KEY, id);
      setActiveOrgIdState(id);
    } catch (error) {
      console.warn("Failed to save active organisation to SecureStore:", error);
    }
  };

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

  // Clear context state if user logs out
  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) {
      setActiveOrgIdState(null);
      SecureStore.deleteItemAsync(SECURE_STORE_KEY).catch(() => {});
    }
  }, [isAuthenticated, isAuthLoading]);

  const isLoading = isAuthLoading || isStoreLoading || (isAuthenticated && memberships === undefined);

  return (
    <OrganizationContext.Provider
      value={{
        memberships: memberships || [],
        activeOrg,
        activeOrgId: activeOrg?.organisationId || null,
        setActiveOrgId,
        isLoading,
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
