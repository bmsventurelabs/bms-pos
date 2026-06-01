import React, { useState } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Keyboard } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { X, Smartphone, ArrowRight, Check } from "lucide-react-native";
import { getFriendlyErrorMessage } from "@/lib/errors";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { OtpInput } from "@/components/ui/OtpInput";
import { useToast } from "@/components/ui/Toast";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { api } from "../../../../../convex/_generated/api";

export default function PhoneChangerModal() {
  const router = useRouter();
  const theme = useThemeColors();
  const { showToast } = useToast();

  // Queries & Mutations
  const user = useQuery(api.users.viewer);
  const { mutate: requestPhoneChange } = useOfflineMutation(api.users.requestPhoneChange);
  const { mutate: verifyCurrentPhoneCode } = useOfflineMutation(api.users.verifyCurrentPhoneCode);
  const { mutate: verifyPhoneChange } = useOfflineMutation(api.users.verifyPhoneChange);

  // Local Form State
  const [phoneFormatted, setPhoneFormatted] = useState("");
  const [phoneRaw, setPhoneRaw] = useState("");
  const [countryCode, setCountryCode] = useState("+27");

  const [currentCode, setCurrentCode] = useState("");
  const [newCode, setNewCode] = useState("");
  const [step, setStep] = useState<"new" | "verify_current" | "verify_new">("new");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const getE164Number = () => {
    if (!phoneRaw) return "";
    if (phoneRaw.startsWith("+")) return phoneRaw;
    const cleaned = phoneRaw.replace(/^0+/, "");
    return `${countryCode}${cleaned}`;
  };

  const handleRequestCodes = async () => {
    if (!phoneRaw || phoneRaw.length < 9) {
      setError("Please enter a valid mobile number.");
      return;
    }

    setError("");
    setIsSubmitting(true);
    Keyboard.dismiss();

    try {
      const formattedNumber = getE164Number();
      await requestPhoneChange({ newPhone: formattedNumber });
      showToast("Verification codes sent successfully!", "success");
      setStep("verify_current");
    } catch (err: any) {
      const friendly = getFriendlyErrorMessage(err);
      setError(friendly);
      showToast(friendly, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyCurrent = async () => {
    if (currentCode.length !== 6) {
      setError("Please enter the complete 6-digit code.");
      return;
    }

    setError("");
    setIsSubmitting(true);
    Keyboard.dismiss();

    try {
      await verifyCurrentPhoneCode({ currentCode });
      setStep("verify_new");
    } catch (err: any) {
      const friendly = getFriendlyErrorMessage(err);
      setError(friendly);
      showToast(friendly, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyNew = async () => {
    if (newCode.length !== 6) {
      setError("Please enter the complete 6-digit code.");
      return;
    }

    setError("");
    setIsSubmitting(true);
    Keyboard.dismiss();

    try {
      await verifyPhoneChange({
        currentCode,
        newCode,
      });
      showToast("Phone number updated successfully!", "success");
      router.back();
    } catch (err: any) {
      const friendly = getFriendlyErrorMessage(err);
      setError(friendly);
      showToast(friendly, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Helper to mask existing number (e.g. +27712345678 -> +27******678)
  const maskPhoneNumber = (num?: string) => {
    if (!num) return "your current number";
    if (num.length < 7) return num;
    return `${num.slice(0, 3)}******${num.slice(-3)}`;
  };

  return (
    <View flex bg="background" style={{ paddingTop: Spacing.md }}>
      {/* Header bar - No subtitles */}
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
          <Text variant="h3" weight="bold">Change Phone Number</Text>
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
        {/* Info Banner */}
        <Card border style={{ padding: Spacing.md, gap: Spacing.sm, borderColor: theme.border }}>
          <View row align="center" gap="sm">
            <Smartphone size={18} color={theme.primary} />
            <Text variant="body" weight="bold">Verification Required</Text>
          </View>
          <Text variant="bodySm" color="textSecondary">
            To change your phone number, verification codes will be sent to both your current number and your new number.
          </Text>
        </Card>

        {/* Multi-Step Forms */}
        {step === "new" && (
          <View gap="md" style={{ marginTop: Spacing.xs }}>
            <PhoneInput
              label="New Phone Number"
              value={phoneFormatted}
              onChangeText={(formatted, raw, country) => {
                setPhoneFormatted(formatted);
                setPhoneRaw(raw);
                setCountryCode(country.code);
                if (error) setError("");
              }}
              error={error}
              autoFocus
            />

            <Button
              size="lg"
              variant="solid"
              color="primary"
              loading={isSubmitting}
              iconRight={<ArrowRight size={18} color="white" />}
              label="Send Verification Codes"
              onPress={handleRequestCodes}
              style={{ marginTop: Spacing.xs, borderRadius: Radius.xl, height: 48 }}
            />
          </View>
        )}

        {step === "verify_current" && (
          <View gap="md" style={{ marginTop: Spacing.xs }}>
            <View style={{ alignItems: "center", marginBottom: Spacing.sm }}>
              <Text variant="body" weight="bold">Verify Current Phone</Text>
              <Text variant="caption" color="textSecondary" style={{ marginTop: 4, textAlign: "center" }}>
                Enter the 6-digit code sent to {maskPhoneNumber(user?.phone)}
              </Text>
            </View>

            <View centered style={{ width: "100%", paddingHorizontal: Spacing.md }}>
              <OtpInput
                length={6}
                value={currentCode}
                onChangeText={(text) => {
                  setCurrentCode(text);
                  if (error) setError("");
                }}
                error={error}
              />
            </View>

            <View row gap="sm" style={{ marginTop: Spacing.md }}>
              <Button
                size="lg"
                variant="soft"
                color="neutral"
                label="Back"
                onPress={() => setStep("new")}
                style={{ flex: 1, borderRadius: Radius.xl, height: 48 }}
              />
              <Button
                size="lg"
                variant="solid"
                color="primary"
                loading={isSubmitting}
                disabled={currentCode.length !== 6}
                label="Next"
                onPress={handleVerifyCurrent}
                style={{ flex: 2, borderRadius: Radius.xl, height: 48 }}
              />
            </View>
          </View>
        )}

        {step === "verify_new" && (
          <View gap="md" style={{ marginTop: Spacing.xs }}>
            <View style={{ alignItems: "center", marginBottom: Spacing.sm }}>
              <Text variant="body" weight="bold">Verify New Phone</Text>
              <Text variant="caption" color="textSecondary" style={{ marginTop: 4, textAlign: "center" }}>
                Enter the 6-digit code sent to {phoneFormatted}
              </Text>
            </View>

            <View centered style={{ width: "100%", paddingHorizontal: Spacing.md }}>
              <OtpInput
                length={6}
                value={newCode}
                onChangeText={(text) => {
                  setNewCode(text);
                  if (error) setError("");
                }}
                error={error}
              />
            </View>

            <View row gap="sm" style={{ marginTop: Spacing.md }}>
              <Button
                size="lg"
                variant="soft"
                color="neutral"
                label="Back"
                onPress={() => setStep("verify_current")}
                style={{ flex: 1, borderRadius: Radius.xl, height: 48 }}
              />
              <Button
                size="lg"
                variant="solid"
                color="success"
                loading={isSubmitting}
                disabled={newCode.length !== 6}
                iconLeft={<Check size={18} color="white" />}
                label="Verify & Change"
                onPress={handleVerifyNew}
                style={{ flex: 2, borderRadius: Radius.xl, height: 48 }}
              />
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({});
