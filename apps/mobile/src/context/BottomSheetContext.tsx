import React, { createContext, useContext, useState, useCallback } from "react";

interface BottomSheetContextType {
  isAnySheetOpen: boolean;
  setSheetOpen: (id: string, isOpen: boolean) => void;
}

const BottomSheetContext = createContext<BottomSheetContextType | undefined>(undefined);

export function BottomSheetProvider({ children }: { children: React.ReactNode }) {
  const [openSheets, setOpenSheets] = useState<Record<string, boolean>>({});

  const setSheetOpen = useCallback((id: string, isOpen: boolean) => {
    setOpenSheets((prev) => {
      if (prev[id] === isOpen) return prev;
      return { ...prev, [id]: isOpen };
    });
  }, []);

  const isAnySheetOpen = Object.values(openSheets).some(Boolean);

  return (
    <BottomSheetContext.Provider value={{ isAnySheetOpen, setSheetOpen }}>
      {children}
    </BottomSheetContext.Provider>
  );
}

export function useBottomSheetContext() {
  const context = useContext(BottomSheetContext);
  if (context === undefined) {
    throw new Error("useBottomSheetContext must be used within a BottomSheetProvider");
  }
  return context;
}
