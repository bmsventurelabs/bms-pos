import React from "react";
import { Pressable, ScrollView, ViewStyle, StyleSheet, Platform } from "react-native";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface TabItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
}

export interface TabsProps {
  tabs: TabItem[];
  activeTab: string;
  onChange: (key: string) => void;
  variant?: "solid" | "underline" | "outline";
  containerStyle?: ViewStyle;
}

export const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeTab,
  onChange,
  variant = "solid",
  containerStyle,
}) => {
  const theme = useThemeColors();

  // Solid Variant: Pill panel with active floating background card
  if (variant === "solid") {
    return (
      <View
        row
        bg="panel"
        style={[
          styles.solidContainer,
          {
            padding: 4,
            borderRadius: Radius.xl,
            gap: 2,
          },
          containerStyle,
        ]}
      >
        {tabs.map((tab) => {
          const isActive = tab.key === activeTab;
          const platformShadow = Platform.select({
            web: isActive
              ? { boxShadow: "0px 1px 2px rgba(0, 0, 0, 0.06)" }
              : {},
            default: isActive
              ? {
                  shadowColor: "#000",
                  shadowOffset: { width: 0, height: 1 },
                  shadowOpacity: 0.06,
                  shadowRadius: 1.5,
                  elevation: 1,
                }
              : {},
          } as any);

          return (
            <Pressable
              key={tab.key}
              onPress={() => onChange(tab.key)}
              style={({ pressed }) => [
                styles.tabItem,
                {
                  borderRadius: Radius.lg,
                  backgroundColor: isActive ? theme.surface : "transparent",
                  opacity: pressed ? 0.8 : 1,
                  paddingVertical: Spacing.sm,
                },
                platformShadow,
              ] as any}
            >
              <View row align="center" justify="center" gap="xs">
                {tab.icon && tab.icon}
                <Text
                  variant="bodySm"
                  weight={isActive ? "semibold" : "medium"}
                  color={isActive ? "text" : "textSecondary"}
                >
                  {tab.label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  }

  // Underline Variant: Flat row with a clean border bottom accent highlight
  if (variant === "underline") {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[
          styles.underlineContainer,
          {
            borderBottomWidth: 1,
            borderBottomColor: theme.border,
          },
          containerStyle,
        ]}
      >
        {tabs.map((tab) => {
          const isActive = tab.key === activeTab;
          return (
            <Pressable
              key={tab.key}
              onPress={() => onChange(tab.key)}
              style={({ pressed }) => [
                styles.tabItem,
                {
                  borderBottomWidth: 2.5,
                  borderBottomColor: isActive ? theme.primary : "transparent",
                  paddingVertical: Spacing.md,
                  paddingHorizontal: Spacing.md,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <View row align="center" justify="center" gap="xs">
                {tab.icon && tab.icon}
                <Text
                  variant="bodySm"
                  weight={isActive ? "bold" : "medium"}
                  color={isActive ? "primary" : "textSecondary"}
                >
                  {tab.label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    );
  }

  // Outline Variant: segmented button outline capsules
  return (
    <View
      row
      style={[
        styles.outlineContainer,
        {
          borderColor: theme.border,
          borderWidth: 1,
          borderRadius: Radius["2xl"],
          overflow: "hidden",
        },
        containerStyle,
      ]}
    >
      {tabs.map((tab, idx) => {
        const isActive = tab.key === activeTab;
        const isLast = idx === tabs.length - 1;

        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            style={({ pressed }) => [
              styles.tabItem,
              {
                backgroundColor: isActive ? theme.primaryLight : "transparent",
                borderRightWidth: isLast ? 0 : 1,
                borderRightColor: theme.border,
                paddingVertical: Spacing.sm,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <View row align="center" justify="center" gap="xs">
              {tab.icon && tab.icon}
              <Text
                variant="bodySm"
                weight={isActive ? "semibold" : "medium"}
                color={isActive ? "primaryText" : "textSecondary"}
              >
                {tab.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  solidContainer: {
    width: "100%",
  },
  underlineContainer: {
    flexDirection: "row",
    width: "100%",
  },
  outlineContainer: {
    flexDirection: "row",
    width: "100%",
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
