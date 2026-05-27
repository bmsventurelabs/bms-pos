import React, { useState, useEffect, useRef } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery, useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { ShieldCheck, Phone, ArrowLeft, RefreshCw, KeyRound, Sparkles } from "lucide-react-native";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { OtpInput } from "@/components/ui/OtpInput";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";
import { useToast } from "@/components/ui/Toast";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { getFriendlyErrorMessage } from "@/lib/errors";
import { api } from "../../../../../convex/_generated/api";

export default function AuthScreen() {
  const { signIn } = useAuthActions();
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { showToast } = useToast();

  // Queries & Mutations for profile verification
  const user = useQuery(api.users.viewer);
  const updateName = useMutation(api.users.updateName);

  // Navigation / Step state
  const [step, setStep] = useState<"phone" | "otp" | "name">("phone");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [globalError, setGlobalError] = useState("");

  // Step 1: Phone input states
  const [phoneFormatted, setPhoneFormatted] = useState("");
  const [phoneRaw, setPhoneRaw] = useState("");
  const [countryCode, setCountryCode] = useState("+27");
  const [phoneError, setPhoneError] = useState("");

  // Step 2: OTP input states
  const [otpValue, setOtpValue] = useState("");
  const [otpError, setOtpError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const timerRef = useRef<any>(null);

  // Step 3: Name collection states
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [nameError, setNameError] = useState("");

  // Manage cashier onboarding/navigation redirects automatically
  useEffect(() => {
    if (isAuthLoading || user === undefined) return;

    if (isAuthenticated && user) {
      if (user.firstName || user.name) {
        // Already signed up with name set -> Redirect to POS dashboard
        router.replace("/");
      } else {
        // Name is missing -> Show first/last name screen
        setStep("name");
      }
    }
  }, [isAuthLoading, isAuthenticated, user]);

  // Clear timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  // Cooldown countdown timer effect
  useEffect(() => {
    if (cooldown > 0) {
      timerRef.current = setInterval(() => {
        setCooldown((prev) => {
          if (prev <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [cooldown]);

  // Construct E.164 formatted number e.g. "+27712345678"
  const getE164Number = () => {
    if (!phoneRaw) return "";
    if (phoneRaw.startsWith("+")) {
      return phoneRaw;
    }
    // Remove leading zero(s)
    const cleaned = phoneRaw.replace(/^0+/, "");
    return `${countryCode}${cleaned}`;
  };

  // Handle Step 3: Saving first and last name to profile
  const handleSaveName = async () => {
    setNameError("");
    if (!firstName.trim()) {
      setNameError("Please enter your first name.");
      return;
    }
    if (!lastName.trim()) {
      setNameError("Please enter your last name.");
      return;
    }

    setIsSubmitting(true);
    try {
      await updateName({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
      });
      showToast("Profile completed successfully", "success");
    } catch (error: any) {
      console.warn("Save Name Error:", error);
      const friendly = getFriendlyErrorMessage(error);
      setNameError(friendly);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Step 1: Requesting OTP SMS
  const handleRequestOtp = async () => {
    setPhoneError("");
    setGlobalError("");
    
    // Quick validation
    if (!phoneRaw || phoneRaw.length < 9) {
      setPhoneError("Please enter a valid mobile number.");
      return;
    }

    const formattedE164 = getE164Number();
    setIsSubmitting(true);

    try {
      console.log(`Requesting OTP for phone number: ${formattedE164}`);
      await signIn("phone", { phone: formattedE164 });
      
      showToast("Verification code sent successfully", "success");
      setStep("otp");
      setCooldown(60); // Set resend cooldown to 60 seconds
    } catch (error: any) {
      console.warn("Authentication Request Error:", error);
      const friendly = getFriendlyErrorMessage(error);
      setPhoneError(friendly);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Step 2: Verifying OTP and Signing In
  const handleVerifyOtp = async (codeToVerify?: string) => {
    const finalCode = codeToVerify || otpValue;
    setOtpError("");
    setGlobalError("");

    if (!finalCode || finalCode.length < 6) {
      setOtpError("Please enter the complete 6-digit code.");
      return;
    }

    const formattedE164 = getE164Number();
    setIsSubmitting(true);

    try {
      console.log(`Verifying OTP: ${finalCode} for phone: ${formattedE164}`);
      await signIn("phone", { phone: formattedE164, code: finalCode });
      
      showToast("Access verified successfully", "success");
      // Centralized useEffect hook automatically handles redirects or name onboarding step!
    } catch (error: any) {
      console.warn("Verification Error:", error);
      const friendly = getFriendlyErrorMessage(error);
      setOtpError(friendly);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Go back to phone entry step
  const handleGoBack = () => {
    setStep("phone");
    setOtpValue("");
    setOtpError("");
    setGlobalError("");
  };

  // Render a clean loading spinner while session or profile is loading,
  // completely preventing the phone input from flashing on startup/auth redirects!
  if (isAuthLoading || (isAuthenticated && user === undefined)) {
    return (
      <View flex bg="background" centered gap="md" style={{ paddingTop: insets.top }}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text variant="bodySm" color="textSecondary" weight="medium">
          Loading secure session...
        </Text>
      </View>
    );
  }

  return (
    <View flex bg="background" style={{ paddingTop: insets.top }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView 
          contentContainerStyle={{ 
            padding: Spacing.xl, 
            flexGrow: 1, 
            justifyContent: "center",
            gap: Spacing.lg 
          }}
          keyboardShouldPersistTaps="handled"
        >
          {/* Brand Header */}
          <View align="center" gap="sm" style={{ marginBottom: Spacing.md }}>
            <View 
              bg="primaryLight" 
              centered 
              rounded="2xl" 
              style={{ width: 64, height: 64 }}
            >
              <ShieldCheck size={36} color={theme.primary} />
            </View>
            <Text variant="h1" weight="bold" style={{ letterSpacing: -0.5 as any }}>
              BMS-POS
            </Text>
          </View>

          {/* Form Card */}
          <Card shadow="lg" rounded="2xl" glow style={{ width: "100%" }}>
            {globalError ? (
              <View style={{ marginBottom: Spacing.md }}>
                <Alert
                  type="error"
                  title="Authentication Error"
                  description={globalError}
                />
              </View>
            ) : null}

            {step === "phone" ? (
              // STEP 1: ENTER PHONE NUMBER
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Welcome back</Text>
                </View>

                <PhoneInput
                  label="Mobile Number"
                  value={phoneFormatted}
                  onChangeText={(formatted, raw, country) => {
                    setPhoneFormatted(formatted);
                    setPhoneRaw(raw);
                    setCountryCode(country.code);
                    if (phoneError) setPhoneError("");
                    if (globalError) setGlobalError("");
                  }}
                  error={phoneError}
                />

                <Button
                  variant="solid"
                  color="primary"
                  label="Send Verification Code"
                  onPress={handleRequestOtp}
                  loading={isSubmitting}
                  style={{ height: 50, borderRadius: Radius.xl }}
                />
              </View>
            ) : step === "otp" ? (
              // STEP 2: ENTER OTP CODE
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Enter Code</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Sent to number ending in {phoneFormatted.slice(-4)}
                  </Text>
                </View>

                <OtpInput
                  label="Verification Code"
                  value={otpValue}
                  onChangeText={(code) => {
                    setOtpValue(code);
                    if (otpError) setOtpError("");
                    if (globalError) setGlobalError("");
                  }}
                  onComplete={(code) => {
                    handleVerifyOtp(code);
                  }}
                  error={otpError}
                />

                <Button
                  variant="solid"
                  color="primary"
                  label="Verify & Sign In"
                  onPress={() => handleVerifyOtp()}
                  loading={isSubmitting}
                  iconLeft={<KeyRound size={18} color={theme.white} />}
                  style={{ height: 50, borderRadius: Radius.xl }}
                />

                <View row align="center" justify="space-between" style={{ marginTop: Spacing.xs }}>
                  <Button
                    variant="ghost"
                    color="neutral"
                    label="Back"
                    iconLeft={<ArrowLeft size={15} color={theme.textSecondary} />}
                    onPress={handleGoBack}
                    style={{ paddingHorizontal: Spacing.sm }}
                  />

                  <Button
                    variant="soft"
                    color={cooldown > 0 ? "neutral" : "primary"}
                    label={cooldown > 0 ? `Resend Code in ${cooldown}s` : "Resend Code"}
                    disabled={cooldown > 0 || isSubmitting}
                    iconLeft={<RefreshCw size={14} color={cooldown > 0 ? theme.textMuted : theme.primary} />}
                    onPress={handleRequestOtp}
                    style={{ paddingHorizontal: Spacing.md, height: 36 }}
                  />
                </View>
              </View>
            ) : (
              // STEP 3: ENTER FIRST & LAST NAME
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Complete Profile 📝</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Provide your name to register your cashier account.
                  </Text>
                </View>

                <View gap="md">
                  <Input
                    label="First Name"
                    placeholder="John"
                    value={firstName}
                    onChangeText={(val) => {
                      setFirstName(val);
                      if (nameError) setNameError("");
                    }}
                    error={nameError && !firstName ? nameError : undefined}
                  />

                  <Input
                    label="Last Name"
                    placeholder="Doe"
                    value={lastName}
                    onChangeText={(val) => {
                      setLastName(val);
                      if (nameError) setNameError("");
                    }}
                    error={nameError && !lastName ? nameError : undefined}
                  />
                </View>

                <Button
                  variant="solid"
                  color="primary"
                  label="Finish Setup"
                  onPress={handleSaveName}
                  loading={isSubmitting}
                  style={{ height: 50, borderRadius: Radius.xl }}
                />
              </View>
            )}
          </Card>

        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
