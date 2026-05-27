import React, { useRef, useEffect } from "react";
import { Pressable, StyleSheet, Animated, ViewStyle, Platform } from "react-native";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface ToggleProps {
  value: boolean;
  onValueChange: (val: boolean) => void;
  label?: string;
  disabled?: boolean;
  color?: "primary" | "success";
  containerStyle?: ViewStyle;
}

export const Toggle: React.FC<ToggleProps> = ({
  value,
  onValueChange,
  label,
  disabled = false,
  color = "primary",
  containerStyle,
}) => {
  const theme = useThemeColors();
  
  // Animation hooks
  const translateX = useRef(new Animated.Value(value ? 22 : 0)).current;
  const activeOpacity = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    // Run concurrent GPU spring slide and backdrop fade transitions
    Animated.parallel([
      Animated.spring(translateX, {
        toValue: value ? 22 : 0,
        friction: 8,
        tension: 80,
        useNativeDriver: true,
      }),
      Animated.timing(activeOpacity, {
        toValue: value ? 1 : 0,
        duration: 200,
        useNativeDriver: true,
      }),
    ]).start();
  }, [value]);

  const handlePress = () => {
    if (!disabled) {
      onValueChange(!value);
    }
  };

  const activeColor = color === "success" ? theme.success : theme.primary;

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.rowContainer,
        disabled && { opacity: 0.5 },
        containerStyle,
      ]}
    >
      {label && (
        <Text variant="bodySm" weight="medium" color="text" style={{ flex: 1 }}>
          {label}
        </Text>
      )}

      {/* Switch Track Wrapper */}
      <View style={[styles.track, { backgroundColor: theme.panel, borderColor: theme.border }]}>
        {/* Active Color Backdrop Layer (fades in/out on GPU) */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.activeTrack,
            {
              backgroundColor: activeColor,
              opacity: activeOpacity,
            },
          ]}
        />

        {/* Switch Thumb */}
        <Animated.View
          style={[
            styles.thumb as any,
            {
              backgroundColor: theme.white,
              transform: [{ translateX }],
            },
          ]}
        />
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  rowContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: Spacing.xs,
    gap: Spacing.sm,
  },
  track: {
    width: 50,
    height: 28,
    borderRadius: Radius.full,
    borderWidth: 1,
    padding: 2,
    position: "relative",
    overflow: "hidden",
  },
  activeTrack: {
    borderRadius: Radius.full,
  },
  thumb: {
    width: 22,
    height: 22,
    borderRadius: Radius.full,
    ...Platform.select({
      web: {
        boxShadow: "0px 1px 3px rgba(0, 0, 0, 0.15)",
      },
      default: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 1.5,
        elevation: 2,
      },
    } as any),
  },
});
