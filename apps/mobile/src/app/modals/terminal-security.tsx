import React, { useState } from "react";
import { ScrollView, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { X, ShieldCheck, Check } from "lucide-react-native";
import { useSecurity } from "@/context/SecurityContext";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { OtpInput } from "@/components/ui/OtpInput";
import { useToast } from "@/components/ui/Toast";

type PinStep = "menu" | "setup" | "confirm" | "remove";

export default function TerminalSecurityModal() {
  const router = useRouter();
  const theme = useThemeColors();
  const { showToast } = useToast();
  const { hasPinSet, lockTimeout, setupPin, clearPin, updateLockTimeout, verifyPin } = useSecurity();

  const [pinStep, setPinStep] = useState<PinStep>("menu");
  const [tempPin, setTempPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [removeVerifyPin, setRemoveVerifyPin] = useState("");
  const [securityError, setSecurityError] = useState("");

  const handlePinSetup = () => {
    setPinStep("confirm");
  };

  const handlePinConfirm = async (code: string, original: string) => {
    if (code !== original) {
      setSecurityError("PINs do not match");
      return;
    }
    try {
      await setupPin(code);
      showToast("Security PIN established successfully!", "success");
      router.back();
    } catch (e: any) {
      setSecurityError(e.message || "Failed to set PIN");
    }
  };

  const handlePinRemove = async (code: string) => {
    const isValid = await verifyPin(code);
    if (!isValid) {
      setSecurityError("Incorrect PIN");
      return;
    }
    try {
      await clearPin();
      showToast("Terminal PIN Lock disabled.", "success");
      router.back();
    } catch (e: any) {
      setSecurityError(e.message || "Failed to disable PIN");
    }
  };

  const timeoutOptions = [
    { label: "10 Seconds", val: 10 },
    { label: "30 Seconds", val: 30 },
    { label: "2 Minutes", val: 120 },
    { label: "5 Minutes", val: 300 },
    { label: "10 Minutes", val: 600 },
  ];

  return (
    <View flex bg="background" style={{ paddingTop: Spacing.md }}>
      <View
        row
        align="center"
        justify="space-between"
        paddingX="lg"
        paddingY="md"
        style={{ height: 60, borderBottomWidth: 1, borderBottomColor: theme.border }}
      >
        <Text variant="h3" weight="bold">Terminal Security Lock</Text>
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
            borderColor: theme.border,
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
        {pinStep === "menu" && (
          <View gap="lg">
            {!hasPinSet ? (
              <Button
                size="lg"
                variant="solid"
                color="primary"
                iconLeft={<ShieldCheck size={18} color="white" />}
                label="Setup Security PIN Lock"
                onPress={() => {
                  setTempPin("");
                  setSecurityError("");
                  setPinStep("setup");
                }}
                style={{ borderRadius: Radius.xl, height: 48 }}
              />
            ) : (
              <View gap="md">
                <Text variant="bodySm" weight="bold" color="textSecondary">Auto-Lock Timeout</Text>
                <View gap="xs">
                  {timeoutOptions.map((opt) => {
                    const isActive = lockTimeout === opt.val;
                    return (
                      <TouchableOpacity
                        key={opt.val}
                        activeOpacity={0.7}
                        onPress={async () => {
                          await updateLockTimeout(opt.val);
                          showToast(`Auto-lock set to ${opt.label}`, "success");
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          paddingVertical: Spacing.md,
                          paddingHorizontal: Spacing.md,
                          borderRadius: Radius.xl,
                          backgroundColor: isActive ? theme.primaryLight : theme.panel,
                          borderWidth: 1,
                          borderColor: isActive ? theme.primary : theme.border,
                        }}
                      >
                        <Text variant="bodySm" weight="semibold" style={{ color: isActive ? theme.primaryText : theme.text }}>
                          {opt.label}
                        </Text>
                        {isActive && <Check size={16} color={theme.primary} strokeWidth={3} />}
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />

                <Button
                  size="md"
                  variant="soft"
                  color="error"
                  label="Disable Security PIN Lock"
                  onPress={() => {
                    setRemoveVerifyPin("");
                    setSecurityError("");
                    setPinStep("remove");
                  }}
                  style={{ borderRadius: Radius.xl, height: 44 }}
                />
              </View>
            )}
          </View>
        )}

        {pinStep === "setup" && (
          <View gap="lg">
            <OtpInput
              length={4}
              value={tempPin}
              onChangeText={(val) => {
                setTempPin(val);
                if (securityError) setSecurityError("");
              }}
              onComplete={(code) => {
                setTempPin(code);
                setPinStep("confirm");
              }}
              error={securityError}
              label="Set 4-Digit PIN"
            />

            <View row gap="sm">
              <Button
                size="md"
                variant="ghost"
                color="neutral"
                label="Back"
                onPress={() => {
                  setTempPin("");
                  setPinStep("menu");
                }}
                style={{ flex: 1 }}
              />
              <Button
                size="md"
                variant="solid"
                color="primary"
                label="Next"
                disabled={tempPin.length !== 4}
                onPress={handlePinSetup}
                style={{ flex: 2, borderRadius: Radius.xl }}
              />
            </View>
          </View>
        )}

        {pinStep === "confirm" && (
          <View gap="lg">
            <OtpInput
              length={4}
              value={confirmPin}
              onChangeText={(val) => {
                setConfirmPin(val);
                if (securityError) setSecurityError("");
              }}
              onComplete={(code) => {
                setConfirmPin(code);
                handlePinConfirm(code, tempPin);
              }}
              error={securityError}
              label="Confirm 4-Digit PIN"
            />

            <View row gap="sm">
              <Button
                size="md"
                variant="ghost"
                color="neutral"
                label="Back"
                onPress={() => {
                  setConfirmPin("");
                  setPinStep("setup");
                }}
                style={{ flex: 1 }}
              />
              <Button
                size="md"
                variant="solid"
                color="success"
                label="Confirm & Activate"
                disabled={confirmPin.length !== 4}
                onPress={() => handlePinConfirm(confirmPin, tempPin)}
                style={{ flex: 2, borderRadius: Radius.xl }}
              />
            </View>
          </View>
        )}

        {pinStep === "remove" && (
          <View gap="lg">
            <OtpInput
              length={4}
              value={removeVerifyPin}
              onChangeText={(val) => {
                setRemoveVerifyPin(val);
                if (securityError) setSecurityError("");
              }}
              onComplete={(code) => {
                setRemoveVerifyPin(code);
                handlePinRemove(code);
              }}
              error={securityError}
              label="Current PIN"
            />

            <View row gap="sm">
              <Button
                size="md"
                variant="ghost"
                color="neutral"
                label="Back"
                onPress={() => {
                  setRemoveVerifyPin("");
                  setPinStep("menu");
                }}
                style={{ flex: 1 }}
              />
              <Button
                size="md"
                variant="solid"
                color="error"
                label="Verify & Disable"
                disabled={removeVerifyPin.length !== 4}
                onPress={() => handlePinRemove(removeVerifyPin)}
                style={{ flex: 2, borderRadius: Radius.xl }}
              />
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
