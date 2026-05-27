import React, { useEffect, useRef } from "react";
import { Animated, Easing, ViewStyle } from "react-native";
import { Loader2 } from "lucide-react-native";
import { useThemeColors } from "./theme-provider";

export interface SpinnerProps {
  size?: "sm" | "md" | "lg";
  color?: "primary" | "success" | "white" | "muted";
  style?: ViewStyle;
}

export const Spinner: React.FC<SpinnerProps> = ({
  size = "md",
  color = "primary",
  style,
}) => {
  const theme = useThemeColors();
  const spinAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Continuous infinite rotation with linear easing
    const animation = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 850,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    animation.start();

    return () => {
      animation.stop();
    };
  }, []);

  const spin = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  // Size specifications mapping
  const sizes = {
    sm: 16,
    md: 24,
    lg: 36,
  }[size];

  // Color selection
  const strokeColor = {
    primary: theme.primary,
    success: theme.success,
    white: theme.white,
    muted: theme.textMuted,
  }[color];

  return (
    <Animated.View
      style={[
        {
          width: sizes,
          height: sizes,
          justifyContent: "center",
          alignItems: "center",
          transform: [{ rotate: spin }],
        },
        style,
      ]}
    >
      <Loader2 size={sizes} color={strokeColor} />
    </Animated.View>
  );
};
