import React, { useState } from "react";
import { StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Receipt, Calendar, UserCheck, ChevronDown, ChevronUp, Share2 } from "lucide-react-native";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { showToast } = useToast();

  const [activeSubTab, setActiveSubTab] = useState<"sales" | "earnings">("sales");
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const toggleExpandOrder = (id: string) => {
    setExpandedOrderId(expandedOrderId === id ? null : id);
  };

  const renderSalesHistory = () => (
    <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}>
      <View>
        <Text variant="h3" weight="bold">Sales Logs</Text>
        <Text variant="caption" color="textSecondary">Chronological record of recent drawer transactions</Text>
      </View>

      <View gap="md">
        {/* Order 1 */}
        <Card shadow="sm" style={{ padding: Spacing.md }}>
          <TouchableOpacity 
            activeOpacity={0.7} 
            onPress={() => toggleExpandOrder("ord-1")}
          >
            <View row justify="space-between" align="center">
              <View row align="center" gap="sm">
                <View bg="successLight" centered rounded="lg" style={{ width: 36, height: 36 }}>
                  <Receipt size={16} color={theme.success} />
                </View>
                <View>
                  <Text variant="bodySm" weight="bold">Order #1204</Text>
                  <Text variant="caption" color="textSecondary">Today, 14:32 • Cash</Text>
                </View>
              </View>
              <View row align="center" gap="xs">
                <Text variant="body" weight="bold" color="successText">R150.00</Text>
                {expandedOrderId === "ord-1" ? <ChevronUp size={16} color={theme.textMuted} /> : <ChevronDown size={16} color={theme.textMuted} />}
              </View>
            </View>
          </TouchableOpacity>

          {expandedOrderId === "ord-1" && (
            <View style={{ marginTop: Spacing.md, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: Spacing.md }} gap="sm">
              <Text variant="caption" color="textSecondary" weight="bold">ORDER BREAKDOWN</Text>
              <View row justify="space-between" align="center">
                <Text variant="bodySm">1x Spaza Bread (White)</Text>
                <Text variant="bodySm" weight="semibold">R15.00</Text>
              </View>
              <View row justify="space-between" align="center">
                <Text variant="bodySm">1x Full Vehicle Wash & Vacuum</Text>
                <Text variant="bodySm" weight="semibold">R120.00</Text>
              </View>
              <View row justify="space-between" align="center">
                <Text variant="bodySm">Addon: Foam Extra</Text>
                <Text variant="bodySm" weight="semibold">R15.00</Text>
              </View>
              
              <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />
              
              <View row justify="space-between" align="center">
                <Text variant="bodySm" weight="bold">Total Amount</Text>
                <Text variant="body" weight="bold" color="primaryText">R150.00</Text>
              </View>

              <View row gap="sm" style={{ marginTop: Spacing.xs }}>
                <Button 
                  style={{ flex: 1 }}
                  variant="soft" 
                  size="sm" 
                  iconLeft={<Share2 size={14} color={theme.primary} />}
                  label="Share Receipt" 
                  onPress={() => showToast("Build 13 will activate WhatsApp sharing", "info")}
                />
              </View>
            </View>
          )}
        </Card>

        {/* Order 2 */}
        <Card shadow="sm" style={{ padding: Spacing.md }}>
          <TouchableOpacity 
            activeOpacity={0.7} 
            onPress={() => toggleExpandOrder("ord-2")}
          >
            <View row justify="space-between" align="center">
              <View row align="center" gap="sm">
                <View bg="primaryLight" centered rounded="lg" style={{ width: 36, height: 36 }}>
                  <Receipt size={16} color={theme.primary} />
                </View>
                <View>
                  <Text variant="bodySm" weight="bold">Order #1203</Text>
                  <Text variant="caption" color="textSecondary">Today, 11:15 • Card</Text>
                </View>
              </View>
              <View row align="center" gap="xs">
                <Text variant="body" weight="bold" color="primaryText">R12.00</Text>
                {expandedOrderId === "ord-2" ? <ChevronUp size={16} color={theme.textMuted} /> : <ChevronDown size={16} color={theme.textMuted} />}
              </View>
            </View>
          </TouchableOpacity>

          {expandedOrderId === "ord-2" && (
            <View style={{ marginTop: Spacing.md, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: Spacing.md }} gap="sm">
              <Text variant="caption" color="textSecondary" weight="bold">ORDER BREAKDOWN</Text>
              <View row justify="space-between" align="center">
                <Text variant="bodySm">1x Cooler Soda Drink 330ml</Text>
                <Text variant="bodySm" weight="semibold">R12.00</Text>
              </View>
              
              <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />
              
              <View row justify="space-between" align="center">
                <Text variant="bodySm" weight="bold">Total Amount</Text>
                <Text variant="body" weight="bold" color="primaryText">R12.00</Text>
              </View>
            </View>
          )}
        </Card>
      </View>
    </ScrollView>
  );

  const renderStaffEarnings = () => (
    <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}>
      <View>
        <Text variant="h3" weight="bold">Payouts Ledger</Text>
        <Text variant="caption" color="textSecondary">Active staff commission tracking and splits</Text>
      </View>

      {/* Date filter chips */}
      <View row gap="sm" style={{ width: "100%" }}>
        <View bg="primaryLight" rounded="full" paddingX="md" paddingY="xs">
          <Text variant="caption" color="primaryText" weight="bold">TODAY</Text>
        </View>
        <View bg="panel" rounded="full" paddingX="md" paddingY="xs">
          <Text variant="caption" color="textSecondary" weight="bold">THIS WEEK</Text>
        </View>
        <View bg="panel" rounded="full" paddingX="md" paddingY="xs">
          <Text variant="caption" color="textSecondary" weight="bold">THIS MONTH</Text>
        </View>
      </View>

      {/* Gold Commission Summary Card */}
      <Card glow rounded="2xl" style={{ padding: Spacing.lg }}>
        <View gap="xs">
          <Text variant="caption" color="textSecondary" weight="bold">TOTAL STAFF PAYOUTS (TODAY)</Text>
          <Text variant="h1" weight="bold" style={{ color: "#F59E0B", marginTop: 4 }}>R40.00</Text>
          <Text variant="caption" color="textSecondary" style={{ marginTop: 2 }}>Calculated from 15% default and override rates</Text>
        </View>
      </Card>

      {/* Staff Commission list */}
      <View gap="md">
        <Text variant="body" weight="bold">Commission Roster</Text>
        <Card shadow="sm" style={{ padding: Spacing.md }}>
          <View row justify="space-between" align="center">
            <View row align="center" gap="sm">
              <View bg="panel" centered rounded="lg" style={{ width: 36, height: 36 }}>
                <UserCheck size={16} color={theme.text} />
              </View>
              <View>
                <Text variant="bodySm" weight="bold">Lerato (Stylist/Washer)</Text>
                <Text variant="caption" color="textSecondary">25% Staff Override Rate</Text>
              </View>
            </View>
            <View>
              <Text variant="bodySm" weight="bold" color="successText">+R30.00</Text>
              <Text variant="caption" color="textMuted" align="right">1 Job</Text>
            </View>
          </View>
        </Card>

        <Card shadow="sm" style={{ padding: Spacing.md }}>
          <View row justify="space-between" align="center">
            <View row align="center" gap="sm">
              <View bg="panel" centered rounded="lg" style={{ width: 36, height: 36 }}>
                <UserCheck size={16} color={theme.text} />
              </View>
              <View>
                <Text variant="bodySm" weight="bold">Sipho (Cashier/Washer)</Text>
                <Text variant="caption" color="textSecondary">15% Global Rate</Text>
              </View>
            </View>
            <View>
              <Text variant="bodySm" weight="bold" color="successText">+R10.00</Text>
              <Text variant="caption" color="textMuted" align="right">1 Job</Text>
            </View>
          </View>
        </Card>
      </View>
    </ScrollView>
  );

  return (
    <View flex bg="background" style={{ paddingTop: insets.top }}>
      {/* Tab select bar */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        border="bottom"
        style={{ height: 60, borderBottomColor: theme.border }}
      >
        <View row gap="lg" style={{ height: "100%" }}>
          <TouchableOpacity 
            activeOpacity={0.8}
            style={{ 
              justifyContent: "center", 
              height: "100%",
              borderBottomWidth: activeSubTab === "sales" ? 2 : 0,
              borderBottomColor: theme.primary
            }}
            onPress={() => setActiveSubTab("sales")}
          >
            <Text variant="body" weight="bold" color={activeSubTab === "sales" ? "primaryText" : "textSecondary"}>
              Sales Logs
            </Text>
          </TouchableOpacity>
          <TouchableOpacity 
            activeOpacity={0.8}
            style={{ 
              justifyContent: "center", 
              height: "100%",
              borderBottomWidth: activeSubTab === "earnings" ? 2 : 0,
              borderBottomColor: theme.primary
            }}
            onPress={() => setActiveSubTab("earnings")}
          >
            <Text variant="body" weight="bold" color={activeSubTab === "earnings" ? "primaryText" : "textSecondary"}>
              Staff Earnings
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {activeSubTab === "sales" ? renderSalesHistory() : renderStaffEarnings()}
    </View>
  );
}
