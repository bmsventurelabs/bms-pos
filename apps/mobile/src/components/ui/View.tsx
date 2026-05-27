import React from "react";
import { View as RNView, StyleSheet, ViewProps as RNViewProps, ViewStyle } from "react-native";
import { useTheme, useThemeColors } from "./theme-provider";
import { Spacing, Radius, Shadows, SpacingKey, RadiusKey } from "./theme";

export interface ViewProps extends RNViewProps {
  // Layout
  row?: boolean;
  flex?: number | boolean;
  centered?: boolean;
  align?: ViewStyle["alignItems"];
  justify?: ViewStyle["justifyContent"];
  gap?: SpacingKey;
  absolute?: boolean;
  relative?: boolean;
  
  // Spacing
  padding?: SpacingKey;
  paddingX?: SpacingKey;
  paddingY?: SpacingKey;
  margin?: SpacingKey;
  marginX?: SpacingKey;
  marginY?: SpacingKey;
  
  // Backgrounds
  bg?: "background" | "surface" | "panel" | "primary" | "secondary" | "success" | "error" | "warning" | "transparent" | "primaryLight" | "secondaryLight" | "successLight" | "errorLight" | "warningLight";
  
  // Borders & Corners
  rounded?: RadiusKey;
  border?: boolean | "top" | "bottom" | "left" | "right";
  borderColor?: string;
  
  // Special Visuals
  card?: boolean;
  shadow?: "sm" | "md" | "lg";
  glass?: boolean;
}

export const View: React.FC<ViewProps> = ({
  children,
  row,
  flex,
  centered,
  align,
  justify,
  gap,
  absolute,
  relative,
  padding,
  paddingX,
  paddingY,
  margin,
  marginX,
  marginY,
  bg = "transparent",
  rounded,
  border,
  borderColor,
  card,
  shadow,
  glass,
  style,
  ...rest
}) => {
  const { isDark } = useTheme();
  const theme = useThemeColors();

  const customStyle: ViewStyle = {};

  // Flex layout
  if (flex !== undefined) {
    customStyle.flex = typeof flex === "number" ? flex : 1;
  }
  if (row) customStyle.flexDirection = "row";
  if (centered) {
    customStyle.alignItems = "center";
    customStyle.justifyContent = "center";
  }
  if (align) customStyle.alignItems = align;
  if (justify) customStyle.justifyContent = justify;
  if (gap) customStyle.gap = Spacing[gap];
  if (absolute) customStyle.position = "absolute";
  if (relative) customStyle.position = "relative";

  // Spacings
  if (padding) customStyle.padding = Spacing[padding];
  if (paddingX) customStyle.paddingHorizontal = Spacing[paddingX];
  if (paddingY) customStyle.paddingVertical = Spacing[paddingY];
  if (margin) customStyle.margin = Spacing[margin];
  if (marginX) customStyle.marginHorizontal = Spacing[marginX];
  if (marginY) customStyle.marginVertical = Spacing[marginY];

  // Colors
  if (bg && bg !== "transparent") {
    customStyle.backgroundColor = theme[bg as keyof typeof theme] as string;
  }

  // Rounded corners
  if (rounded) {
    customStyle.borderRadius = Radius[rounded];
  }

  // Border styles
  if (border) {
    const borderCol = borderColor || theme.border;
    customStyle.borderStyle = "solid";
    
    if (border === true) {
      customStyle.borderWidth = 1;
      customStyle.borderColor = borderCol;
    } else {
      const edge = border.charAt(0).toUpperCase() + border.slice(1);
      (customStyle as any)[`border${edge}Width`] = 1;
      (customStyle as any)[`border${edge}Color`] = borderCol;
    }
  }

  // Card Surfacing
  if (card) {
    customStyle.backgroundColor = theme.surface;
    customStyle.borderRadius = Radius.lg;
    customStyle.borderWidth = 1;
    customStyle.borderColor = theme.border;
    
    // Apply soft shadow by default to cards
    const cardShadow = Shadows.sm;
    Object.assign(customStyle, cardShadow);
  }

  // Soft Shadows
  if (shadow) {
    Object.assign(customStyle, Shadows[shadow]);
  }

  // Glassmorphic layout (semi-transparent panel with border)
  if (glass) {
    customStyle.backgroundColor = bg === "transparent" 
      ? (isDark ? "rgba(17, 24, 39, 0.7)" : "rgba(255, 255, 255, 0.7)") 
      : theme[bg] as string;
    customStyle.borderRadius = Radius.lg;
    customStyle.borderWidth = 1;
    customStyle.borderColor = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.05)";
  }

  return (
    <RNView style={[customStyle, style]} {...rest}>
      {children}
    </RNView>
  );
};

