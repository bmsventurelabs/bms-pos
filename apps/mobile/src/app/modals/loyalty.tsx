import React, { useState, useEffect } from "react";
import { formatCurrency } from "@/lib/formatters";
import { StyleSheet, ScrollView, TouchableOpacity, Platform, ActivityIndicator, Alert } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useMutation } from "convex/react";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { X, Award, Sparkles, Check, Gift, Coins, Ticket, Percent } from "lucide-react-native";

// UI System Components & Theme
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../../convex/_generated/api";

type LoyaltyType = "points" | "stamps" | "cashback";

export default function LoyaltyModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  
  // Active tenant organization context
  const { activeOrgId } = useOrganization();

  // Queries & Mutations
  const org = useQuery(api.organisations.get, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any);
  const { mutate: updateOrg } = useOfflineMutation(api.organisations.update);

  // Tab State
  const [activeTab, setActiveTab] = useState<LoyaltyType>("points");

  // Local Loyalty Rules States
  const [pointsRatio, setPointsRatio] = useState("10"); // Points earned per R1 spent
  const [stampsGoal, setStampsGoal] = useState(9); // Stamps required before free reward (e.g. 9 stamps)
  const [cashbackRate, setCashbackRate] = useState("5"); // Percentage cashback rate (e.g. 5%)
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Sync state once organisation data loads
  useEffect(() => {
    if (org) {
      if (org.loyaltyType) {
        setActiveTab(org.loyaltyType as LoyaltyType);
      }
      setPointsRatio(org.loyaltyPointsRatio !== undefined ? String(org.loyaltyPointsRatio) : "10");
      setStampsGoal(org.loyaltyStampsGoal !== undefined ? org.loyaltyStampsGoal : 9);
      setCashbackRate(org.loyaltyCashbackRate !== undefined ? String(org.loyaltyCashbackRate) : "5");
    }
  }, [org]);

  // Validations & Save handler
  const handleSaveLoyalty = async () => {
    if (!activeOrgId) {
      showToast("No active organisation context found", "error");
      return;
    }

    const nextErrors: Record<string, string> = {};

    // Validate points ratio
    let ratioNum = 0;
    if (activeTab === "points") {
      ratioNum = parseFloat(pointsRatio);
      if (isNaN(ratioNum) || ratioNum <= 0) {
        nextErrors.pointsRatio = "Exchange ratio must be greater than 0";
      }
    }

    // Validate stamps limit
    if (activeTab === "stamps") {
      if (stampsGoal < 3 || stampsGoal > 16) {
        nextErrors.stampsGoal = "Stamp targets must be between 3 and 16";
      }
    }

    // Validate cashback
    let rateNum = 0;
    if (activeTab === "cashback") {
      rateNum = parseFloat(cashbackRate);
      if (isNaN(rateNum) || rateNum < 0 || rateNum > 100) {
        nextErrors.cashbackRate = "Percentage must be between 0% and 100%";
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      showToast("Please fix the validation errors", "error");
      return;
    }

    setErrors({});
    setIsSaving(true);

    try {
      await updateOrg({
        organisationId: activeOrgId as any,
        loyaltyType: activeTab,
        loyaltyPointsRatio: activeTab === "points" ? ratioNum : undefined,
        loyaltyStampsGoal: activeTab === "stamps" ? stampsGoal : undefined,
        loyaltyCashbackRate: activeTab === "cashback" ? rateNum : undefined,
      });

      showToast(`Loyalty program configured: ${activeTab.toUpperCase()}`, "success");
      router.back();
    } catch (err: any) {
      showToast(err.message || "Failed to save loyalty settings", "error");
    } finally {
      setIsSaving(false);
    }
  };

  // Helper calculation for point value
  const calculatedPointsVal = parseFloat(pointsRatio) || 0;
  const sampleEarning = 150 * calculatedPointsVal;
  // Let's assume R1 = 10 points, and 100 points = R1.00 discount (i.e. 1 point = R0.01 value)
  const sampleCashbackVal = formatCurrency(sampleEarning * 0.01);

  // Helper estimation for cashback
  const calculatedCashbackVal = parseFloat(cashbackRate) || 0;
  const sampleCashbackReturn = formatCurrency(200 * (calculatedCashbackVal / 100));

  if (org === undefined) {
    return (
      <View flex bg="background" centered gap="md" style={{ paddingTop: insets.top }}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text variant="bodySm" color="textSecondary" weight="medium">
          Loading loyalty details...
        </Text>
      </View>
    );
  }

  return (
    <View flex bg="background" style={{ paddingTop: Spacing.md }}>
      {/* Header bar */}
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
          <Text variant="h3" weight="bold">Loyalty Setup</Text>
          <Text variant="caption" color="textSecondary">Configure operator customer rewards</Text>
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

      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Info Card */}
        <Card border style={{ padding: Spacing.md, borderColor: theme.border, backgroundColor: theme.surface }}>
          <View row align="center" gap="sm">
            <Award size={20} color={theme.primary} />
            <Text variant="bodySm" weight="bold">Active Loyalty Strategy</Text>
          </View>
          <Text variant="caption" color="textSecondary" style={{ marginTop: 4 }}>
            Choose how cashiers credit returning customers. You can select only one primary customer strategy at a time.
          </Text>
        </Card>

        {/* 1. Custom Tab Segmented Chips Selector */}
        <View row gap="sm" style={styles.tabContainer}>
          {(["points", "stamps", "cashback"] as LoyaltyType[]).map((tab) => {
            const isSelected = activeTab === tab;
            let icon = <Coins size={16} color={isSelected ? theme.white : theme.textSecondary} />;
            let label = "Points";

            if (tab === "stamps") {
              icon = <Ticket size={16} color={isSelected ? theme.white : theme.textSecondary} />;
              label = "Stamps";
            } else if (tab === "cashback") {
              icon = <Percent size={16} color={isSelected ? theme.white : theme.textSecondary} />;
              label = "Cashback";
            }

            return (
              <TouchableOpacity
                key={tab}
                activeOpacity={0.8}
                onPress={() => {
                  const originalType = org?.loyaltyType || "points";
                  if (tab !== originalType) {
                    Alert.alert(
                      "⚠️ Warning: Loyalty Change",
                      "Changing your customer loyalty strategy will wipe all existing customer loyalty balances and rewards history. Please inform your customers of this change first to avoid them getting upset and losing their business.\n\nAre you sure you want to proceed?",
                      [
                        { text: "Discard", style: "cancel" },
                        { 
                          text: "Proceed", 
                          style: "destructive", 
                          onPress: () => setActiveTab(tab) 
                        }
                      ]
                    );
                  } else {
                    setActiveTab(tab);
                  }
                }}
                style={[
                  styles.tabButton,
                  {
                    backgroundColor: isSelected ? theme.primary : theme.panel,
                    borderColor: isSelected ? theme.primary : theme.border,
                  }
                ]}
              >
                {icon}
                <Text 
                  variant="bodySm" 
                  weight="bold" 
                  style={{ color: isSelected ? theme.white : theme.textSecondary, textTransform: "capitalize" }}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 2. Sub-tab forms */}
        {activeTab === "points" && (
          <View gap="md">
            <Input
              label="Earning Exchange Ratio (Points per R1.00)"
              placeholder="e.g. 10"
              value={pointsRatio}
              onChangeText={(text) => {
                setPointsRatio(text);
                if (errors.pointsRatio) setErrors(prev => ({ ...prev, pointsRatio: "" }));
              }}
              keyboardType="numeric"
              error={errors.pointsRatio}
              iconLeft={<Coins size={16} color={theme.textMuted} />}
              helperText="Points earned by customers for every Rand spent on checkouts"
            />

            {/* Calculations Preview box */}
            <Card 
              border 
              style={[
                styles.calculationBox,
                { 
                  backgroundColor: isDark ? "#1E293B" : "#F8FAFC",
                  borderColor: theme.border
                }
              ]}
            >
              <View row align="center" gap="sm">
                <Sparkles size={16} color="#F59E0B" />
                <Text variant="bodySm" weight="bold">Reward Simulation Model</Text>
              </View>
              <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />
              <View row align="center" justify="space-between">
                <Text variant="caption" color="textSecondary">Customer spends:</Text>
                <Text variant="bodySm" weight="bold">{formatCurrency(150)}</Text>
              </View>
              <View row align="center" justify="space-between" style={{ marginTop: 2 }}>
                <Text variant="caption" color="textSecondary">Points accumulated:</Text>
                <Text variant="bodySm" weight="bold" color="primaryText">
                  {sampleEarning.toLocaleString()} Points
                </Text>
              </View>
              <View row align="center" justify="space-between" style={{ marginTop: 2 }}>
                <Text variant="caption" color="textSecondary">Cash value credit (at R0.01/pt):</Text>
                <Text variant="bodySm" weight="bold" color="successText">
                  {sampleCashbackVal}
                </Text>
              </View>
            </Card>
          </View>
        )}

        {activeTab === "stamps" && (
          <View gap="lg">
            {/* Target Stamp count selectors */}
            <View gap="xs">
              <Text variant="bodySm" weight="medium" color="textSecondary">
                Stamp Goal Limit (Stamps required to unlock free item)
              </Text>
              <View row gap="sm" style={{ flexWrap: "wrap", marginTop: 4 }}>
                {[6, 8, 9, 10, 12].map((num) => {
                  const isGoalSelected = stampsGoal === num;
                  return (
                    <TouchableOpacity
                      key={num}
                      activeOpacity={0.8}
                      onPress={() => setStampsGoal(num)}
                      style={[
                        styles.numberChip,
                        {
                          backgroundColor: isGoalSelected ? theme.primary : theme.panel,
                          borderColor: isGoalSelected ? theme.primary : theme.border,
                        }
                      ]}
                    >
                      <Text 
                        variant="bodySm" 
                        weight="bold" 
                        style={{ color: isGoalSelected ? theme.white : theme.text }}
                      >
                        {num} Stamps
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Visual Circular Stamp Card Grid Simulation */}
            <View gap="xs">
              <Text variant="bodySm" weight="medium" color="textSecondary">
                Customer Receipt Stamp Card Simulator
              </Text>
              <Card 
                border 
                style={[
                  styles.stampCardMock,
                  {
                    backgroundColor: isDark ? "#1E293B" : "#F8FAFC",
                    borderColor: theme.border
                  }
                ]}
              >
                <View row align="center" justify="space-between" style={{ marginBottom: Spacing.sm }}>
                  <Text variant="bodySm" weight="bold">Stamp Card Mockup</Text>
                  <Text variant="caption" color="textSecondary" weight="medium">
                    3 Stamps Active • {stampsGoal - 3} Left
                  </Text>
                </View>

                {/* Stamp circles grid */}
                <View row style={styles.stampGrid}>
                  {Array.from({ length: stampsGoal }).map((_, index) => {
                    const slotNum = index + 1;
                    const isStamped = slotNum <= 3; // Mock first 3 filled
                    const isLast = slotNum === stampsGoal;

                    return (
                      <View 
                        key={index} 
                        centered 
                        style={[
                          styles.stampCircle,
                          {
                            backgroundColor: isStamped 
                              ? theme.primaryLight 
                              : (isLast ? theme.warningLight : theme.surface),
                            borderColor: isStamped 
                              ? theme.primary 
                              : (isLast ? theme.warning : theme.border),
                            borderStyle: isStamped || isLast ? "solid" : "dashed",
                          }
                        ]}
                      >
                        {isStamped ? (
                          <Check size={14} color={theme.primary} strokeWidth={3} />
                        ) : isLast ? (
                          <Gift size={14} color={theme.warningText} />
                        ) : (
                          <Text variant="caption" color="textMuted" weight="bold">
                            {slotNum}
                          </Text>
                        )}
                      </View>
                    );
                  })}
                </View>

                {/* Simulated Reward detail banner */}
                <View 
                  row 
                  align="center" 
                  gap="xs" 
                  bg="panel" 
                  rounded="lg" 
                  padding="xs" 
                  style={{ marginTop: Spacing.sm }}
                >
                  <Gift size={12} color={theme.primary} />
                  <Text variant="caption" color="textSecondary" style={{ fontSize: 10 }}>
                    Unlock a free item reward on receipt print when slot {stampsGoal} is stamped!
                  </Text>
                </View>
              </Card>
            </View>
          </View>
        )}

        {activeTab === "cashback" && (
          <View gap="md">
            <Input
              label="Cashback Reward Rate (Percentage %)"
              placeholder="e.g. 5"
              value={cashbackRate}
              onChangeText={(text) => {
                setCashbackRate(text);
                if (errors.cashbackRate) setErrors(prev => ({ ...prev, cashbackRate: "" }));
              }}
              keyboardType="numeric"
              error={errors.cashbackRate}
              iconLeft={<Percent size={16} color={theme.textMuted} />}
              helperText="Percentage of total sale credited to customer's account"
            />

            {/* Calculations Preview box */}
            <Card 
              border 
              style={[
                styles.calculationBox,
                { 
                  backgroundColor: isDark ? "#1E293B" : "#F8FAFC",
                  borderColor: theme.border
                }
              ]}
            >
              <View row align="center" gap="sm">
                <Sparkles size={16} color="#EC4899" />
                <Text variant="bodySm" weight="bold">Cashback Simulation Model</Text>
              </View>
              <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />
              <View row align="center" justify="space-between">
                <Text variant="caption" color="textSecondary">Sale total receipt cost:</Text>
                <Text variant="bodySm" weight="bold">{formatCurrency(200)}</Text>
              </View>
              <View row align="center" justify="space-between" style={{ marginTop: 2 }}>
                <Text variant="caption" color="textSecondary">Rebate rate percentage:</Text>
                <Text variant="bodySm" weight="bold" color="primaryText">
                  {calculatedCashbackVal} %
                </Text>
              </View>
              <View row align="center" justify="space-between" style={{ marginTop: 2 }}>
                <Text variant="caption" color="textSecondary">Credited to customer wallet:</Text>
                <Text variant="bodySm" weight="bold" color="successText">
                  {sampleCashbackReturn}
                </Text>
              </View>
            </Card>
          </View>
        )}

        {/* Save Button */}
        <Button
          size="lg"
          variant="solid"
          color="primary"
          loading={isSaving}
          iconLeft={<Award size={18} color="white" />}
          label="Save Loyalty Settings"
          onPress={handleSaveLoyalty}
          style={{ marginTop: Spacing.md, borderRadius: Radius.xl, height: 48 }}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tabContainer: {
    width: "100%",
    padding: 4,
    borderRadius: Radius["2xl"],
  },
  tabButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.xs,
    height: 40,
    borderRadius: Radius.xl,
    borderWidth: 1,
  },
  calculationBox: {
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1,
  },
  numberChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm - 2,
    borderRadius: Radius.full,
    borderWidth: 1.5,
  },
  stampCardMock: {
    padding: Spacing.md,
    borderRadius: Radius["2xl"],
    borderWidth: 1.5,
  },
  stampGrid: {
    flexWrap: "wrap",
    gap: Spacing.sm,
    marginVertical: Spacing.xs,
    justifyContent: "flex-start",
  },
  stampCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.full,
    borderWidth: 1.5,
  },
});
