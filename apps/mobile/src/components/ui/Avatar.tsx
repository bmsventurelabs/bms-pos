import React, { useState } from "react";
import { Image as RNImage, ImageStyle, StyleSheet, ViewStyle } from "react-native";
import { useThemeColors } from "./theme-provider";
import { Radius } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface AvatarProps {
  source?: string | null;
  name?: string;
  size?: "sm" | "md" | "lg" | "xl";
  shape?: "circle" | "rounded";
  containerStyle?: ViewStyle;
  style?: ViewStyle;
}

export const Avatar: React.FC<AvatarProps> = ({
  source,
  name = "User",
  size = "md",
  shape = "circle",
  containerStyle,
  style,
}) => {
  const theme = useThemeColors();
  const [hasError, setHasError] = useState(false);

  // Extract initials: "John Doe" -> "JD"
  const getInitials = (fullName: string) => {
    const parts = fullName.trim().split(/\s+/);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  // Size configurations
  const dimensions = {
    sm: { size: 32, fontSize: 12 },
    md: { size: 40, fontSize: 15 },
    lg: { size: 56, fontSize: 20 },
    xl: { size: 72, fontSize: 26 },
  }[size];

  // Dynamically support custom style overrides (e.g. width/height)
  const mergedStyle = StyleSheet.flatten([containerStyle, style]);
  const customWidth = mergedStyle?.width;
  const customHeight = mergedStyle?.height;
  const customBorderRadius = mergedStyle?.borderRadius;

  const avatarWidth = typeof customWidth === "number" ? customWidth : dimensions.size;
  const avatarHeight = typeof customHeight === "number" ? customHeight : dimensions.size;
  const avatarBorderRadius = typeof customBorderRadius === "number"
    ? customBorderRadius
    : (shape === "circle" ? avatarWidth / 2 : Radius.xl);

  // Proportional initials font scaling
  const calculatedFontSize = typeof customHeight === "number"
    ? Math.round(customHeight * 0.35)
    : dimensions.fontSize;

  const avatarContainerStyle: ViewStyle = {
    width: avatarWidth,
    height: avatarHeight,
    borderRadius: avatarBorderRadius,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: theme.primaryLight, // Premium pastel light background
  };

  const imageStyle: ImageStyle = {
    width: avatarWidth,
    height: avatarHeight,
    borderRadius: avatarBorderRadius,
  };

  return (
    <View style={[avatarContainerStyle, containerStyle, style]}>
      {source && !hasError ? (
        <RNImage
          source={{ uri: source }}
          style={imageStyle}
          onError={() => setHasError(true)}
          resizeMode="cover"
        />
      ) : (
        // High fidelity text-initials fallback
        <Text
          variant="body"
          weight="bold"
          color="primaryText"
          style={{
            fontSize: calculatedFontSize,
            lineHeight: calculatedFontSize,
          }}
        >
          {getInitials(name)}
        </Text>
      )}
    </View>
  );
};
