import React from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { X, Car, Sparkles, Coffee, Store, Shield, Check, Plus } from "lucide-react-native";

// UI System Components & Theme
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";

export default function SwitchersModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const theme = useThemeColors();
  const { showToast } = useToast();
  
  // Active tenant organization context
  const { memberships, activeOrg, setActiveOrgId } = useOrganization();

  const handleSelectOrg = async (orgId: string, orgName: string) => {
    try {
      await setActiveOrgId(orgId);
      showToast(`Switched active context to ${orgName}`, "success");
      // Go back to close the modal
      router.back();
    } catch (err) {
      showToast("Failed to switch business context", "error");
    }
  };

  // Helper to determine icon, color, and stats based on vertical type
  const getVerticalConfig = (businessType?: string) => {
    switch (businessType) {
      case "car wash":
        return {
          icon: <Car size={20} color="#00B4F0" />,
          borderColor: "#00B4F0",
          bgColor: "#EFFBFF",
          darkBgColor: "#0D2E45",
          accentText: "#0084B6",
          badgeLabel: "Car Wash",
          stats: "2 Vehicles in Queue • Bay 1 Active",
        };
      case "salon":
        return {
          icon: <Sparkles size={20} color="#EC4899" />,
          borderColor: "#EC4899",
          bgColor: "#FDF2F8",
          darkBgColor: "#450A0A",
          accentText: "#DB2777",
          badgeLabel: "Hair Salon",
          stats: "3 Stylists Active • 2 Bookings Today",
        };
      case "restaurant":
        return {
          icon: <Coffee size={20} color="#F59E0B" />,
          borderColor: "#F59E0B",
          bgColor: "#FEF3C7",
          darkBgColor: "#451A03",
          accentText: "#D97706",
          badgeLabel: "Restaurant",
          stats: "Table 1 Occupied • Kitchen Active",
        };
      case "retail":
      default:
        return {
          icon: <Store size={20} color="#10B981" />,
          borderColor: "#10B981",
          bgColor: "#ECFDF5",
          darkBgColor: "#064E3B",
          accentText: "#059669",
          badgeLabel: "Retail Shop",
          stats: "24 Items in Stock • Low Stock Alert",
        };
    }
  };

  const getRoleBadgeStyle = (role: string) => {
    switch (role) {
      case "owner":
        return { bg: "warningLight", text: "warningText", label: "Owner" };
      case "admin":
        return { bg: "primaryLight", text: "primaryText", label: "Admin" };
      case "cashier":
        return { bg: "successLight", text: "successText", label: "Cashier" };
      default:
        return { bg: "neutralLight", text: "textSecondary", label: "Member" };
    }
  };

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
          <Text variant="h3" weight="bold">Switch Business</Text>
          <Text variant="caption" color="textSecondary">Select POS terminal context</Text>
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

      {/* 2. Visual Vertical Roster Grid */}
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}
      >
        <View gap="xs">
          <Text variant="body" weight="bold">Joined Businesses</Text>
          <Text variant="caption" color="textSecondary">
            Tap a card below to switch your POS session to that business's layout and logs.
          </Text>
        </View>

        <View gap="md">
          {memberships.map((member) => {
            const isActive = member.organisationId === activeOrg?.organisationId;
            const config = getVerticalConfig(member.businessType);
            const roleStyle = getRoleBadgeStyle(member.role);

            return (
              <TouchableOpacity
                key={member.organisationId}
                activeOpacity={0.9}
                onPress={() => handleSelectOrg(member.organisationId, member.name)}
              >
                <Card 
                  glow={isActive}
                  style={[
                    styles.verticalCard,
                    {
                      borderColor: isActive ? config.borderColor : theme.border,
                      borderWidth: isActive ? 2 : 1,
                      backgroundColor: theme.surface,
                    }
                  ]}
                >
                  {/* Top line details */}
                  <View row align="center" justify="space-between" style={{ width: "100%" }}>
                    <View row align="center" gap="md">
                      <View 
                        centered 
                        rounded="xl" 
                        style={{ 
                          width: 44, 
                          height: 44, 
                          backgroundColor: isDark ? config.darkBgColor : config.bgColor,
                          borderColor: config.borderColor,
                          borderWidth: 1
                        }}
                      >
                        {member.logoUrl ? (
                          <Avatar source={member.logoUrl} name={member.name} size="sm" />
                        ) : (
                          config.icon
                        )}
                      </View>
                      <View>
                        <Text variant="body" weight="bold" color="text">
                          {member.name}
                        </Text>
                        <View row align="center" gap="xs" style={{ marginTop: 2 }}>
                          <Shield size={10} color={theme.textSecondary} />
                          <Text variant="caption" color="textSecondary" weight="medium" style={{ textTransform: "capitalize" }}>
                            {roleStyle.label} Role
                          </Text>
                        </View>
                      </View>
                    </View>

                    {/* Circular Check/Selected Badge */}
                    {isActive ? (
                      <View 
                        centered 
                        rounded="full" 
                        style={{ 
                          width: 24, 
                          height: 24, 
                          backgroundColor: config.borderColor 
                        }}
                      >
                        <Check size={14} color={theme.white} strokeWidth={3.5} />
                      </View>
                    ) : (
                      <View 
                        style={{ 
                          width: 24, 
                          height: 24, 
                          borderRadius: 12, 
                          borderWidth: 2, 
                          borderColor: theme.border 
                        }} 
                      />
                    )}
                  </View>

                  {/* Horizontal Divider */}
                  <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.md }} />

                  {/* Bottom Stats & Verticals Info */}
                  <View row align="center" justify="space-between" style={{ width: "100%" }}>
                    <Text variant="caption" color="textSecondary" weight="semibold">
                      {config.stats}
                    </Text>
                    <View 
                      rounded="full" 
                      paddingX="sm" 
                      paddingY="xs"
                      style={{ 
                        backgroundColor: isDark ? config.darkBgColor : config.bgColor 
                      }}
                    >
                      <Text variant="caption" weight="bold" style={{ color: config.accentText, fontSize: 9, textTransform: "uppercase" }}>
                        {config.badgeLabel}
                      </Text>
                    </View>
                  </View>
                </Card>
              </TouchableOpacity>
            );
          })}

          <Button
            variant="outline"
            color="primary"
            label="Create New Business"
            iconLeft={<Plus size={18} color={theme.primary} />}
            onPress={() => {
              router.dismissAll();
              router.push("/auth?newOrg=true" as any);
            }}
            style={{ marginTop: Spacing.md }}
          />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  verticalCard: {
    padding: Spacing.md + 2,
    borderRadius: Radius["2xl"],
    shadowColor: "#000000",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
});
