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

function IndexContent() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { signOut } = useAuthActions();
  const theme = useThemeColors();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const [isSigningOut, setIsSigningOut] = useState(false);

  // Queries
  const user = useQuery(api.users.viewer);

  // 1. Loading State
  if (isLoading) {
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

  // 3. Authenticated POS Dashboard Layout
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

  return (
    <View flex bg="background" centered padding="xl" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {/* Simplified and Premium Centered Profile Card */}
      <Card shadow="lg" rounded="2xl" glow style={{ width: "100%", maxWidth: 400, padding: Spacing.xl }}>
        <View centered gap="lg">
          
          {/* Avatar with dynamic initials */}
          <View relative>
            <Avatar 
              name={fullName} 
              size="xl" 
              style={{ width: 88, height: 88, borderRadius: Radius.full }}
            />
            <View 
              absolute 
              bg="success" 
              style={{ 
                width: 18, 
                height: 18, 
                borderRadius: Radius.full, 
                borderWidth: 3, 
                borderColor: theme.surface,
                bottom: 2, 
                right: 2 
              }} 
            />
          </View>

          {/* Profile Info */}
          <View centered gap="xs" style={{ width: "100%" }}>
            <Text variant="h2" weight="bold" style={{ textAlign: "center", color: theme.text }}>
              {fullName}
            </Text>
            
            <Text variant="body" color="textSecondary" weight="medium" style={{ textAlign: "center" }}>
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
            <ShieldCheck size={14} color={theme.success} />
            <Text variant="caption" weight="bold" color="successText">
              Authorized Cashier Session
            </Text>
          </View>

          {/* Divider */}
          <View style={{ height: 1, width: "100%", backgroundColor: theme.border, marginVertical: Spacing.xs }} />

          {/* Centered Large Sign Out Button */}
          <Button
            size="lg"
            variant="solid"
            color="error"
            onPress={handleSignOut}
            loading={isSigningOut}
            iconLeft={<LogOut size={18} color={theme.white} />}
            label="Sign Out"
            style={{ width: "100%", height: 50, borderRadius: Radius.xl }}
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
