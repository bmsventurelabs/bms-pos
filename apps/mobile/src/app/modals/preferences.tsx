import React from "react";
import { StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { X, Sliders } from "lucide-react-native";

// UI System Components & Hooks
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Toggle } from "@/components/ui/Toggle";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";

export default function PreferencesModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const themeColors = useThemeColors();
  const { showToast } = useToast();

  // Theme configuration from provider
  const { isDark, toggleColorScheme } = useTheme();

  return (
    <View flex bg="background" style={{ paddingTop: Spacing.md }}>
      {/* Header bar */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        paddingY="md"
        border="bottom"
        style={{ height: 60, borderBottomColor: themeColors.border }}
      >
        <View>
          <Text variant="h3" weight="bold">My Preferences</Text>
        </View>
        <TouchableOpacity 
          activeOpacity={0.7}
          onPress={() => router.back()}
          style={{ 
            backgroundColor: themeColors.panel, 
            width: 36, 
            height: 36, 
            borderRadius: Radius.full, 
            alignItems: "center", 
            justifyContent: "center",
            borderWidth: 1,
            borderColor: themeColors.border
          }}
        >
          <X size={18} color={themeColors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}
      >
        {/* 1. Theme Configuration Card */}
        <Card border style={{ padding: Spacing.lg, gap: Spacing.md, borderColor: themeColors.border }}>
          <View row align="center" gap="sm">
            <Sliders size={20} color={themeColors.primary} />
            <Text variant="body" weight="bold">Appearance Theme</Text>
          </View>
          
          <Toggle
            label="Dark Obsidian Mode"
            value={isDark}
            onValueChange={() => {
              toggleColorScheme();
              showToast(isDark ? "Switched to Light theme" : "Switched to Dark Obsidian theme", "success");
            }}
          />
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({});
