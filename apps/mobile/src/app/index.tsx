import React, { useState } from "react";
import { ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useConvexAuth, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { Redirect } from "expo-router";
import { LogOut, ShieldCheck, User } from "lucide-react-native";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { api } from "../../../../convex/_generated/api";

class ErrorBoundary extends React.Component<{ theme: any; children: React.ReactNode }, { hasError: boolean; error: any }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View flex bg="background" centered padding="xl" gap="md" style={{ height: "100%", justifyContent: "center" }}>
          <User size={48} color={this.props.theme.error} />
          <Text variant="h3" weight="bold">Connection Interrupted</Text>
          <Text variant="bodySm" color="textSecondary" style={{ textAlign: "center", maxWidth: 280 }}>
            The local point of sale compiler is completing a secure synchronization.
          </Text>
          <Button
            variant="soft"
            color="primary"
            label="Retry Handshake"
            onPress={() => this.setState({ hasError: false, error: null })}
            style={{ marginTop: Spacing.md }}
          />
        </View>
      );
    }

    return this.props.children;
  }
}

import { useOrganization } from "@/context/OrganizationContext";

function IndexContent() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { signOut } = useAuthActions();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const [isSigningOut, setIsSigningOut] = useState(false);

  // Queries & Context
  const user = useQuery(api.users.viewer);
  const { memberships, activeOrg, setActiveOrgId, isLoading: isOrgLoading } = useOrganization();

  // 1. Loading State
  if (isLoading || isOrgLoading) {
    return (
      <View flex bg="background" centered gap="md">
        <Spinner size="lg" color="primary" />
        <Text variant="bodySm" color="textSecondary" weight="medium">
          Verifying secure session tokens...
        </Text>
      </View>
    );
  }

  // 2. Unauthenticated State - Redirect to Auth Flow
  if (!isAuthenticated) {
    return <Redirect href="/auth" />;
  }

  // 3. Failsafe: No Active Organisation - Redirect to onboarding setup
  if (memberships.length === 0) {
    return <Redirect href="/auth" />;
  }

  // 4. Authenticated POS Dashboard Layout
  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut();
      showToast("Signed out successfully", "success");
    } catch (err) {
      showToast("Failed to sign out", "error");
    } finally {
      setIsSigningOut(false);
    }
  };

  // Construct full name from stored first and last names
  const firstName = user?.firstName || "";
  const lastName = user?.lastName || "";
  const fullName = firstName && lastName ? `${firstName} ${lastName}` : (user?.name || "POS Cashier");
  const phoneNumber = user?.phone || "No phone number registered";

  // Determine badge styling based on organisation membership role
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

  const roleStyle = getRoleBadgeStyle(activeOrg?.role || "member");

  return (
    <View flex bg="background" centered padding="xl" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {/* Simplified and Premium Centered Profile Card */}
      <Card shadow="lg" rounded="2xl" glow style={{ width: "100%", maxWidth: 400, padding: Spacing.xl }}>
        <View centered gap="lg">
          
          {/* Active Organisation Detail Header */}
          <View centered gap="xs" style={{ width: "100%", paddingBottom: Spacing.xs }}>
            <View 
              bg="primaryLight" 
              centered 
              rounded="xl" 
              style={{ width: 56, height: 56, marginBottom: Spacing.xs }}
            >
              {activeOrg?.logoUrl ? (
                <Avatar source={activeOrg.logoUrl} name={activeOrg.name} size="md" />
              ) : (
                <Text variant="h2" weight="bold" color="primaryText">
                  {activeOrg?.name.slice(0, 2).toUpperCase()}
                </Text>
              )}
            </View>
            <Text variant="h3" weight="bold" style={{ textAlign: "center", color: theme.text }}>
              {activeOrg?.name}
            </Text>
            
            <View 
              row 
              align="center" 
              paddingX="sm" 
              paddingY="xs" 
              rounded="full" 
              bg={roleStyle.bg as any}
            >
              <Text variant="caption" weight="bold" color={roleStyle.text as any} style={{ textTransform: "uppercase", fontSize: 10 }}>
                {roleStyle.label}
              </Text>
            </View>
          </View>

          {/* Divider */}
          <View style={{ height: 1, width: "100%", backgroundColor: theme.border }} />

          {/* Cashier/User Details */}
          <View centered gap="md" style={{ width: "100%" }}>
            {/* Avatar with dynamic initials */}
            <View relative>
              <Avatar 
                name={fullName} 
                size="lg" 
                style={{ width: 72, height: 72, borderRadius: Radius.full }}
              />
              <View 
                absolute 
                bg="success" 
                style={{ 
                  width: 16, 
                  height: 16, 
                  borderRadius: Radius.full, 
                  borderWidth: 2.5, 
                  borderColor: theme.surface,
                  bottom: 1, 
                  right: 1 
                }} 
              />
            </View>

            {/* Profile Info */}
            <View centered gap="xs" style={{ width: "100%" }}>
              <Text variant="body" weight="bold" style={{ textAlign: "center", color: theme.text }}>
                {fullName}
              </Text>
              
              <Text variant="bodySm" color="textSecondary" weight="medium" style={{ textAlign: "center" }}>
                {phoneNumber}
              </Text>
            </View>

            {/* Authorization Badge */}
            <View 
              row 
              align="center" 
              gap="xs"
              paddingX="md" 
              paddingY="xs" 
              rounded="full" 
              bg="successLight"
            >
              <ShieldCheck size={13} color={theme.success} />
              <Text variant="caption" weight="bold" color="successText" style={{ fontSize: 10 }}>
                Authorized Cashier Session
              </Text>
            </View>
          </View>

          {/* Divider */}
          <View style={{ height: 1, width: "100%", backgroundColor: theme.border }} />

          {/* Switch Active Organisation Workspace picker */}
          {memberships.length > 1 && (
            <View gap="xs" style={{ width: "100%" }}>
              <Text 
                variant="caption" 
                color="textSecondary" 
                weight="bold" 
                style={{ textTransform: "uppercase", letterSpacing: 0.5, marginBottom: Spacing.xs }}
              >
                Switch Workspace
              </Text>
              <View gap="xs" style={{ width: "100%" }}>
                {memberships.map((member) => {
                  const isActive = member.organisationId === activeOrg?.organisationId;
                  return (
                    <Button
                      key={member.organisationId}
                      variant={isActive ? "soft" : "ghost"}
                      color={isActive ? "primary" : "neutral"}
                      size="sm"
                      label={member.name}
                      iconRight={isActive ? <ShieldCheck size={14} color={theme.primary} /> : undefined}
                      onPress={async () => {
                        if (!isActive) {
                          await setActiveOrgId(member.organisationId);
                          showToast(`Switched to ${member.name}`, "success");
                        }
                      }}
                      style={{ justifyContent: "space-between", height: 38, borderRadius: Radius.lg, width: "100%" }}
                    />
                  );
                })}
              </View>
            </View>
          )}

          {/* Centered Large Sign Out Button */}
          <Button
            size="lg"
            variant="solid"
            color="error"
            onPress={handleSignOut}
            loading={isSigningOut}
            iconLeft={<LogOut size={18} color={theme.white} />}
            label="Sign Out"
            style={{ width: "100%", height: 48, borderRadius: Radius.xl }}
          />

        </View>
      </Card>
    </View>
  );
}

export default function Index() {
  const theme = useThemeColors();
  return (
    <ErrorBoundary theme={theme}>
      <IndexContent />
    </ErrorBoundary>
  );
}
