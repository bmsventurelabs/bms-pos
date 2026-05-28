import React, { useState } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { Building, User, Lock, Sliders, Settings, Users, Award, UserCheck, Sparkles, X } from "lucide-react-native";

// UI System Components & Theme
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../../convex/_generated/api";

export default function SettingsModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { activeOrg } = useOrganization();

  // Query authenticated cashier details
  const user = useQuery(api.users.viewer);
  
  // Shift alert visibility state
  const [showShiftAlert, setShowShiftAlert] = useState(true);

  // Construct full name
  const firstName = user?.firstName || "";
  const lastName = user?.lastName || "";
  const fullName = firstName && lastName ? `${firstName} ${lastName}` : (user?.name || "Cashier");

  // Roster Items Configuration (Compact & Clean style matching request)
  const menuItems = [
    {
      key: "switchers",
      label: activeOrg?.name || "Select Business",
      subLabel: "Switch active organisation",
      iconLeft: <Building size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/switchers" as any);
      },
    },
    {
      key: "profile",
      label: "My Profile",
      subLabel: "Personal user metadata",
      iconLeft: <User size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/profile" as any);
      },
    },
    {
      key: "credentials",
      label: "My Credentials",
      subLabel: "POS secure checkout PIN",
      iconLeft: <Lock size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/credentials" as any);
      },
    },
    {
      key: "preferences",
      label: "My Preferences",
      subLabel: "Theme toggles & Rand formats",
      iconLeft: <Sliders size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/preferences" as any);
      },
    },
    {
      key: "business-settings",
      label: "Business Settings",
      subLabel: "Company parameters & commissions",
      iconLeft: <Settings size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/business-settings" as any);
      },
    },
    {
      key: "customers",
      label: "Customers",
      subLabel: "CRM database & book accounts",
      iconLeft: <Users size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/customers" as any);
      },
    },
    {
      key: "loyalty",
      label: "Loyalty Programs",
      subLabel: "Points, stamps & cashback rules",
      iconLeft: <Award size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/loyalty" as any);
      },
    },
    {
      key: "team",
      label: "Team Manager",
      subLabel: "Staff roster & overrides",
      iconLeft: <UserCheck size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/team" as any);
      },
    },
  ];

  return (
    <View flex bg="background" style={{ paddingTop: Platform.OS === "ios" ? insets.top : Spacing.md }}>
      {/* 1. Header Bar */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        paddingY="md"
        border="bottom"
        style={{ height: 60, borderBottomColor: theme.border }}
      >
        <View>
          <Text variant="h3" weight="bold">Settings Menu</Text>
          <Text variant="caption" color="textSecondary">Configure POS terminal settings</Text>
        </View>
        <TouchableOpacity 
          activeOpacity={0.7}
          onPress={() => router.back()}
          style={{ 
            backgroundColor: theme.panel, 
            width: 36, 
            height: 36, 
            borderRadius: Radius.full, 
            alignItems: "center", 
            justifyContent: "center",
            borderWidth: 1,
            borderColor: theme.border
          }}
        >
          <X size={18} color={theme.text} />
        </TouchableOpacity>
      </View>

      {/* Scrollable Modal Content */}
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingVertical: Spacing.lg, gap: Spacing.md }}
      >
        {/* 2. Header Profile Section (Compact horizontal row layout matching request) */}
        <View paddingX="lg" style={{ marginBottom: Spacing.sm }}>
          <View row align="center" gap="md">
            <Avatar name={fullName} size="md" />
            <View flex gap="xs">
              <Text variant="body" weight="bold" color="text">
                {fullName}
              </Text>
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => {
                  router.push("/modals/profile" as any);
                }}
              >
                <Text variant="bodySm" color="successText" weight="medium">
                  My Profile
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          
          {/* Sub-rating and active badge row */}
          <View row align="center" gap="sm" style={{ marginTop: Spacing.sm }}>
            <View row align="center" gap="xs">
              <Text variant="caption" weight="bold" color="warningText">⭐ 5.0</Text>
              <Text variant="caption" color="textSecondary" weight="medium">Rating</Text>
            </View>
            <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: theme.textMuted }} />
            <Text variant="caption" color="primaryText" weight="bold" style={{ textTransform: "uppercase" }}>
              {activeOrg?.name || "BMS POS"}
            </Text>
          </View>
        </View>

        {/* 3. Your App Alert Card Section (Matches "Your app needs an update" container box layout) */}
        {showShiftAlert && (
          <View 
            bg="primaryLight" 
            rounded="xl" 
            padding="md" 
            marginX="lg" 
            style={{ 
              borderColor: theme.border, 
              borderWidth: 1, 
              position: "relative",
              marginBottom: Spacing.sm
            }}
          >
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={() => setShowShiftAlert(false)}
              style={{ position: "absolute", top: Spacing.sm, right: Spacing.sm, zIndex: 1 }}
            >
              <X size={14} color={theme.textMuted} />
            </TouchableOpacity>

            <View row align="center" gap="md" style={{ paddingRight: Spacing.sm }}>
              <View bg="primary" centered rounded="full" style={{ width: 36, height: 36 }}>
                <Sparkles size={16} color={theme.white} />
              </View>
              <View flex gap="xs">
                <Text variant="bodySm" weight="bold" color="text">Shift Commission Active</Text>
                <Text variant="caption" color="textSecondary">Earn extra 15% on retail sales</Text>
                <TouchableOpacity 
                  activeOpacity={0.7}
                  onPress={() => {
                    router.push("/modals/business-settings" as any);
                  }}
                  style={{ marginTop: 2 }}
                >
                  <Text variant="caption" weight="bold" color="primaryText">VIEW DETAILS</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* Divider */}
        <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs, marginHorizontal: Spacing.lg }} />

        {/* 4. Compact borderless list menu items without right chevrons (Flat layout matching request) */}
        <View style={{ paddingHorizontal: Spacing.lg }}>
          {menuItems.map((item) => (
            <TouchableOpacity 
              key={item.key}
              activeOpacity={0.7}
              onPress={item.onPress}
              style={{ 
                flexDirection: "row", 
                alignItems: "center", 
                paddingVertical: Spacing.md - 1,
                gap: Spacing.md
              }}
            >
              <View style={{ width: 24, alignItems: "center" }}>
                {item.iconLeft}
              </View>
              <View flex gap="xs">
                <Text variant="bodySm" weight="semibold" color="text">
                  {item.label}
                </Text>
                {item.subLabel && (
                  <Text variant="caption" color="textSecondary" style={{ fontSize: 11 }}>
                    {item.subLabel}
                  </Text>
                )}
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
