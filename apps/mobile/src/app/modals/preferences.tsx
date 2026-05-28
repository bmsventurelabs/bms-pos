import React, { useState } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { X, Sliders, Globe, Banknote } from "lucide-react-native";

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

  // Local Preferences State
  const [selectedLanguage, setSelectedLanguage] = useState("en-ZA");

  const handleLanguageChange = (code: string, name: string) => {
    setSelectedLanguage(code);
    showToast(`Language updated to ${name}`, "success");
  };

  return (
    <View flex bg="background" style={{ paddingTop: Platform.OS === "ios" ? insets.top : Spacing.md }}>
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
          <Text variant="caption" color="textSecondary">Localization and layout aesthetics</Text>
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

        {/* 2. Currency Display Info (Rand symbol fixed standard) */}
        <Card border style={{ padding: Spacing.lg, gap: Spacing.md, borderColor: themeColors.border }}>
          <View row align="center" gap="sm">
            <Banknote size={20} color={themeColors.primary} />
            <Text variant="body" weight="bold">Regional Currency Display</Text>
          </View>
          
          <View gap="xs">
            <Text variant="bodySm" weight="medium">South African Rand (ZAR)</Text>
            <Text variant="caption" color="textSecondary">
              All prices, subtotals, costs, and drawer floats will represent the South African Rand symbol (R) as standard terminal parameter.
            </Text>
          </View>

          <View 
            row 
            align="center" 
            justify="space-between" 
            bg="panel" 
            rounded="xl" 
            padding="md"
            style={{ marginTop: Spacing.xs }}
          >
            <Text variant="body" weight="bold" color="primaryText">R 150.00</Text>
            <Text variant="caption" color="textMuted">Sample Format</Text>
          </View>
        </Card>

        {/* 3. Language & Localization Configurator */}
        <Card border style={{ padding: Spacing.lg, gap: Spacing.md, borderColor: themeColors.border }}>
          <View row align="center" gap="sm">
            <Globe size={20} color={themeColors.primary} />
            <Text variant="body" weight="bold">Terminal Language</Text>
          </View>

          <View gap="sm">
            {/* SA English */}
            <TouchableOpacity 
              activeOpacity={0.8}
              onPress={() => handleLanguageChange("en-ZA", "English (ZAR)")}
              style={[
                styles.optionRow,
                { 
                  borderColor: selectedLanguage === "en-ZA" ? themeColors.primary : themeColors.border,
                  backgroundColor: selectedLanguage === "en-ZA" ? themeColors.primaryLight : "transparent",
                }
              ]}
            >
              <Text variant="bodySm" weight="semibold">English (South Africa)</Text>
              {selectedLanguage === "en-ZA" && (
                <View bg="primary" rounded="full" style={{ width: 8, height: 8 }} />
              )}
            </TouchableOpacity>

            {/* Zulu */}
            <TouchableOpacity 
              activeOpacity={0.8}
              onPress={() => handleLanguageChange("zu-ZA", "isiZulu")}
              style={[
                styles.optionRow,
                { 
                  borderColor: selectedLanguage === "zu-ZA" ? themeColors.primary : themeColors.border,
                  backgroundColor: selectedLanguage === "zu-ZA" ? themeColors.primaryLight : "transparent",
                }
              ]}
            >
              <Text variant="bodySm" weight="semibold">isiZulu</Text>
              {selectedLanguage === "zu-ZA" && (
                <View bg="primary" rounded="full" style={{ width: 8, height: 8 }} />
              )}
            </TouchableOpacity>

            {/* Sotho */}
            <TouchableOpacity 
              activeOpacity={0.8}
              onPress={() => handleLanguageChange("st-ZA", "Sesotho")}
              style={[
                styles.optionRow,
                { 
                  borderColor: selectedLanguage === "st-ZA" ? themeColors.primary : themeColors.border,
                  backgroundColor: selectedLanguage === "st-ZA" ? themeColors.primaryLight : "transparent",
                }
              ]}
            >
              <Text variant="bodySm" weight="semibold">Sesotho</Text>
              {selectedLanguage === "st-ZA" && (
                <View bg="primary" rounded="full" style={{ width: 8, height: 8 }} />
              )}
            </TouchableOpacity>
          </View>
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1.5,
    marginTop: Spacing.xs,
  },
});
