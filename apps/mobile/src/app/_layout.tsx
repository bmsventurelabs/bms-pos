import { Stack } from "expo-router";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { convex } from "../lib/convex";
import { ThemeProvider } from "../components/ui/theme-provider";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ToastProvider } from "../components/ui/Toast";
import * as SecureStore from "expo-secure-store";
import { LogBox } from "react-native";
import { OrganizationProvider } from "../context/OrganizationContext";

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

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ConvexAuthProvider client={convex} storage={secureStorage}>
        <OrganizationProvider>
          <ThemeProvider>
            <ToastProvider>
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="(tabs)" />
                <Stack.Screen name="modals/settings" options={{ presentation: "modal" }} />
                <Stack.Screen name="modals/switchers" options={{ presentation: "modal" }} />
                <Stack.Screen name="modals/profile" options={{ presentation: "modal" }} />
                <Stack.Screen name="modals/credentials" options={{ presentation: "modal" }} />
                <Stack.Screen name="modals/preferences" options={{ presentation: "modal" }} />
                <Stack.Screen name="modals/business-settings" options={{ presentation: "modal" }} />
                <Stack.Screen name="modals/loyalty" options={{ presentation: "modal" }} />
                <Stack.Screen name="modals/team" options={{ presentation: "modal" }} />
                <Stack.Screen name="modals/customers" options={{ presentation: "modal" }} />
              </Stack>
            </ToastProvider>
          </ThemeProvider>
        </OrganizationProvider>
      </ConvexAuthProvider>
    </GestureHandlerRootView>
  );
}

