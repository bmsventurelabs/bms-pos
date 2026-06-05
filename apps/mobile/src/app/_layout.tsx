import { Stack } from "expo-router";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { convex } from "../lib/convex";
import { ThemeProvider } from "../components/ui/theme-provider";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ToastProvider } from "../components/ui/Toast";
import * as SecureStore from "expo-secure-store";
import React, { useRef } from "react";
import { LogBox, View, PanResponder } from "react-native";
import { OrganizationProvider } from "../context/OrganizationContext";
import { ConnectionProvider } from "../context/ConnectionContext";
import { SyncProvider } from "../context/SyncContext";
import { SecurityProvider, useSecurity } from "../context/SecurityContext";
import { LockScreen } from "../components/LockScreen";
import { BottomSheetProvider } from "../context/BottomSheetContext";

// Suppress runtime auth/Convex warnings from cluttering development screen with yellow-boxes or red-boxes
LogBox.ignoreLogs([
  "Authentication Request Error:",
  "Verification Error:",
  "CONVEX",
  "Server Error",
  "TokenMismatch",
]);

const secureStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

function RootLayoutContent() {
  const { isLocked, hasPinSet, resetInactivityTimer, isInitializing } = useSecurity();

  // Ref to always hold the latest resetInactivityTimer — avoids stale closure in PanResponder
  const resetTimerRef = useRef(resetInactivityTimer);
  resetTimerRef.current = resetInactivityTimer;

  // Root gesture interceptor to reset inactivity idle timer on touches/swipes
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        resetTimerRef.current();
        return false; // Safely bubble touches down to normal child inputs/buttons
      },
      onMoveShouldSetPanResponderCapture: () => {
        resetTimerRef.current();
        return false;
      },
    })
  ).current;

  if (isInitializing) {
    return null; // Silent wait while loading secure store PIN credentials
  }

  return (
    <View style={{ flex: 1 }} {...panResponder.panHandlers}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" options={{ presentation: "card" }} />
        <Stack.Screen name="modals/switchers" options={{ presentation: "modal" }} />
        <Stack.Screen name="modals/profile" options={{ presentation: "modal" }} />
        <Stack.Screen name="modals/credentials" options={{ presentation: "modal" }} />
        <Stack.Screen name="modals/preferences" options={{ presentation: "modal" }} />
        <Stack.Screen name="modals/business-settings" options={{ presentation: "modal" }} />
        <Stack.Screen name="modals/loyalty" options={{ presentation: "modal" }} />
        <Stack.Screen name="modals/team" options={{ presentation: "modal" }} />
        <Stack.Screen name="modals/channels" options={{ presentation: "modal" }} />
        <Stack.Screen name="modals/terminal-security" options={{ presentation: "modal" }} />
      </Stack>

      {/* Render circular PIN lockscreen overlay masking POS registers */}
      {isLocked && hasPinSet && <LockScreen />}
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ConvexAuthProvider client={convex} storage={secureStorage}>
        <OrganizationProvider>
          <ThemeProvider>
            <ToastProvider>
              <ConnectionProvider>
                <SyncProvider>
                  <SecurityProvider>
                    <BottomSheetProvider>
                      <RootLayoutContent />
                    </BottomSheetProvider>
                  </SecurityProvider>
                </SyncProvider>
              </ConnectionProvider>
            </ToastProvider>
          </ThemeProvider>
        </OrganizationProvider>
      </ConvexAuthProvider>
    </GestureHandlerRootView>
  );
}



