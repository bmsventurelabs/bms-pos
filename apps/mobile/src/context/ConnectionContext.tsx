import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { StyleSheet, Animated, Dimensions, Platform, ViewStyle } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { WifiOff } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "../components/ui/theme-provider";
import { Spacing, Radius, Shadows } from "../components/ui/theme";
import { View } from "../components/ui/View";
import { Text } from "../components/ui/Text";

interface ConnectionContextType {
  isOnline: boolean;
  connectionType: string | null;
  isManualOffline: boolean;
  setIsManualOffline: (val: boolean) => Promise<void>;
  /** Synchronous ref that always holds the latest isOnline value — avoids stale closures. */
  isOnlineRef: React.MutableRefObject<boolean>;
  /** Imperative fresh connectivity check via NetInfo.fetch(). Updates state and returns result. */
  checkConnectivity: () => Promise<boolean>;
}

const ConnectionContext = createContext<ConnectionContextType | undefined>(undefined);

export const ConnectionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();

  const [netInfoOnline, setNetInfoOnline] = useState<boolean>(true);
  const [connectionType, setConnectionType] = useState<string | null>(null);
  const [isManualOffline, setIsManualOfflineState] = useState<boolean>(false);

  // Synchronous ref mirroring the final computed isOnline value
  const isOnlineRef = useRef<boolean>(true);

  // Animation drivers for the banner
  const bannerAnim = useRef(new Animated.Value(0)).current; // 0 = hidden, 1 = visible
  const pulseAnim = useRef(new Animated.Value(0.4)).current; // For pulsing offline dot

  // Load manual offline override state on mount
  useEffect(() => {
    async function loadManualOffline() {
      try {
        const val = await AsyncStorage.getItem("is_manual_offline");
        if (val === "true") {
          setIsManualOfflineState(true);
        }
      } catch (e) {
        console.warn("[ConnectionContext] Failed to load manual offline state:", e);
      }
    }
    loadManualOffline();
  }, []);

  // Save manual offline state and notify consumers
  const setIsManualOffline = async (val: boolean) => {
    setIsManualOfflineState(val);
    try {
      await AsyncStorage.setItem("is_manual_offline", val ? "true" : "false");
    } catch (e) {
      console.warn("[ConnectionContext] Failed to save manual offline state:", e);
    }
  };

  // Monitor connectivity updates
  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      // Treat null isConnected as online to avoid false positives during initialization.
      // Critical check: state.isInternetReachable must not be false!
      // If the phone connects to a Wi-Fi without internet access, isInternetReachable is false.
      const online = state.isConnected === true && state.isInternetReachable !== false;
      setNetInfoOnline(online);
      setConnectionType(state.type || null);
    });

    return () => unsubscribe();
  }, []);

  // Compute final online state based on manual override
  const isOnline = isManualOffline ? false : netInfoOnline;

  // Keep ref in sync with computed state
  useEffect(() => {
    isOnlineRef.current = isOnline;
  }, [isOnline]);

  // Imperative connectivity check — performs a fresh NetInfo.fetch() and updates state immediately
  const checkConnectivity = useCallback(async (): Promise<boolean> => {
    if (isManualOffline) {
      return false;
    }
    try {
      const state = await NetInfo.fetch();
      const online = state.isConnected === true && state.isInternetReachable !== false;
      setNetInfoOnline(online);
      setConnectionType(state.type || null);
      isOnlineRef.current = online;
      return online;
    } catch {
      return isOnlineRef.current;
    }
  }, [isManualOffline]);

  // Control banner show/hide transition
  useEffect(() => {
    if (!isOnline) {
      Animated.spring(bannerAnim, {
        toValue: 1,
        tension: 80,
        friction: 8,
        useNativeDriver: true,
      }).start();
    } else {
      Animated.timing(bannerAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [isOnline]);

  // Pulse animation for the indicator dot
  useEffect(() => {
    let animation: Animated.CompositeAnimation | null = null;
    if (!isOnline) {
      animation = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 0.4,
            duration: 800,
            useNativeDriver: true,
          }),
        ])
      );
      animation.start();
    } else {
      pulseAnim.setValue(0.4);
    }

    return () => {
      if (animation) {
        animation.stop();
      }
    };
  }, [isOnline]);

  // Slide up and down translateY calculation
  const translateY = bannerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [120, 0], // Slide up from 120px offscreen
  });

  const opacity = bannerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });

  const bannerStyle: ViewStyle = {
    position: "absolute",
    bottom: insets.bottom + Spacing.md,
    left: Spacing.md,
    right: Spacing.md,
    zIndex: 9999, // Lower than Toast (99999) but above standard elements
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    backgroundColor: theme.warningLight,
    borderWidth: 1,
    borderColor: theme.warning,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    ...Platform.select({
      web: {
        maxWidth: 500,
        alignSelf: "center",
        boxShadow: "0px 4px 12px rgba(0, 0, 0, 0.08)",
      },
      default: {
        ...Shadows.md,
      },
    } as any),
  };

  return (
    <ConnectionContext.Provider value={{ isOnline, connectionType, isManualOffline, setIsManualOffline, isOnlineRef, checkConnectivity }}>
      {children}

      <Animated.View
        style={[
          bannerStyle,
          {
            opacity,
            transform: [{ translateY }],
          },
        ]}
      >
        <View style={styles.iconContainer}>
          <WifiOff size={16} color={theme.warningText} />
        </View>

        <Text
          variant="bodySm"
          weight="semibold"
          style={{ flex: 1, color: theme.warningText }}
        >
          {isManualOffline 
            ? "Forced Offline Mode • POS Operating Locally" 
            : "Connection Severed • POS Operating Offline Mode"}
        </Text>

        <Animated.View
          style={[
            styles.pulseDot,
            {
              backgroundColor: theme.warning,
              opacity: pulseAnim,
            },
          ]}
        />
      </Animated.View>
    </ConnectionContext.Provider>
  );
};

export const useConnection = () => {
  const context = useContext(ConnectionContext);
  if (context === undefined) {
    throw new Error("useConnection must be used within a ConnectionProvider");
  }
  return context;
};


const styles = StyleSheet.create({
  iconContainer: {
    marginRight: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: Radius.full,
    marginRight: 4,
  },
});
