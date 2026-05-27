import React from "react";
import { Pressable, StyleSheet, ViewStyle } from "react-native";
import { ChevronRight } from "lucide-react-native";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface ListGroupItem {
  key: string;
  label: string;
  subLabel?: string;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  badge?: string;
  onPress?: () => void;
  disabled?: boolean;
}

export interface ListGroupProps {
  items: ListGroupItem[];
  containerStyle?: ViewStyle;
}

export const ListGroup: React.FC<ListGroupProps> = ({ items, containerStyle }) => {
  const theme = useThemeColors();

  return (
    <View
      border
      style={[
        styles.container,
        {
          borderColor: theme.border,
          backgroundColor: theme.surface,
          borderRadius: Radius["2xl"],
        },
        containerStyle,
      ]}
    >
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        const isFirst = idx === 0;

        const itemRadiusStyle = {
          borderTopLeftRadius: isFirst ? Radius["2xl"] - 1 : 0,
          borderTopRightRadius: isFirst ? Radius["2xl"] - 1 : 0,
          borderBottomLeftRadius: isLast ? Radius["2xl"] - 1 : 0,
          borderBottomRightRadius: isLast ? Radius["2xl"] - 1 : 0,
        };

        return (
          <View key={item.key}>
            <Pressable
              onPress={item.onPress}
              disabled={item.disabled || !item.onPress}
              style={({ pressed }) => [
                styles.itemRow,
                itemRadiusStyle,
                {
                  backgroundColor: pressed ? theme.panel : "transparent",
                  opacity: item.disabled ? 0.5 : 1,
                },
              ]}
            >
              {/* Left Side Content */}
              <View row align="center" gap="md" style={{ flex: 1 }}>
                {item.iconLeft && (
                  <View centered style={styles.iconContainer}>
                    {item.iconLeft}
                  </View>
                )}
                
                <View gap="xs" style={{ flex: 1 }}>
                  <Text variant="bodySm" weight="semibold" color="text">
                    {item.label}
                  </Text>
                  {item.subLabel && (
                    <Text variant="caption" color="textSecondary">
                      {item.subLabel}
                    </Text>
                  )}
                </View>
              </View>

              {/* Right Side Content */}
              <View row align="center" gap="sm">
                {item.badge && (
                  <View
                    paddingX="sm"
                    paddingY="xs"
                    rounded="full"
                    bg="primaryLight"
                    style={{ borderStyle: "solid" }}
                  >
                    <Text variant="caption" weight="bold" color="primaryText">
                      {item.badge}
                    </Text>
                  </View>
                )}
                
                {item.iconRight !== undefined ? (
                  item.iconRight
                ) : item.onPress ? (
                  <ChevronRight size={16} color={theme.textMuted} />
                ) : null}
              </View>
            </Pressable>

            {/* In-between items hair thin divider line */}
            {!isLast && (
              <View
                style={{
                  height: 1,
                  backgroundColor: theme.border,
                  marginLeft: item.iconLeft ? Spacing.xl * 2.5 : Spacing.lg,
                }}
              />
            )}
          </View>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    overflow: "hidden",
    width: "100%",
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md + 2,
    gap: Spacing.md,
  },
  iconContainer: {
    width: 24,
    height: 24,
  },
});
