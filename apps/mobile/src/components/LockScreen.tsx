import React, { useState, useRef } from "react";
import { StyleSheet, TouchableOpacity, Animated, Platform, Alert } from "react-native";
import { Lock, LogOut } from "lucide-react-native";
import { useSecurity } from "../context/SecurityContext";
import { useThemeColors } from "./ui/theme-provider";
import { Spacing, Radius, Shadows } from "./ui/theme";
import { View } from "./ui/View";
import { Text } from "./ui/Text";

export const LockScreen: React.FC = () => {
  const theme = useThemeColors();
  const { verifyPin, signOutAndClear } = useSecurity();

  const [pin, setPin] = useState<string>("");
  const [errorState, setErrorState] = useState<boolean>(false);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);

  // Animation values
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const triggerErrorShake = () => {
    setErrorState(true);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 12, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -12, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -8, duration: 50, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start(() => {
      setErrorState(false);
      setPin("");
    });
  };

  const handleKeyPress = async (key: string) => {
    if (isVerifying) return;

    if (key === "C") {
      setPin("");
      return;
    }

    if (key === "⌫") {
      setPin((prev) => prev.slice(0, -1));
      return;
    }

    if (pin.length >= 4) return;

    const newPin = pin + key;
    setPin(newPin);

    // Auto-verify once 4 digits are completed
    if (newPin.length === 4) {
      setIsVerifying(true);
      // Give a tiny visual pause for the 4th dot to render
      setTimeout(async () => {
        const isValid = await verifyPin(newPin);
        if (!isValid) {
          triggerErrorShake();
        }
        setIsVerifying(false);
      }, 100);
    }
  };

  const handleSignOutPress = () => {
    if (Platform.OS === "web") {
      if (confirm("Are you sure you want to sign out? This will clear the terminal lock settings.")) {
        signOutAndClear();
      }
    } else {
      Alert.alert(
        "Emergency Reset",
        "Sign out of your session? This will clear the currently configured PIN.",
        [
          { text: "Cancel", style: "cancel" },
          { 
            text: "Sign Out & Reset", 
            style: "destructive", 
            onPress: signOutAndClear 
          }
        ]
      );
    }
  };

  const renderDot = (index: number) => {
    const isFilled = pin.length > index;
    return (
      <View
        key={index}
        style={[
          styles.dot,
          {
            borderColor: errorState ? theme.error : theme.primary,
            backgroundColor: errorState
              ? theme.error
              : isFilled
              ? theme.primary
              : "transparent",
          },
        ]}
      />
    );
  };

  const renderKey = (label: string) => {
    const isSpecial = label === "C" || label === "⌫";
    return (
      <TouchableOpacity
        key={label}
        activeOpacity={0.7}
        onPress={() => handleKeyPress(label)}
        style={[
          styles.key,
          {
            backgroundColor: isSpecial ? "transparent" : theme.primary,
            borderColor: isSpecial ? "transparent" : theme.primary,
            borderWidth: isSpecial ? 0 : 1,
          },
        ]}
      >
        <Text
          variant={isSpecial ? "body" : "h2"}
          weight="semibold"
          style={{ color: isSpecial ? theme.textMuted : "#FFFFFF" }}
        >
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <Animated.View style={[styles.container, { opacity: fadeAnim }]}>
      <View flex style={{ padding: Spacing.xl, justifyContent: "space-between", alignItems: "center", width: "100%", height: "100%" }}>
        
        {/* Top Header Section */}
        <View style={styles.header}>
          <View
            centered
            rounded="full"
            style={{
              width: 54,
              height: 54,
              backgroundColor: theme.primaryLight,
              alignSelf: "center",
              marginBottom: Spacing.md,
            }}
          >
            <Lock size={22} color={theme.primary} />
          </View>
          <Text variant="h3" weight="bold" align="center" style={{ color: theme.text }}>
            Terminal Locked
          </Text>
          <Text variant="caption" align="center" style={{ marginTop: 4, color: theme.textMuted }}>
            Enter your 4-digit credentials to proceed
          </Text>
        </View>

        {/* PIN Indicators Array */}
        <Animated.View
          style={[
            styles.dotContainer,
            { transform: [{ translateX: shakeAnim }] },
          ]}
        >
          {[0, 1, 2, 3].map(renderDot)}
        </Animated.View>

        {/* Circular Keypad */}
        <View style={styles.keypad}>
          {[
            ["1", "2", "3"],
            ["4", "5", "6"],
            ["7", "8", "9"],
            ["C", "0", "⌫"],
          ].map((row, rIdx) => (
            <View key={rIdx} row style={styles.keypadRow}>
              {row.map(renderKey)}
            </View>
          ))}
        </View>

        {/* Footer Emergency Escape Trigger */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={handleSignOutPress}
          style={styles.signOutButton}
        >
          <LogOut size={14} color={theme.error} />
          <Text variant="caption" weight="bold" style={{ color: theme.error }}>
            Emergency Sign Out
          </Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#FFFFFF",
    zIndex: 999999, // Placed at the absolute outermost layer
    justifyContent: "center",
    alignItems: "center",
  },
  header: {
    marginTop: Spacing["3xl"],
    alignItems: "center",
  },
  dotContainer: {
    flexDirection: "row",
    gap: Spacing.md + 4,
    marginVertical: Spacing.xl,
    justifyContent: "center",
    alignItems: "center",
    height: 32,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: Radius.full,
    borderWidth: 2,
  },
  keypad: {
    width: "100%",
    maxWidth: 280,
    gap: Spacing.md,
    justifyContent: "center",
    alignItems: "center",
  },
  keypadRow: {
    justifyContent: "center",
    alignItems: "center",
    gap: Spacing.lg,
    width: "100%",
  },
  key: {
    width: 68,
    height: 68,
    borderRadius: Radius.full,
    justifyContent: "center",
    alignItems: "center",
    ...Platform.select({
      ios: {
        shadowColor: "#000000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2.0,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  signOutButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    backgroundColor: "rgba(239, 68, 68, 0.08)",
    borderRadius: Radius.full,
    marginBottom: Spacing.lg,
  },
});
