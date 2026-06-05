import React, { useState } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform, Alert, Modal, KeyboardAvoidingView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useMutation } from "convex/react";
import { Building, User, Lock, Sliders, Settings, Award, UserCheck, ArrowLeft, LogOut, Plus, Check, ShieldCheck, X, Smartphone, ChevronDown, Hash, ShoppingBag, Trash2, Edit2, Camera, Play, MessageCircle, Send, Globe, ShoppingCart, Phone, Mail, MessageSquare, Music2, Users } from "lucide-react-native";
import { getChannelConfig, hexToRgba } from "../components/ops/opsHelpers";

// UI System Components & Theme
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../convex/_generated/api";
import { useAuthActions } from "@convex-dev/auth/react";
import { useSecurity } from "@/context/SecurityContext";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { activeOrg, memberships, setActiveOrgId } = useOrganization();

  // Connection persistent states

  const updateOrderChannels = useMutation(api.organisations.updateOrderChannels);

  const { signOutAndClear } = useSecurity();
  const [orgSheetOpen, setOrgSheetOpen] = useState(false);
  const [channelsSheetOpen, setChannelsSheetOpen] = useState(false);

  // Query authenticated cashier details
  const user = useQuery(api.users.viewer);
  
  // Auth state & logout triggers
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleSignOut = async () => {
    setIsLoggingOut(true);
    try {
      await signOutAndClear();
      showToast("Signed out successfully", "success");
      router.replace("/auth" as any);
    } catch (err: any) {
      showToast("Failed to sign out", "error");
    } finally {
      setIsLoggingOut(false);
    }
  };

  const confirmSignOut = () => {
    Alert.alert(
      "Confirm Sign Out",
      "Are you sure you want to sign out?",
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
  
  // Construct full name
  const firstName = user?.firstName || "";
  const lastName = user?.lastName || "";
  const fullName = firstName && lastName ? `${firstName} ${lastName}` : (user?.name || "Cashier");

  // Simplified settings items with absolutely no subLabels to reduce text footprint
  const menuItems = [
    {
      key: "profile",
      label: "My Profile",
      iconLeft: <User size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/profile" as any);
      },
    },
    {
      key: "credentials",
      label: "Change Phone Number",
      iconLeft: <Smartphone size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/credentials" as any);
      },
    },
    {
      key: "preferences",
      label: "My Preferences",
      iconLeft: <Sliders size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/preferences" as any);
      },
    },
    {
      key: "security",
      label: "Terminal Security Lock",
      iconLeft: <ShieldCheck size={20} color={theme.textSecondary} />,
      onPress: () => router.push("/modals/terminal-security" as any),
    },

    {
      key: "business-settings",
      label: "Business Settings",
      iconLeft: <Settings size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/business-settings" as any);
      },
    },
    {
      key: "order-channels",
      label: "Order Channels",
      iconLeft: <Hash size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/channels" as any);
      },
    },
    {
      key: "loyalty",
      label: "Loyalty Programs",
      iconLeft: <Award size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/loyalty" as any);
      },
    },
    {
      key: "team",
      label: "Team Manager",
      iconLeft: <UserCheck size={20} color={theme.textSecondary} />,
      onPress: () => {
        router.push("/modals/team" as any);
      },
    },
  ];

  return (
    <View flex bg="background" style={{ paddingTop: Platform.OS === "ios" ? insets.top : Spacing.md }}>
      {/* 1. Simplified Header Bar with ArrowLeft */}
      <View 
        row 
        align="center" 
        gap="md"
        paddingX="lg" 
        paddingY="md"
        style={{ height: 60, borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: Spacing.md }}
      >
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
          <ArrowLeft size={18} color={theme.text} />
        </TouchableOpacity>
        <View>
          <Text variant="body" weight="bold">Settings</Text>
        </View>
      </View>

      {/* Scrollable Content */}
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Spacing.xl + 40, gap: Spacing.md }}
      >
        {/* 3. Simplified Business Switcher Card - Tap to open switcher bottom sheet */}
        <View paddingX="lg" style={{ marginBottom: Spacing.xs }}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => setOrgSheetOpen(true)}
          >
            <Card 
              border={false}
              bg="surface"
              style={{ 
                borderRadius: Radius["2xl"], 
                padding: Spacing.md,
                shadowColor: "#000000",
                shadowOpacity: isDark ? 0.2 : 0.02,
                shadowRadius: 12,
                elevation: 2,
              }}
            >
              {/* Active Org Row */}
              <View row align="center" justify="space-between">
                <View row align="center" gap="sm" flex>
                  <Avatar
                    source={activeOrg?.logoUrl}
                    name={activeOrg?.name || "BMS POS"}
                    size="sm"
                    shape="rounded"
                    style={{ width: 38, height: 38 }}
                  />
                  <View flex>
                    <Text variant="body" weight="bold" color="text">
                      {activeOrg?.name || "BMS POS"}
                    </Text>
                    <Text variant="caption" color="textSecondary">
                      Tap to switch business context
                    </Text>
                  </View>
                </View>
                
                <View 
                  centered 
                  style={{ 
                    width: 32, 
                    height: 32, 
                    borderRadius: Radius.md, 
                    backgroundColor: theme.panel,
                    borderWidth: 1,
                    borderColor: theme.border
                  }}
                >
                  <ChevronDown size={16} color={theme.textSecondary} />
                </View>
              </View>
            </Card>
          </TouchableOpacity>
        </View>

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
            {menuItems
              .filter(item => item.key !== "order-channels" || activeOrg?.businessType === "retail")
              .map((item, index, arr) => (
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
                    borderBottomWidth: index === arr.length - 1 ? 0 : 1,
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
                      backgroundColor: theme.panel,
                    }}
                  >
                    {item.iconLeft}
                  </View>
                  <View flex>
                    <Text variant="body" weight="semibold" color="text">
                      {item.label}
                    </Text>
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
              <View flex>
                <Text variant="body" weight="semibold" style={{ color: theme.error }}>
                  {isLoggingOut ? "Signing Out..." : "Sign Out"}
                </Text>
              </View>
            </TouchableOpacity>
          </Card>
        </View>
      </ScrollView>



      {/* BUSINESS SWITCHER BOTTOM SHEET */}
      <BottomSheet
        isOpen={orgSheetOpen}
        onClose={() => setOrgSheetOpen(false)}
        snapPoints={["45%", "85%"]}
      >
        <View flex style={{ paddingBottom: Spacing.md }}>
          {/* Header block - No subtitles */}
          <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">Switch Business</Text>
            </View>
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={() => setOrgSheetOpen(false)}
              style={{ 
                backgroundColor: theme.panel, 
                width: 32, 
                height: 32, 
                borderRadius: Radius.full, 
                alignItems: "center", 
                justifyContent: "center",
                borderWidth: 1,
                borderColor: theme.border
              }}
            >
              <X size={16} color={theme.text} />
            </TouchableOpacity>
          </View>

          {/* Create New Business button at top of sheet */}
          <Button
            size="lg"
            variant="solid"
            color="primary"
            iconLeft={<Plus size={18} color="white" />}
            label="Create New Business"
            onPress={() => {
              setOrgSheetOpen(false);
              router.dismissAll();
              router.push("/auth?newOrg=true" as any);
            }}
            style={{ borderRadius: Radius.xl, height: 48, marginBottom: Spacing.md }}
          />

          {/* List of other companies including name and logo */}
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
            {memberships && memberships.length > 0 ? (
              memberships
                .filter(m => m.organisationId !== activeOrg?.organisationId)
                .map((m) => (
                  <TouchableOpacity
                    key={m.organisationId}
                    activeOpacity={0.7}
                    onPress={() => {
                      setActiveOrgId(m.organisationId);
                      setOrgSheetOpen(false);
                      showToast(`Switched active context to ${m.name}`, "success");
                    }}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      paddingHorizontal: Spacing.md,
                      paddingVertical: Spacing.sm,
                      borderRadius: Radius.xl,
                      backgroundColor: theme.panel,
                      borderWidth: 1,
                      borderColor: theme.border,
                      gap: Spacing.md,
                    }}
                  >
                    <Avatar 
                      source={m.logoUrl} 
                      name={m.name} 
                      size="sm" 
                      shape="rounded" 
                    />
                    <View flex gap="xs">
                      <Text variant="body" weight="bold" color="text">
                        {m.name}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))
            ) : (
              <View centered style={{ paddingVertical: Spacing.lg }}>
                <Text variant="caption" color="textMuted">No other businesses joined</Text>
              </View>
            )}
          </ScrollView>
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({});
