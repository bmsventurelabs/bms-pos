import React from "react";
import { Pressable, ViewStyle, StyleSheet } from "react-native";
import { Check } from "lucide-react-native";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius, Shadows } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface CheckboxCardProps {
  checked: boolean;
  onPress: () => void;
  title: string;
  description?: string;
  iconLeft?: React.ReactNode;
  badge?: string;
  color?: "primary" | "success" | "secondary";
  containerStyle?: ViewStyle;
}

export const CheckboxCard: React.FC<CheckboxCardProps> = ({
  checked,
  onPress,
  title,
  description,
  iconLeft,
  badge,
  color = "primary",
  containerStyle,
}) => {
  const theme = useThemeColors();

  // Define active color palette based on prop
  const activeColor = color === "success" ? theme.success : color === "secondary" ? theme.secondary : theme.primary;
  const activeLight = color === "success" ? theme.successLight : color === "secondary" ? theme.secondaryLight : theme.primaryLight;

  const cardStyle: ViewStyle = {
    borderWidth: 1.5,
    borderColor: checked ? activeColor : theme.border,
    backgroundColor: checked ? activeLight : theme.surface,
    borderRadius: Radius["2xl"],
    padding: Spacing.lg,
    flexDirection: "column",
    alignItems: "stretch",
    gap: Spacing.xs,
    ...Shadows.sm,
  };

  return (
    <Pressable
      onPress={onPress}
      style={[
        cardStyle,
        containerStyle,
      ]}
    >
      {/* Top grid row containing icon (left) and checkbox box (right) */}
      <View
        row
        align="center"
        justify={iconLeft ? "space-between" : "flex-end"}
        style={{ width: "100%", marginBottom: Spacing.sm }}
      >
        {iconLeft && (
          <View
            centered
            rounded="xl"
            bg={checked ? "surface" : "panel"}
            style={{ width: 40, height: 40 }}
          >
            {iconLeft}
          </View>
        )}

        {/* Modern Circular Checkbox on Top Right */}
        <View
          centered
          rounded="full"
          style={[
            styles.checkbox,
            {
              borderColor: checked ? activeColor : theme.border,
              backgroundColor: checked ? activeColor : "transparent",
              borderWidth: checked ? 0 : 2,
            },
          ]}
        >
          {checked && <Check size={14} color={theme.white} strokeWidth={3} />}
        </View>
      </View>

      {/* Bottom text block containing title, badge, and description */}
      <View gap="xs">
        <View row align="center" gap="sm">
          <Text variant="body" weight="semibold" color="text">
            {title}
          </Text>
          {badge && (
            <View
              paddingX="xs"
              paddingY="xs"
              rounded="full"
              bg={checked ? "surface" : "panel"}
              style={{ borderWidth: 1, borderColor: theme.border }}
            >
              <Text variant="caption" weight="bold" color="textSecondary">
                {badge}
              </Text>
            </View>
          )}
        </View>

        {description && (
          <Text variant="bodySm" color="textSecondary" numberOfLines={3}>
            {description}
          </Text>
        )}
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  checkbox: {
    width: 24,
    height: 24,
  },
});
