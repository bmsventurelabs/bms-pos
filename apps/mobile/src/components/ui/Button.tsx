import React from "react";
import {
  Pressable,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
  GestureResponderEvent,
  StyleSheet,
} from "react-native";
import { useTheme, useThemeColors } from "./theme-provider";
import { Spacing, Radius } from "./theme";
import { Text } from "./Text";

export interface ButtonProps {
  onPress?: (event: GestureResponderEvent) => void;
  label?: string;
  children?: React.ReactNode;
  variant?: "solid" | "outline" | "ghost" | "soft";
  color?: "primary" | "secondary" | "success" | "error" | "neutral";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  disabled?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  style?: ViewStyle;
  labelStyle?: TextStyle;
}

export const Button: React.FC<ButtonProps> = ({
  onPress,
  label,
  children,
  variant = "solid",
  color = "primary",
  size = "md",
  loading = false,
  disabled = false,
  iconLeft,
  iconRight,
  style,
  labelStyle,
}) => {
  const { isDark } = useTheme();
  const theme = useThemeColors();
  
  // Determine colors based on theme & props
  let bgColor: string = "transparent";
  let textColor: string = theme.text;
  let borderColor: string = "transparent";
  let borderW: number = 0;

  const isNeutral = color === "neutral";

  if (variant === "solid") {
    bgColor = isNeutral 
      ? (isDark ? theme.panel : theme.border) 
      : (theme[color as keyof typeof theme] as string);
    textColor = isNeutral ? theme.text : theme.white;
  } else if (variant === "outline") {
    bgColor = "transparent";
    textColor = isNeutral ? theme.text : (theme[`${color}Text` as keyof typeof theme] || theme[color as keyof typeof theme]) as string;
    borderColor = isNeutral ? theme.border : (theme[color as keyof typeof theme] as string);
    borderW = 1.5;
  } else if (variant === "ghost") {
    bgColor = "transparent";
    textColor = isNeutral ? theme.textSecondary : (theme[`${color}Text` as keyof typeof theme] || theme[color as keyof typeof theme]) as string;
  } else if (variant === "soft") {
    bgColor = isNeutral 
      ? (isDark ? "rgba(31, 41, 55, 0.7)" : "rgba(229, 231, 235, 0.9)")
      : (theme[`${color}Light` as keyof typeof theme] || "rgba(79, 70, 229, 0.1)") as string;
    textColor = isNeutral ? theme.text : (theme[`${color}Text` as keyof typeof theme] || theme[color as keyof typeof theme]) as string;
  }

  // Size configurations
  let btnPaddingY: number = Spacing.md;
  let btnPaddingX: number = Spacing.xl;
  let txtVariant: "caption" | "bodySm" | "body" = "bodySm";
  let txtWeight: "normal" | "medium" | "semibold" | "bold" = "semibold";

  if (size === "sm") {
    btnPaddingY = Spacing.sm;
    btnPaddingX = Spacing.md;
    txtVariant = "caption";
  } else if (size === "lg") {
    btnPaddingY = Spacing.lg;
    btnPaddingX = Spacing["2xl"];
    txtVariant = "body";
    txtWeight = "bold";
  }

  const flatStyle = StyleSheet.flatten(style) || {};
  const hasCustomHeight = flatStyle.height !== undefined;

  const containerStyle: ViewStyle = {
    backgroundColor: bgColor,
    borderColor: borderColor,
    borderWidth: borderW,
    borderRadius: Radius.full, // Modern startup fully rounded capsule buttons
    paddingVertical: hasCustomHeight ? 0 : btnPaddingY,
    paddingHorizontal: btnPaddingX,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    opacity: disabled ? 0.55 : 1,
    gap: Spacing.sm,
  };

  const loaderColor = variant === "solid" && !isNeutral 
    ? theme.white 
    : (theme[color as keyof typeof theme] as string);

  return (
    <Pressable
      onPress={disabled || loading ? undefined : onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        containerStyle,
        pressed && !disabled && !loading && { opacity: 0.75 }, // Premium static touch opacity feedback
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator 
          size="small" 
          color={loaderColor} 
        />
      ) : (
        <>
          {iconLeft && iconLeft}
          {label ? (
            <Text
              variant={txtVariant}
              weight={txtWeight}
              numberOfLines={1}
              style={[
                { color: textColor, lineHeight: undefined },
                labelStyle
              ]}
            >
              {label}
            </Text>
          ) : (
            children
          )}
          {iconRight && iconRight}
        </>
      )}
    </Pressable>
  );
};
