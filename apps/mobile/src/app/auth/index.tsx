import React, { useState, useEffect, useRef } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Image as RNImage, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery, useMutation } from "convex/react";
import { useRouter } from "expo-router";
import { ShieldCheck, Phone, ArrowLeft, RefreshCw, KeyRound, Sparkles, Upload, X, Camera } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";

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
import { useOrganization } from "@/context/OrganizationContext";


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
  const checkAndAcceptInvitations = useMutation(api.organisations.checkAndAcceptInvitations);
  const createOrganisation = useMutation(api.organisations.create);
  const generateUploadUrl = useMutation(api.organisations.generateUploadUrl);

  // Global organisation context
  const { memberships, isLoading: isOrgLoading } = useOrganization();

  // Navigation / Step state
  const [step, setStep] = useState<"phone" | "otp" | "name" | "organisation">("phone");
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

  // Step 4: Organisation setup states
  const [orgName, setOrgName] = useState("");
  const [orgLogoUrl, setOrgLogoUrl] = useState(""); // Stores Convex storage ID
  const [localLogoUri, setLocalLogoUri] = useState<string | null>(null); // Local URI for preview
  const [orgError, setOrgError] = useState("");

  // Manage cashier onboarding/navigation redirects automatically
  useEffect(() => {
    if (isAuthLoading || isOrgLoading || user === undefined) return;

    if (isAuthenticated && user) {
      if (!user.firstName && !user.name) {
        // Name is missing -> Show first/last name screen
        setStep("name");
      } else if (memberships.length === 0) {
        // Name is set, but user does not belong to any organisation -> Show organisation creation
        setStep("organisation");
      } else {
        // Fully onboarded -> Redirect to POS dashboard
        router.replace("/");
      }
    }
  }, [isAuthLoading, isOrgLoading, isAuthenticated, user, memberships]);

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
      
      // Auto-scan and join any pending organisation invitations
      const result = await checkAndAcceptInvitations();
      if (result && result.count > 0) {
        showToast(`Welcome! Joined ${result.count} invited organisation(s).`, "success");
      } else {
        showToast("Profile completed successfully", "success");
        setStep("organisation");
      }
    } catch (error: any) {
      console.warn("Save Name Error:", error);
      const friendly = getFriendlyErrorMessage(error);
      setNameError(friendly);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Logo selection and upload to Convex Storage
  const selectImage = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        showToast("Permission to access gallery is required", "error");
        return;
      }

      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (pickerResult.canceled) return;

      const selectedUri = pickerResult.assets[0].uri;
      setIsSubmitting(true);
      
      // 1. Generate Convex upload URL
      const uploadUrl = await generateUploadUrl();
      
      // 2. Fetch binary data and upload it to Convex
      const response = await fetch(selectedUri);
      const blob = await response.blob();
      
      const uploadResponse = await fetch(uploadUrl, {
        method: "POST",
        headers: {
          "Content-Type": blob.type || "image/jpeg",
        },
        body: blob,
      });

      if (!uploadResponse.ok) {
        throw new Error("Upload failed");
      }

      const { storageId } = await uploadResponse.json();
      setOrgLogoUrl(storageId);
      setLocalLogoUri(selectedUri); // Cache picked image locally to show immediate preview in dashed box
      showToast("Logo uploaded successfully", "success");
    } catch (e: any) {
      console.warn("Upload logo error:", e);
      showToast("Failed to upload logo", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const removeImage = () => {
    setOrgLogoUrl("");
    setLocalLogoUri(null);
  };

  // Handle Step 4: Creating a new organization
  const handleCreateOrganisation = async () => {
    setOrgError("");
    if (!orgName.trim()) {
      setOrgError("Please enter an organisation name.");
      return;
    }

    setIsSubmitting(true);
    try {
      await createOrganisation({
        name: orgName.trim(),
        logoUrl: orgLogoUrl.trim() || undefined,
      });
      showToast("Organisation created successfully", "success");
    } catch (error: any) {
      console.warn("Create Organisation Error:", error);
      const friendly = getFriendlyErrorMessage(error);
      setOrgError(friendly);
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
            ) : step === "name" ? (
              // STEP 3: ENTER FIRST & LAST NAME
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Complete Profile</Text>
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
            ) : (
              // STEP 4: CREATE ORGANISATION
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Create Organisation</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Set up your business workspace to begin transactions.
                  </Text>
                </View>

                <View gap="md">
                  <Input
                    label="Organisation Name"
                    placeholder="e.g. Acme Retail or Barber Salon"
                    value={orgName}
                    onChangeText={(val) => {
                      setOrgName(val);
                      if (orgError) setOrgError("");
                    }}
                    error={orgError || undefined}
                  />

                  {/* Dashed Logo Uploader Box */}
                  <View gap="xs">
                    <Text variant="bodySm" weight="semibold" color="textSecondary">
                      Workspace Logo
                    </Text>
                    {localLogoUri ? (
                      <View 
                        relative 
                        rounded="xl" 
                        style={{ 
                          width: "100%", 
                          height: 140, 
                          overflow: "hidden", 
                          borderWidth: 1, 
                          borderColor: theme.border 
                        }}
                      >
                        <RNImage 
                          source={{ uri: localLogoUri }} 
                          style={{ width: "100%", height: "100%" }} 
                          resizeMode="cover"
                        />
                        <Pressable 
                          onPress={removeImage}
                          style={{ 
                            position: "absolute", 
                            top: 8, 
                            right: 8, 
                            backgroundColor: "rgba(0, 0, 0, 0.6)", 
                            borderRadius: Radius.full, 
                            padding: 6 
                          }}
                        >
                          <X size={16} color={theme.white} />
                        </Pressable>
                      </View>
                    ) : (
                      <Pressable 
                        onPress={selectImage}
                        disabled={isSubmitting}
                        style={{
                          width: "100%",
                          height: 140,
                          borderRadius: Radius.xl,
                          borderWidth: 1.5,
                          borderColor: theme.primary,
                          borderStyle: "dashed",
                          backgroundColor: theme.background,
                          justifyContent: "center",
                          alignItems: "center",
                          gap: Spacing.xs,
                          padding: Spacing.md
                        }}
                      >
                        {isSubmitting ? (
                          <ActivityIndicator size="small" color={theme.primary} />
                        ) : (
                          <>
                            <View bg="primaryLight" centered rounded="full" style={{ padding: 10 }}>
                              <Camera size={24} color={theme.primary} />
                            </View>
                            <Text variant="body" weight="bold" color="primaryText">
                              Upload Workspace Logo
                            </Text>
                            <Text variant="caption" color="textSecondary" style={{ textAlign: "center", fontSize: 11 }}>
                              Tap to select gallery image
                            </Text>
                          </>
                        )}
                      </Pressable>
                    )}
                  </View>
                </View>

                <Button
                  variant="solid"
                  color="primary"
                  label="Create & Continue"
                  onPress={handleCreateOrganisation}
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
