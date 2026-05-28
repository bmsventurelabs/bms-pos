import React, { useState } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform, Alert } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { Building, User, Lock, Sliders, Settings, Users, Award, UserCheck, Sparkles, X, LogOut, Plus } from "lucide-react-native";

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
import { useAuthActions } from "@convex-dev/auth/react";

export default function SettingsModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { activeOrg } = useOrganization();

  // Query authenticated cashier details
  const user = useQuery(api.users.viewer);
  
  // Auth state & logout triggers
  const { signOut } = useAuthActions();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleSignOut = async () => {
    setIsLoggingOut(true);
    try {
      await signOut();
      showToast("Signed out successfully", "success");
    } catch (err: any) {
      showToast("Failed to sign out", "error");
    } finally {
      setIsLoggingOut(false);
    }
  };

  const confirmSignOut = () => {
    Alert.alert(
      "Confirm Sign Out",
      "Are you sure you want to sign out of your POS session?",
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "Sign Out", 
          style: "destructive", 
          onPress: handleSignOut 
        }
      ]
    );
  };
  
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
      key: "new-org",
      label: "Create New Business",
      subLabel: "Set up another business or branch",
      iconLeft: <Plus size={20} color={theme.primary} />,
      onPress: () => {
        router.push("/auth?newOrg=true" as any);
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
        style={{ height: 68, marginBottom: Spacing.xs }}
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
            width: 38, 
            height: 38, 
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
        contentContainerStyle={{ paddingBottom: Spacing.xl + 40, gap: Spacing.md }}
      >
        {/* 2. Header Profile Section */}
        <View paddingX="lg" style={{ marginBottom: Spacing.xs }}>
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
                <Text variant="bodySm" color="primaryText" weight="semibold">
                  View Profile
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          
          {/* Sub-rating and active badge row */}
          <View row align="center" gap="sm" style={{ marginTop: Spacing.md }}>
            <View row align="center" gap="xs" bg="warningLight" rounded="full" paddingX="sm" paddingY="xs">
              <Text variant="caption" weight="bold" color="warningText">⭐ 5.0 Rating</Text>
            </View>
            <View bg="primaryLight" rounded="full" paddingX="sm" paddingY="xs">
              <Text variant="caption" color="primaryText" weight="bold" style={{ textTransform: "uppercase" }}>
                🏢 {activeOrg?.name || "BMS POS"}
              </Text>
            </View>
          </View>
        </View>

        {/* 3. Your App Alert Card Section (Bubble, borderless) */}
        {showShiftAlert && (
          <View 
            bg="primaryLight" 
            rounded="2xl" 
            padding="md" 
            marginX="lg" 
            style={{ 
              position: "relative",
              marginBottom: Spacing.xs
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
              <View bg="primary" centered rounded="full" style={{ width: 38, height: 38 }}>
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

        {/* 4. Compact borderless list menu items grouped in a soft tactile card container */}
        <View paddingX="lg" gap="md">
          <Card 
            border={false}
            bg="surface"
            style={{ 
              borderRadius: Radius["2xl"], 
              padding: Spacing.sm,
              shadowColor: "#000000",
              shadowOpacity: isDark ? 0.2 : 0.02,
              shadowRadius: 12,
              elevation: 2,
            }}
          >
            {menuItems.map((item, index) => (
              <TouchableOpacity 
                key={item.key}
                activeOpacity={0.6}
                onPress={item.onPress}
                style={{ 
                  flexDirection: "row", 
                  alignItems: "center", 
                  paddingVertical: Spacing.md,
                  paddingHorizontal: Spacing.md,
                  backgroundColor: "transparent",
                  borderBottomWidth: index === menuItems.length - 1 ? 0 : 1,
                  borderBottomColor: theme.border,
                  gap: Spacing.md
                }}
              >
                <View 
                  centered 
                  style={{ 
                    width: 36, 
                    height: 36, 
                    borderRadius: Radius.md, 
                    backgroundColor: item.key === "new-org" ? theme.primaryLight : theme.panel,
                  }}
                >
                  {item.iconLeft}
                </View>
                <View flex gap="xs">
                  <Text variant="body" weight="semibold" color="text">
                    {item.label}
                  </Text>
                  {item.subLabel && (
                    <Text variant="caption" color="textSecondary">
                      {item.subLabel}
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
            ))}
          </Card>
        </View>

        {/* 5. Destructive Session Actions (Sign Out) */}
        <View paddingX="lg" style={{ marginTop: Spacing.sm }}>
          <Card 
            border={false}
            bg="surface"
            style={{ 
              borderRadius: Radius["2xl"], 
              padding: Spacing.sm,
              shadowColor: "#000000",
              shadowOpacity: isDark ? 0.2 : 0.02,
              shadowRadius: 12,
              elevation: 2,
            }}
          >
            <TouchableOpacity 
              activeOpacity={0.6}
              onPress={confirmSignOut}
              disabled={isLoggingOut}
              style={{ 
                flexDirection: "row", 
                alignItems: "center", 
                paddingVertical: Spacing.md,
                paddingHorizontal: Spacing.md,
                gap: Spacing.md
              }}
            >
              <View 
                centered 
                style={{ 
                  width: 36, 
                  height: 36, 
                  borderRadius: Radius.md, 
                  backgroundColor: theme.errorLight,
                }}
              >
                <LogOut size={18} color={theme.error} />
              </View>
              <View flex gap="xs">
                <Text variant="body" weight="semibold" style={{ color: theme.error }}>
                  {isLoggingOut ? "Signing Out..." : "Sign Out"}
                </Text>
                <Text variant="caption" color="textSecondary">
                  End active POS cashier session
                </Text>
              </View>
            </TouchableOpacity>
          </Card>
        </View>
      </ScrollView>
    </View>
  );
}
