import React from "react";
import { Text as RNText, StyleSheet, TextProps as RNTextProps, TextStyle } from "react-native";
import { useThemeColors } from "./theme-provider";
import { Typography, TypographyVariant, TypographyWeight } from "./theme";

export interface TextProps extends RNTextProps {
  variant?: TypographyVariant;
  weight?: TypographyWeight;
  color?: "text" | "textSecondary" | "textMuted" | "primary" | "secondary" | "success" | "error" | "warning" | "white" | "black" | "primaryText" | "secondaryText" | "successText" | "errorText" | "warningText";
  align?: TextStyle["textAlign"];
  italic?: boolean;
}

export const Text: React.FC<TextProps> = ({
  children,
  variant = "body",
  weight,
  color = "text",
  align,
  italic,
  style,
  ...rest
}) => {
  const theme = useThemeColors();

  const customStyle: TextStyle = {
    fontSize: Typography.sizes[variant],
    lineHeight: Typography.lineHeights[variant],
    color: theme[color as keyof typeof theme] as string,
  };

  // Resolve weight
  if (weight) {
    customStyle.fontWeight = Typography.weights[weight];
  } else if (variant === "h1" || variant === "h2") {
    customStyle.fontWeight = Typography.weights.bold;
  } else if (variant === "h3") {
    customStyle.fontWeight = Typography.weights.semibold;
  } else {
    customStyle.fontWeight = Typography.weights.normal;
  }

  // Mono fonts
  if (variant === "code") {
    customStyle.fontFamily = "monospace";
  }

  if (align) customStyle.textAlign = align;
  if (italic) customStyle.fontStyle = "italic";

  return (
    <RNText style={[customStyle, style] as any} {...rest}>
      {children}
    </RNText>
  );
};
