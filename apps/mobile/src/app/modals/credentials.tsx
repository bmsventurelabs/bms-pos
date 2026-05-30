import React, { useState } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform, Keyboard } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation, useQuery } from "convex/react";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { X, Lock, Check } from "lucide-react-native";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { OtpInput } from "@/components/ui/OtpInput";
import { useToast } from "@/components/ui/Toast";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { api } from "../../../../../convex/_generated/api";

export default function CredentialsModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { showToast } = useToast();

  // Queries & Mutations
  const user = useQuery(api.users.viewer);
  const { mutate: updatePin } = useOfflineMutation(api.users.updatePin);

  // Local Form State
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [step, setStep] = useState<"new" | "confirm">("new");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const handleNextStep = () => {
    if (pin.length !== 4) {
      setError("Please input a complete 4-digit PIN");
      showToast("PIN must be exactly 4 digits", "error");
      return;
    }
    setError("");
    setStep("confirm");
  };

  const handleSavePin = async (confirmedPinCode: string) => {
    if (pin !== confirmedPinCode) {
      setError("PIN codes do not match. Please try again.");
      showToast("PIN confirmation failed", "error");
      setConfirmPin("");
      setStep("new");
      return;
    }

    setError("");
    setIsSaving(true);
    Keyboard.dismiss();

    try {
      await updatePin({ pin });
      showToast("POS checkout PIN updated successfully!", "success");
      router.back();
    } catch (err: any) {
      showToast(err.message || "Failed to update security PIN", "error");
    } finally {
      setIsSaving(false);
    }
  };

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
          <Text variant="h3" weight="bold">POS Credentials</Text>
          <Text variant="caption" color="textSecondary">Secure terminal authorization PIN</Text>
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
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}
      >
        {/* Lock Info Box */}
        <Card border style={{ padding: Spacing.lg, gap: Spacing.sm, borderColor: theme.border }}>
          <View row align="center" gap="sm">
            <Lock size={20} color={theme.primary} />
            <Text variant="body" weight="bold">Checkout Security PIN</Text>
          </View>
          <Text variant="bodySm" color="textSecondary">
            Your security PIN is required to complete cash register checkouts, handle sales refunds, and access staff payouts reporting ledger.
          </Text>
        </Card>

        {/* Input step */}
        {step === "new" ? (
          <View gap="lg" style={{ marginTop: Spacing.md }}>
            <View>
              <Text variant="body" weight="bold">Create New POS PIN</Text>
              <Text variant="caption" color="textSecondary">Type in a new 4-digit code below</Text>
            </View>

            <OtpInput
              length={4}
              value={pin}
              onChangeText={(text) => {
                setPin(text);
                if (error) setError("");
              }}
              error={error}
              helperText="Only numerical digits are allowed"
            />

            <Button
              size="lg"
              variant="solid"
              color="primary"
              label="Confirm PIN Code"
              onPress={handleNextStep}
              style={{ marginTop: Spacing.md, borderRadius: Radius.xl, height: 48 }}
            />
          </View>
        ) : (
          <View gap="lg" style={{ marginTop: Spacing.md }}>
            <View>
              <Text variant="body" weight="bold">Confirm PIN Code</Text>
              <Text variant="caption" color="textSecondary">Re-enter the 4-digit code to confirm</Text>
            </View>

            <OtpInput
              length={4}
              value={confirmPin}
              onChangeText={(text) => {
                setConfirmPin(text);
                if (error) setError("");
              }}
              onComplete={handleSavePin}
              error={error}
              helperText="Re-type code to secure your session"
            />

            <View row gap="sm" style={{ marginTop: Spacing.md }}>
              <Button
                size="lg"
                variant="soft"
                color="neutral"
                label="Go Back"
                onPress={() => {
                  setConfirmPin("");
                  setStep("new");
                }}
                style={{ flex: 1, borderRadius: Radius.xl, height: 48 }}
              />
              <Button
                size="lg"
                variant="solid"
                color="success"
                loading={isSaving}
                iconLeft={<Check size={18} color={theme.white} />}
                label="Save Secure PIN"
                onPress={() => handleSavePin(confirmPin)}
                style={{ flex: 1, borderRadius: Radius.xl, height: 48 }}
              />
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
