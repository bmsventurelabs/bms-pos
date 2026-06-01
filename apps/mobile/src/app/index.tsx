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

  // 4. Authenticated POS: Redirect to Tabs!
  return <Redirect href="/(tabs)/operations" />;
}

export default function Index() {
  const theme = useThemeColors();
  return (
    <ErrorBoundary theme={theme}>
      <IndexContent />
    </ErrorBoundary>
  );
}
