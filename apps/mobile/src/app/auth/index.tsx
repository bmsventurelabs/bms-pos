import React, { useState, useEffect, useRef } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, ActivityIndicator, Image as RNImage, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery, useMutation } from "convex/react";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useRouter, useLocalSearchParams } from "expo-router";
import {
  ShieldCheck,
  Phone,
  ArrowLeft,
  RefreshCw,
  KeyRound,
  Sparkles,
  Upload,
  X,
  Camera,
  Car,
  Scissors,
  ShoppingBag,
  Utensils,
  Coins,
  Ticket,
  Percent,
  Plus,
  Trash2,
} from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { OtpInput } from "@/components/ui/OtpInput";
import { Input } from "@/components/ui/Input";
import { CheckboxCard } from "@/components/ui/CheckboxCard";
import { Textarea } from "@/components/ui/Textarea";
import { Alert } from "@/components/ui/Alert";
import { useToast } from "@/components/ui/Toast";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { getFriendlyErrorMessage } from "@/lib/errors";
import { api } from "../../../../../convex/_generated/api";
import { useOrganization } from "@/context/OrganizationContext";
import { useSecurity } from "@/context/SecurityContext";


export default function AuthScreen() {
  const { signIn } = useAuthActions();
  const { isLoading: isAuthLoading, isAuthenticated } = useConvexAuth();
  const router = useRouter();
  const { newOrg } = useLocalSearchParams<{ newOrg?: string }>();
  const isCreatingNewOrgFlow = newOrg === "true";
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { showToast } = useToast();

  // Queries & Mutations for profile verification
  const user = useQuery(api.users.viewer);
  const { mutate: updateName } = useOfflineMutation(api.users.updateName);
  const { mutate: checkAndAcceptInvitations } = useOfflineMutation(api.organisations.checkAndAcceptInvitations);
  const { mutate: createOrganisation } = useOfflineMutation(api.organisations.create);
  const { mutate: generateUploadUrl } = useOfflineMutation(api.organisations.generateUploadUrl);

  // Global organisation context
  const { memberships, isLoading: isOrgLoading, setActiveOrgId } = useOrganization();

  // Security lock screen PIN settings context
  const { hasPinSet, setupPin } = useSecurity();

  // Navigation / Step state
  const [step, setStep] = useState<
    "phone" | "otp" | "pinSetup" | "pinConfirm" | "name" | "orgName" | "orgLogo" | "businessType" | "currency" | "loyaltyType" | "loyaltyRewards" | "firstProduct"
  >("phone");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [globalError, setGlobalError] = useState("");

  // PIN lock screen onboarding states
  const [tempPin, setTempPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [pinError, setPinError] = useState("");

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

  // Step 4: Organisation Name setup states
  const [orgName, setOrgName] = useState("");
  const [orgError, setOrgError] = useState("");

  // Step 5: Organisation Logo setup states
  const [orgLogoUrl, setOrgLogoUrl] = useState(""); // Stores Convex storage ID
  const [localLogoUri, setLocalLogoUri] = useState<string | null>(null); // Local URI for preview

  // Step 6: Business Type states
  const [businessType, setBusinessType] = useState<"car wash" | "salon" | "retail" | "restaurant" | "">("");

  // Step 7: Currency states
  const [currency, setCurrency] = useState<string>("ZAR"); // Default to ZAR

  // Step 8: Loyalty Type states
  const [loyaltyType, setLoyaltyType] = useState<"points" | "stamps" | "cashback" | "">("");

  // Step 9: Loyalty Rewards states
  interface Reward {
    name: string;
    requirement: number;
    rewardValue?: number;
  }
  const [loyaltyRewards, setLoyaltyRewards] = useState<Reward[]>([]);
  const [newRewardName, setNewRewardName] = useState("");
  const [newRewardReq, setNewRewardReq] = useState("");
  const [rewardError, setRewardError] = useState("");

  // Step 10: First Product states
  const [productType, setProductType] = useState<"product" | "service">("product");
  const [productName, setProductName] = useState("");
  const [productDesc, setProductDesc] = useState("");
  const [productPrice, setProductPrice] = useState("");
  const [productCost, setProductCost] = useState("");
  const [productQty, setProductQty] = useState("");
  const [productLogoUrl, setProductLogoUrl] = useState(""); // Convex storage ID
  const [localProductUri, setLocalProductUri] = useState<string | null>(null); // For local preview
  const [productError, setProductError] = useState("");

  // Manage cashier onboarding/navigation redirects automatically
  useEffect(() => {
    if (isAuthLoading || isOrgLoading || user === undefined) return;

    if (isAuthenticated && user) {
      // Don't interrupt PIN setup screens if they are currently active
      if (step === "pinSetup" || step === "pinConfirm") {
        return;
      }

      // If PIN is not set yet, route them to pinSetup first
      if (!hasPinSet) {
        setStep("pinSetup");
        return;
      }

      if (!user.firstName && !user.name) {
        // Name is missing -> Show first/last name screen
        setStep("name");
      } else if (memberships.length === 0 || isCreatingNewOrgFlow) {
        // If they are currently configuring organisation, preserve their active onboarding step!
        // Also if they explicitly requested to create a new organization, let them proceed.
        const onboardingSteps = ["orgName", "orgLogo", "businessType", "loyaltyType", "loyaltyRewards", "firstProduct"];
        if (!onboardingSteps.includes(step)) {
          setStep("orgName");
        }
      } else {
        // Fully onboarded -> Redirect to POS dashboard
        router.replace("/");
      }
    }
  }, [isAuthLoading, isOrgLoading, isAuthenticated, user, memberships, step, isCreatingNewOrgFlow, hasPinSet]);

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
        setStep("orgName");
      }
    } catch (error: any) {
      console.warn("Save Name Error:", error);
      const friendly = getFriendlyErrorMessage(error);
      setNameError(friendly);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Step 4: Continue from Org Name to Org Logo page
  const handleContinueToLogo = () => {
    setOrgError("");
    if (!orgName.trim()) {
      setOrgError("Please enter an organisation name.");
      return;
    }
    setStep("orgLogo");
  };

  // Handle Logo selection and upload to Convex Storage (warning-free)
  const selectImage = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        showToast("Permission to access gallery is required", "error");
        return;
      }

      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], // Fixed deprecation warning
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

  // Handle First Product Image selection and upload to Convex Storage
  const selectProductImage = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        showToast("Permission to access gallery is required", "error");
        return;
      }

      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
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
      setProductLogoUrl(storageId);
      setLocalProductUri(selectedUri);
      showToast("Product image uploaded successfully", "success");
    } catch (e: any) {
      console.warn("Upload product image error:", e);
      showToast("Failed to upload product image", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const removeProductImage = () => {
    setProductLogoUrl("");
    setLocalProductUri(null);
  };

  // Handle Step 10: Creating a new organization with all collected details
  const handleCreateOrganisation = async () => {
    setOrgError("");
    setProductError("");

    if (!orgName.trim()) {
      setOrgError("Please enter a business name.");
      setStep("orgName");
      return;
    }

    // Optional first product validation if any product field is partially filled
    let firstProductData = undefined;
    if (productName.trim() || productPrice.trim() || productDesc.trim() || localProductUri) {
      if (!productName.trim()) {
        setProductError("Product name is required if adding a product.");
        return;
      }
      const priceNum = parseFloat(productPrice);
      if (isNaN(priceNum) || priceNum < 0) {
        setProductError("Please enter a valid price.");
        return;
      }

      const costNum = parseFloat(productCost);
      const qtyNum = parseInt(productQty);

      firstProductData = {
        name: productName.trim(),
        description: productDesc.trim() || undefined,
        imageUrl: productLogoUrl.trim() || undefined,
        price: priceNum,
        cost: !isNaN(costNum) ? costNum : undefined,
        qtyAvailable: productType === "product" && !isNaN(qtyNum) ? qtyNum : undefined,
        type: productType,
      };
    }

    setIsSubmitting(true);
    try {
      const newOrgId = await createOrganisation({
        name: orgName.trim(),
        logoUrl: orgLogoUrl.trim() || undefined,
        businessType: businessType || undefined,
        currency: currency || undefined,
        loyaltyType: loyaltyType || undefined,
        loyaltyRewards: loyaltyRewards.length > 0 ? loyaltyRewards : undefined,
        firstProduct: firstProductData,
      });
      
      // Auto-set the active organisation and redirect to POS dashboard
      await setActiveOrgId(newOrgId);
      showToast("Organisation created successfully", "success");
      router.replace("/");
    } catch (error: any) {
      console.warn("Create Organisation Error:", error);
      const friendly = getFriendlyErrorMessage(error);
      setOrgError(friendly);
      setProductError(friendly);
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
            justifyContent: step === "phone" ? "center" : "flex-start",
            paddingTop: step === "phone" ? Spacing.xl : Spacing.lg,
            gap: Spacing.lg
          }}
          keyboardShouldPersistTaps="handled"
        >
          {/* Brand Header: Only on Phone Input, Aligned Left, No Name */}
          {step === "phone" && (
            <View row align="center" style={{ marginBottom: Spacing.sm, width: "100%", justifyContent: "flex-start" }}>
              <View
                bg="primaryLight"
                centered
                rounded="2xl"
                style={{ width: 56, height: 56 }}
              >
                <ShieldCheck size={32} color={theme.primary} />
              </View>
            </View>
          )}

          {/* Form Container (Naked styling) */}
          <View style={{ width: "100%" }}>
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
                  autoFocus={true}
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
            ) : step === "pinSetup" ? (
              // STEP: ENTER SECURITY PASSCODE
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Set Terminal PIN</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Choose a 4-digit security PIN to lock the POS dashboard when idle and protect your business data.
                  </Text>
                </View>

                <Input
                  label="Enter 4-Digit Passcode"
                  placeholder="••••"
                  secureTextEntry={true}
                  keyboardType="numeric"
                  maxLength={4}
                  value={tempPin}
                  onChangeText={(val) => {
                    setTempPin(val);
                    if (pinError) setPinError("");
                  }}
                  error={pinError}
                  autoFocus={true}
                />

                <Button
                  variant="solid"
                  color="primary"
                  label="Continue"
                  disabled={tempPin.length !== 4}
                  onPress={() => {
                    if (tempPin.length !== 4 || isNaN(Number(tempPin))) {
                      setPinError("PIN must be a 4-digit number");
                      return;
                    }
                    setPinError("");
                    setStep("pinConfirm");
                  }}
                  style={{ height: 50, borderRadius: Radius.xl }}
                />

                <View row align="center" style={{ marginTop: Spacing.xs }}>
                  <Button
                    variant="ghost"
                    color="neutral"
                    label="Back"
                    iconLeft={<ArrowLeft size={15} color={theme.textSecondary} />}
                    onPress={() => {
                      setTempPin("");
                      setStep("otp");
                    }}
                    style={{ paddingHorizontal: Spacing.sm }}
                  />
                </View>
              </View>
            ) : step === "pinConfirm" ? (
              // STEP: CONFIRM SECURITY PASSCODE
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Confirm Terminal PIN</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Type the 4-digit passcode again to verify correct input.
                  </Text>
                </View>

                <Input
                  label="Confirm 4-Digit Passcode"
                  placeholder="••••"
                  secureTextEntry={true}
                  keyboardType="numeric"
                  maxLength={4}
                  value={confirmPin}
                  onChangeText={(val) => {
                    setConfirmPin(val);
                    if (pinError) setPinError("");
                  }}
                  error={pinError}
                  autoFocus={true}
                />

                <Button
                  variant="solid"
                  color="primary"
                  label="Confirm & Activate"
                  disabled={confirmPin.length !== 4}
                  loading={isSubmitting}
                  onPress={async () => {
                    if (confirmPin !== tempPin) {
                      setPinError("PINs do not match");
                      return;
                    }
                    setIsSubmitting(true);
                    try {
                      await setupPin(confirmPin);
                      showToast("Security PIN established successfully!", "success");
                    } catch (e: any) {
                      setPinError(e.message || "Failed to set PIN");
                    } finally {
                      setIsSubmitting(false);
                    }
                  }}
                  style={{ height: 50, borderRadius: Radius.xl }}
                />

                <View row align="center" style={{ marginTop: Spacing.xs }}>
                  <Button
                    variant="ghost"
                    color="neutral"
                    label="Back"
                    iconLeft={<ArrowLeft size={15} color={theme.textSecondary} />}
                    onPress={() => {
                      setConfirmPin("");
                      setStep("pinSetup");
                    }}
                    style={{ paddingHorizontal: Spacing.sm }}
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
                    autoFocus={true}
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
            ) : step === "orgName" ? (
              // STEP 4: ENTER ORGANISATION NAME
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Create Business</Text>
                  <Text variant="bodySm" color="textSecondary">
                    What is the name of your business?
                  </Text>
                </View>

                <View gap="md">
                  <Input
                    label="Business Name"
                    placeholder="e.g. Acme Retail or Barber Salon"
                    value={orgName}
                    onChangeText={(val) => {
                      setOrgName(val);
                      if (orgError) setOrgError("");
                    }}
                    error={orgError || undefined}
                    autoFocus={true}
                  />
                </View>

                <Button
                  variant="solid"
                  color="primary"
                  label="Continue"
                  onPress={handleContinueToLogo}
                  style={{ height: 50, borderRadius: Radius.xl }}
                />
              </View>
            ) : step === "orgLogo" ? (
              // STEP 5: UPLOAD ORGANISATION LOGO
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Business Logo</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Upload a logo to customize your business.
                  </Text>
                </View>

                <View gap="md">
                  {/* Dashed Logo Uploader Box */}
                  <View gap="xs">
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
                              Upload Business Logo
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

                {orgError ? (
                  <Text variant="caption" color="errorText" weight="medium">
                    {orgError}
                  </Text>
                ) : null}

                <View row align="center" justify="space-between" style={{ marginTop: Spacing.xs }}>
                  <Button
                    variant="ghost"
                    color="neutral"
                    label="Back"
                    iconLeft={<ArrowLeft size={15} color={theme.textSecondary} />}
                    onPress={() => setStep("orgName")}
                    style={{ paddingHorizontal: Spacing.sm }}
                  />

                  <Button
                    variant="solid"
                    color="primary"
                    label={orgLogoUrl ? "Continue" : "Skip & Continue"}
                    onPress={() => setStep("businessType")}
                    style={{ paddingHorizontal: Spacing.xl, height: 48, borderRadius: Radius.xl }}
                  />
                </View>
              </View>
            ) : step === "businessType" ? (
              // STEP 6: CHOOSE BUSINESS TYPE
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Business Type</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Select the category that best represents your operation.
                  </Text>
                </View>

                <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: Spacing.md }}>
                  <CheckboxCard
                    checked={businessType === "car wash"}
                    onPress={() => setBusinessType("car wash")}
                    title="Car Wash"
                    description="Wash bays and detailing services."
                    iconLeft={<Car size={20} color={businessType === "car wash" ? theme.primary : theme.textSecondary} />}
                    containerStyle={{ width: "48%" }}
                  />
                  <CheckboxCard
                    checked={businessType === "salon"}
                    onPress={() => setBusinessType("salon")}
                    title="Salon & Spa"
                    description="Haircuts, barbershops, and spa bookings."
                    iconLeft={<Scissors size={20} color={businessType === "salon" ? theme.primary : theme.textSecondary} />}
                    containerStyle={{ width: "48%" }}
                  />
                  <CheckboxCard
                    checked={businessType === "retail"}
                    onPress={() => setBusinessType("retail")}
                    title="Retail Store"
                    description="Shops, products, and stock control."
                    iconLeft={<ShoppingBag size={20} color={businessType === "retail" ? theme.primary : theme.textSecondary} />}
                    containerStyle={{ width: "48%" }}
                  />
                  <CheckboxCard
                    checked={businessType === "restaurant"}
                    onPress={() => setBusinessType("restaurant")}
                    title="Restaurant"
                    description="Food, drinks, cafes, and table tabs."
                    iconLeft={<Utensils size={20} color={businessType === "restaurant" ? theme.primary : theme.textSecondary} />}
                    containerStyle={{ width: "48%" }}
                  />
                </View>

                <View row align="center" justify="space-between" style={{ marginTop: Spacing.xs }}>
                  <Button
                    variant="ghost"
                    color="neutral"
                    label="Back"
                    iconLeft={<ArrowLeft size={15} color={theme.textSecondary} />}
                    onPress={() => setStep("orgLogo")}
                    style={{ paddingHorizontal: Spacing.sm }}
                  />

                  <Button
                    variant="solid"
                    color="primary"
                    label={businessType ? "Continue" : "Skip & Continue"}
                    onPress={() => setStep("loyaltyType")}
                    style={{ paddingHorizontal: Spacing.xl, height: 48, borderRadius: Radius.xl }}
                  />
                </View>
              </View>
            ) : step === "currency" ? (
              // STEP 7: CHOOSE CURRENCY
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Select Currency</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Choose the primary currency for your transactions and sales reports.
                  </Text>
                </View>

                <View gap="xs">
                  {[
                    { code: "ZAR", symbol: "R", name: "South African Rand" },
                    { code: "USD", symbol: "$", name: "United States Dollar" },
                    { code: "EUR", symbol: "€", name: "Euro" },
                    { code: "GBP", symbol: "£", name: "British Pound" },
                    { code: "AUD", symbol: "$", name: "Australian Dollar" },
                  ].map((curr) => (
                    <Pressable
                      key={curr.code}
                      onPress={() => setCurrency(curr.code)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: Spacing.md,
                        borderRadius: Radius.xl,
                        borderWidth: 1.5,
                        borderColor: currency === curr.code ? theme.primary : theme.border,
                        backgroundColor: currency === curr.code ? theme.primaryLight : theme.surface,
                        marginBottom: Spacing.xs,
                      }}
                    >
                      <View row align="center" gap="md">
                        <View bg={currency === curr.code ? "surface" : "panel"} centered rounded="md" style={{ width: 42, height: 42 }}>
                          <Text variant="body" weight="bold" color={currency === curr.code ? "primary" : "text"}>
                            {curr.symbol}
                          </Text>
                        </View>
                        <View gap="xs">
                          <Text variant="body" weight="bold">{curr.code}</Text>
                          <Text variant="caption" color="textSecondary">{curr.name}</Text>
                        </View>
                      </View>
                      <View
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: Radius.full,
                          borderWidth: 2,
                          borderColor: currency === curr.code ? theme.primary : theme.border,
                          backgroundColor: currency === curr.code ? theme.primary : "transparent",
                          justifyContent: "center",
                          alignItems: "center"
                        }}
                      >
                        {currency === curr.code && (
                          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.white }} />
                        )}
                      </View>
                    </Pressable>
                  ))}
                </View>

                <View row align="center" justify="space-between" style={{ marginTop: Spacing.xs }}>
                  <Button
                    variant="ghost"
                    color="neutral"
                    label="Back"
                    iconLeft={<ArrowLeft size={15} color={theme.textSecondary} />}
                    onPress={() => setStep("businessType")}
                    style={{ paddingHorizontal: Spacing.sm }}
                  />

                  <Button
                    variant="solid"
                    color="primary"
                    label="Continue"
                    onPress={() => setStep("loyaltyType")}
                    style={{ paddingHorizontal: Spacing.xl, height: 48, borderRadius: Radius.xl }}
                  />
                </View>
              </View>
            ) : step === "loyaltyType" ? (
              // STEP 8: CUSTOMER LOYALTY
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Customer Loyalty</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Select how returning customers accrue and redeem rewards.
                  </Text>
                </View>

                <View gap="md">
                  {[
                    { type: "points", label: "Points System", desc: "Customers earn points per spend to redeem rewards.", icon: <Coins size={22} color={loyaltyType === "points" ? theme.primary : theme.textSecondary} /> },
                    { type: "stamps", label: "Stamp Card", desc: "Digital stamp cards (e.g., buy 9 cuts, get 1 free).", icon: <Ticket size={22} color={loyaltyType === "stamps" ? theme.primary : theme.textSecondary} /> },
                    { type: "cashback", label: "Cashback Rewards", desc: "Customers earn cashback money to spend on next visits.", icon: <Percent size={22} color={loyaltyType === "cashback" ? theme.primary : theme.textSecondary} /> },
                  ].map((opt) => (
                    <Pressable
                      key={opt.type}
                      onPress={() => setLoyaltyType(opt.type as any)}
                      style={{
                        padding: Spacing.md,
                        borderRadius: Radius.xl,
                        borderWidth: 1.5,
                        borderColor: loyaltyType === opt.type ? theme.primary : theme.border,
                        backgroundColor: loyaltyType === opt.type ? theme.primaryLight : theme.surface,
                        gap: Spacing.xs,
                      }}
                    >
                      <View row align="center" justify="space-between">
                        <View row align="center" gap="md">
                          <View bg={loyaltyType === opt.type ? "surface" : "panel"} centered rounded="xl" style={{ width: 44, height: 44 }}>
                            {opt.icon}
                          </View>
                          <Text variant="body" weight="bold">{opt.label}</Text>
                        </View>
                        <View
                          style={{
                            width: 20,
                            height: 20,
                            borderRadius: Radius.full,
                            borderWidth: 2,
                            borderColor: loyaltyType === opt.type ? theme.primary : theme.border,
                            backgroundColor: loyaltyType === opt.type ? theme.primary : "transparent",
                            justifyContent: "center",
                            alignItems: "center"
                          }}
                        >
                          {loyaltyType === opt.type && (
                            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.white }} />
                          )}
                        </View>
                      </View>
                      <Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.xs, paddingLeft: 4 }}>
                        {opt.desc}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <View row align="center" justify="space-between" style={{ marginTop: Spacing.xs }}>
                  <Button
                    variant="ghost"
                    color="neutral"
                    label="Back"
                    iconLeft={<ArrowLeft size={15} color={theme.textSecondary} />}
                    onPress={() => setStep("businessType")}
                    style={{ paddingHorizontal: Spacing.sm }}
                  />

                  <Button
                    variant="solid"
                    color="primary"
                    label={loyaltyType ? "Continue" : "Skip Loyalty"}
                    onPress={() => {
                      if (loyaltyType) {
                        setStep("loyaltyRewards");
                      } else {
                        setStep("firstProduct");
                      }
                    }}
                    style={{ paddingHorizontal: Spacing.xl, height: 48, borderRadius: Radius.xl }}
                  />
                </View>
              </View>
            ) : step === "loyaltyRewards" ? (
              // STEP 9: LOYALTY REWARDS (DYNAMIC MULTIPLE)
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">Setup Rewards</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Create the rewards customers can redeem with their {loyaltyType}.
                  </Text>
                </View>

                {/* Inline Rewards Addition Form */}
                <Card rounded="xl" style={{ borderWidth: 1, borderColor: theme.border, padding: Spacing.md, gap: Spacing.md }}>
                  <Text variant="bodySm" weight="bold">Create New Reward</Text>
                  <Input
                    label="Reward Name"
                    placeholder="e.g. Free Styling, Free Wash, 10% Discount"
                    value={newRewardName}
                    onChangeText={(val) => {
                      setNewRewardName(val);
                      if (rewardError) setRewardError("");
                    }}
                  />
                  <Input
                    label={
                      loyaltyType === "points"
                        ? "Points Required"
                        : loyaltyType === "stamps"
                          ? "Stamps Required"
                          : "Cashback Spend Threshold"
                    }
                    placeholder={
                      loyaltyType === "points"
                        ? "e.g. 100"
                        : loyaltyType === "stamps"
                          ? "e.g. 10"
                          : "e.g. 500"
                    }
                    keyboardType="numeric"
                    value={newRewardReq}
                    onChangeText={(val) => {
                      setNewRewardReq(val);
                      if (rewardError) setRewardError("");
                    }}
                  />
                  {rewardError ? (
                    <Text variant="caption" color="errorText" weight="medium">
                      {rewardError}
                    </Text>
                  ) : null}

                  <Button
                    variant="soft"
                    color="primary"
                    label="Add Reward"
                    iconLeft={<Plus size={16} color={theme.primary} />}
                    onPress={() => {
                      setRewardError("");
                      if (!newRewardName.trim()) {
                        setRewardError("Please enter a reward name.");
                        return;
                      }
                      const reqNum = parseFloat(newRewardReq);
                      if (isNaN(reqNum) || reqNum <= 0) {
                        setRewardError(`Please enter a valid ${loyaltyType} requirement.`);
                        return;
                      }

                      setLoyaltyRewards((prev) => [
                        ...prev,
                        { name: newRewardName.trim(), requirement: reqNum },
                      ]);
                      setNewRewardName("");
                      setNewRewardReq("");
                      showToast("Reward added successfully!", "success");
                    }}
                  />
                </Card>

                {/* Rewards List */}
                {loyaltyRewards.length > 0 ? (
                  <View gap="xs">
                    <Text variant="bodySm" weight="bold" color="textSecondary">Active Rewards List</Text>
                    {loyaltyRewards.map((item, idx) => (
                      <View
                        key={idx}
                        row
                        align="center"
                        justify="space-between"
                        style={{
                          padding: Spacing.md,
                          borderRadius: Radius.lg,
                          backgroundColor: theme.panel,
                          borderWidth: 1,
                          borderColor: theme.border
                        }}
                      >
                        <View gap="xs">
                          <Text variant="body" weight="semibold">{item.name}</Text>
                          <Text variant="caption" color="textSecondary">
                            Requires {item.requirement} {loyaltyType}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => {
                            setLoyaltyRewards((prev) => prev.filter((_, i) => i !== idx));
                            showToast("Reward removed", "info");
                          }}
                          style={{ padding: Spacing.xs }}
                        >
                          <Trash2 size={18} color={theme.error} />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View centered padding="lg" rounded="xl" style={{ backgroundColor: theme.panel, borderStyle: "dashed", borderWidth: 1, borderColor: theme.border }}>
                    <Text variant="bodySm" color="textMuted" style={{ textAlign: "center" }}>
                      No rewards added yet. Add at least one reward above, or skip this step to configure later.
                    </Text>
                  </View>
                )}

                <View row align="center" justify="space-between" style={{ marginTop: Spacing.xs }}>
                  <Button
                    variant="ghost"
                    color="neutral"
                    label="Back"
                    iconLeft={<ArrowLeft size={15} color={theme.textSecondary} />}
                    onPress={() => setStep("loyaltyType")}
                    style={{ paddingHorizontal: Spacing.sm }}
                  />

                  <Button
                    variant="solid"
                    color="primary"
                    label={loyaltyRewards.length > 0 ? "Continue" : "Skip Rewards"}
                    onPress={() => setStep("firstProduct")}
                    style={{ paddingHorizontal: Spacing.xl, height: 48, borderRadius: Radius.xl }}
                  />
                </View>
              </View>
            ) : (
              // STEP 10: ADD FIRST PRODUCT OR SERVICE
              <View gap="lg">
                <View gap="xs">
                  <Text variant="h3" weight="bold">First Product or Service</Text>
                  <Text variant="bodySm" color="textSecondary">
                    Let&apos;s add your first catalogue item to start scanning and selling!
                  </Text>
                </View>

                <View gap="md">
                  {/* Dashed Image Uploader Box */}
                  <View gap="xs">
                    <Text variant="bodySm" weight="medium" color="textSecondary">Product Image (Optional)</Text>
                    {localProductUri ? (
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
                          source={{ uri: localProductUri }}
                          style={{ width: "100%", height: "100%" }}
                          resizeMode="cover"
                        />
                        <Pressable
                          onPress={removeProductImage}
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
                        onPress={selectProductImage}
                        disabled={isSubmitting}
                        style={{
                          width: "100%",
                          height: 120,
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
                            <View bg="primaryLight" centered rounded="full" style={{ padding: 8 }}>
                              <Camera size={20} color={theme.primary} />
                            </View>
                            <Text variant="bodySm" weight="bold" color="primaryText">
                              Upload Product Image
                            </Text>
                          </>
                        )}
                      </Pressable>
                    )}
                  </View>

                  {/* Item Type Segment Selector */}
                  <View
                    row
                    style={{
                      backgroundColor: theme.panel,
                      borderRadius: Radius.xl,
                      padding: 4,
                      width: "100%",
                      marginBottom: Spacing.sm
                    }}
                  >
                    <Pressable
                      onPress={() => setProductType("product")}
                      style={{
                        flex: 1,
                        paddingVertical: Spacing.sm,
                        borderRadius: Radius.lg,
                        backgroundColor: productType === "product" ? theme.surface : "transparent",
                        alignItems: "center",
                        borderWidth: productType === "product" ? 1 : 0,
                        borderColor: theme.border,
                      }}
                    >
                      <Text
                        variant="bodySm"
                        weight="bold"
                        color={productType === "product" ? "primaryText" : "textSecondary"}
                      >
                        Product
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setProductType("service")}
                      style={{
                        flex: 1,
                        paddingVertical: Spacing.sm,
                        borderRadius: Radius.lg,
                        backgroundColor: productType === "service" ? theme.surface : "transparent",
                        alignItems: "center",
                        borderWidth: productType === "service" ? 1 : 0,
                        borderColor: theme.border,
                      }}
                    >
                      <Text
                        variant="bodySm"
                        weight="bold"
                        color={productType === "service" ? "primaryText" : "textSecondary"}
                      >
                        Service
                      </Text>
                    </Pressable>
                  </View>

                  <Input
                    label={productType === "product" ? "Product Name" : "Service Name"}
                    placeholder={productType === "product" ? "e.g. Wash Pomade or Retail Item" : "e.g. Standard Wash or Signature Haircut"}
                    value={productName}
                    onChangeText={(val) => {
                      setProductName(val);
                      if (productError) setProductError("");
                    }}
                  />

                  <Textarea
                    label="Description"
                    placeholder={productType === "product" ? "Provide details about the product item..." : "Provide details about the service bay or bookings..."}
                    value={productDesc}
                    onChangeText={(val) => {
                      setProductDesc(val);
                      if (productError) setProductError("");
                    }}
                  />

                  <View style={{ flexDirection: "row", gap: Spacing.md, width: "100%" }}>
                    <Input
                      label="Retail Price"
                      placeholder="e.g. 150.00"
                      keyboardType="numeric"
                      value={productPrice}
                      onChangeText={(val) => {
                        setProductPrice(val);
                        if (productError) setProductError("");
                      }}
                      containerStyle={{ flex: 1 }}
                    />
                    <Input
                      label="Cost Price"
                      placeholder="e.g. 50.00"
                      keyboardType="numeric"
                      value={productCost}
                      onChangeText={(val) => {
                        setProductCost(val);
                        if (productError) setProductError("");
                      }}
                      containerStyle={{ flex: 1 }}
                    />
                  </View>

                  {productType === "product" && (
                    <Input
                      label="Qty Available (Optional)"
                      placeholder="e.g. 50"
                      keyboardType="numeric"
                      value={productQty}
                      onChangeText={(val) => {
                        setProductQty(val);
                        if (productError) setProductError("");
                      }}
                    />
                  )}
                </View>

                {productError ? (
                  <Text variant="caption" color="errorText" weight="medium">
                    {productError}
                  </Text>
                ) : null}

                <View row align="center" justify="space-between" style={{ marginTop: Spacing.xs }}>
                  <Button
                    variant="ghost"
                    color="neutral"
                    label="Back"
                    iconLeft={<ArrowLeft size={15} color={theme.textSecondary} />}
                    onPress={() => {
                      if (loyaltyType) {
                        setStep("loyaltyRewards");
                      } else {
                        setStep("loyaltyType");
                      }
                    }}
                    style={{ paddingHorizontal: Spacing.sm }}
                  />

                  <Button
                    variant="solid"
                    color="primary"
                    label={productName ? "Finish Setup" : "Skip & Finish"}
                    onPress={handleCreateOrganisation}
                    loading={isSubmitting}
                    style={{ paddingHorizontal: Spacing.xl, height: 48, borderRadius: Radius.xl }}
                  />
                </View>
              </View>
            )}
          </View>

        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
