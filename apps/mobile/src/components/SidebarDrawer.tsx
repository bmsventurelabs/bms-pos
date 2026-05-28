import React, { useEffect, useState } from "react";
import { StyleSheet, Pressable, ScrollView, Dimensions, Platform, TouchableOpacity } from "react-native";
import Animated, { useSharedValue, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Building, User, Lock, Sliders, Settings, Users, Award, UserCheck, Sparkles, X } from "lucide-react-native";

// UI System Components & Theme
import { useThemeColors } from "@/components/ui/theme-provider";
import { useDrawer } from "@/context/DrawerContext";
import { useOrganization } from "@/context/OrganizationContext";
import { useToast } from "@/components/ui/Toast";
import { api } from "../../../../convex/_generated/api";
import { View } from "./ui/View";
import { Text } from "./ui/Text";
import { Avatar } from "./ui/Avatar";
import { Spacing, Radius } from "./ui/theme";

const DRAWER_WIDTH = 300;
const { height: SCREEN_HEIGHT } = Dimensions.get("window");

export default function SidebarDrawer() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { showToast } = useToast();
  const { isOpen, closeDrawer } = useDrawer();
  const { activeOrg } = useOrganization();

  // Query authenticated cashier details
  const user = useQuery(api.users.viewer);
  
  // Shift alert visibility state
  const [showShiftAlert, setShowShiftAlert] = useState(true);

  // Animation shared values
  const slideAnim = useSharedValue(-DRAWER_WIDTH);
  const fadeAnim = useSharedValue(0);

  // Sync animation values with isOpen state
  useEffect(() => {
    if (isOpen) {
      slideAnim.value = withTiming(0, { duration: 180 });
      fadeAnim.value = withTiming(0.4, { duration: 180 });
    } else {
      slideAnim.value = withTiming(-DRAWER_WIDTH, { duration: 160 });
      fadeAnim.value = withTiming(0, { duration: 160 });
    }
  }, [isOpen]);

  // Reanimated style definitions
  const animatedDrawerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slideAnim.value }],
  }));

  const animatedBackdropStyle = useAnimatedStyle(() => ({
    opacity: fadeAnim.value,
  }));

  // Always keep it mounted off-screen to allow snappy exit animations and pointer-events toggling.

  // Construct full name
  const firstName = user?.firstName || "";
  const lastName = user?.lastName || "";
  const fullName = firstName && lastName ? `${firstName} ${lastName}` : (user?.name || "Cashier");

  // Roster Items Configuration (Compact & Clean style matching target design layout)
  const menuItems = [
    {
      key: "switchers",
      label: activeOrg?.name || "Select Business",
      subLabel: "Switch active organisation",
      iconLeft: <Building size={20} color={theme.textSecondary} />,
      onPress: () => {
        closeDrawer();
        router.push("/modals/switchers" as any);
      },
    },
    {
      key: "profile",
      label: "My Profile",
      subLabel: "Personal user metadata",
      iconLeft: <User size={20} color={theme.textSecondary} />,
      onPress: () => {
        closeDrawer();
        router.push("/modals/profile" as any);
      },
    },
    {
      key: "credentials",
      label: "My Credentials",
      subLabel: "POS secure checkout PIN",
      iconLeft: <Lock size={20} color={theme.textSecondary} />,
      onPress: () => {
        closeDrawer();
        router.push("/modals/credentials" as any);
      },
    },
    {
      key: "preferences",
      label: "My Preferences",
      subLabel: "Theme toggles & Rand formats",
      iconLeft: <Sliders size={20} color={theme.textSecondary} />,
      onPress: () => {
        closeDrawer();
        router.push("/modals/preferences" as any);
      },
    },
    {
      key: "business-settings",
      label: "Business Settings",
      subLabel: "Company parameters & commissions",
      iconLeft: <Settings size={20} color={theme.textSecondary} />,
      onPress: () => {
        closeDrawer();
        router.push("/modals/business-settings" as any);
      },
    },
    {
      key: "customers",
      label: "Customers",
      subLabel: "CRM database & book accounts",
      iconLeft: <Users size={20} color={theme.textSecondary} />,
      onPress: () => {
        closeDrawer();
        router.push("/(tabs)/customers" as any);
      },
    },
    {
      key: "loyalty",
      label: "Loyalty Programs",
      subLabel: "Points, stamps & cashback rules",
      iconLeft: <Award size={20} color={theme.textSecondary} />,
      onPress: () => {
        closeDrawer();
        router.push("/modals/loyalty" as any);
      },
    },
    {
      key: "team",
      label: "Team Manager",
      subLabel: "Staff roster & overrides",
      iconLeft: <UserCheck size={20} color={theme.textSecondary} />,
      onPress: () => {
        closeDrawer();
        router.push("/modals/team" as any);
      },
    },
  ];

  return (
    <View 
      style={StyleSheet.absoluteFillObject} 
      pointerEvents={isOpen ? "box-none" : "none"}
    >
      {/* Dimmed Fading Backdrop */}
      <Pressable 
        style={[StyleSheet.absoluteFillObject, { backgroundColor: "transparent" }]}
        onPress={closeDrawer}
      >
        <Animated.View 
          style={[
            StyleSheet.absoluteFillObject, 
            { backgroundColor: "#000000" }, 
            animatedBackdropStyle
          ]} 
        />
      </Pressable>

      {/* Slide-out Panel container */}
      <Animated.View 
        style={[
          styles.drawerContainer, 
          { 
            backgroundColor: theme.surface, 
            borderRightColor: theme.border,
            paddingTop: Platform.OS === "ios" ? insets.top + Spacing.sm : Spacing.lg,
            paddingBottom: insets.bottom || Spacing.lg
          }, 
          animatedDrawerStyle
        ]}
      >
        {/* 1. Header Profile Section (Compact horizontal row layout matching request) */}
        <View paddingX="lg" style={{ marginBottom: Spacing.md }}>
          <View row align="center" gap="md">
            <Avatar name={fullName} size="md" />
            <View flex gap="xs">
              <Text variant="body" weight="bold" color="text">
                {fullName}
              </Text>
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => {
                  closeDrawer();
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

        {/* 2. Your App Alert Card Section (Matches "Your app needs an update" container box layout) */}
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
              marginBottom: Spacing.md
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
                    closeDrawer();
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

        {/* 3. Compact borderless list menu items without right chevrons (Flat layout matching request) */}
        <ScrollView 
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xl }}
        >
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
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  drawerContainer: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: DRAWER_WIDTH,
    height: SCREEN_HEIGHT,
    borderRightWidth: 1,
    shadowColor: "#000000",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 3, height: 0 },
    elevation: 16,
  },
});
