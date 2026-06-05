import React, { createContext, useContext, useState, useRef, useEffect } from "react";
import { StyleSheet, Animated, Pressable, ViewStyle, Dimensions, Platform } from "react-native";
import { Info, CheckCircle2, AlertTriangle } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius, Shadows } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export type ToastType = "info" | "success" | "error";

export interface ToastContextType {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  
  const [message, setMessage] = useState("");
  const [type, setType] = useState<ToastType>("info");
  const [visible, setVisible] = useState(false);

  // Animation drivers
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(40)).current;
  const timerRef = useRef<any>(null);

  const showToast = (msg: string, toastType: ToastType = "info") => {
    if (toastType !== "error") {
      return;
    }
    // Clear any active timers
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    setMessage(msg);
    setType(toastType);
    setVisible(true);
  };

  useEffect(() => {
    if (visible) {
      // Parallel GPU spring slide-up and fade-in animations
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 250,
          useNativeDriver: true,
        }),
        Animated.spring(slideAnim, {
          toValue: 0,
          friction: 8,
          tension: 80,
          useNativeDriver: true,
        }),
      ]).start();

      // Dismiss automatically after 3000ms
      timerRef.current = setTimeout(() => {
        hideToast();
      }, 3000);
    }
  }, [visible]);

  const hideToast = () => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 30,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setVisible(false);
      setMessage("");
    });
  };

  // Status mapping
  const config = {
    info: {
      bg: theme.primaryLight,
      color: theme.primary,
      textColor: theme.primaryText,
      icon: <Info size={16} color={theme.primary} />,
    },
    success: {
      bg: theme.successLight,
      color: theme.success,
      textColor: theme.successText,
      icon: <CheckCircle2 size={16} color={theme.success} />,
    },
    error: {
      bg: theme.errorLight,
      color: theme.error,
      textColor: theme.errorText,
      icon: <AlertTriangle size={16} color={theme.error} />,
    },
  }[type];

  // Absolute positioning above device bottom tab/system safe areas
  const toastStyle: ViewStyle = {
    position: "absolute",
    bottom: insets.bottom + Spacing.lg + (Platform.OS === "ios" ? 76 : 60) + 12,
    left: Spacing.lg,
    right: Spacing.lg,
    alignSelf: "center",
    zIndex: 99999,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    backgroundColor: config.bg,
    borderRadius: Radius.xl,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    ...Platform.select({
      web: {
        maxWidth: 450,
        boxShadow: "0px 4px 12px rgba(0, 0, 0, 0.08)",
      },
      default: {
        ...Shadows.md,
      },
    } as any),
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}

      {/* Floating Animated Toast Banner */}
      {visible && (
        <Animated.View
          style={[
            toastStyle,
            {
              opacity: fadeAnim,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          <View style={styles.icon}>{config.icon}</View>
          <Text
            variant="bodySm"
            weight="semibold"
            style={{ flex: 1, color: config.textColor }}
          >
            {message}
          </Text>
          <Pressable onPress={hideToast} style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}>
            <Text variant="caption" weight="bold" style={{ color: config.textColor, opacity: 0.6 }}>
              Dismiss
            </Text>
          </Pressable>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
};

const styles = StyleSheet.create({
  icon: {
    marginTop: 1,
  },
});
