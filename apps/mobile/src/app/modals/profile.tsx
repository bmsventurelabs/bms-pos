import React, { useState, useEffect } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, KeyboardAvoidingView, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useMutation } from "convex/react";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { X, User, Mail, Save } from "lucide-react-native";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Avatar } from "@/components/ui/Avatar";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { PhoneInput, COUNTRIES } from "@/components/ui/PhoneInput";
import { useToast } from "@/components/ui/Toast";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { api } from "../../../../../convex/_generated/api";

export default function ProfileModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { showToast } = useToast();

  // Queries & Mutations
  const user = useQuery(api.users.viewer);
  const { mutate: updateProfile } = useOfflineMutation(api.users.updateProfile);

  // Local Form State
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneFormatted, setPhoneFormatted] = useState("");
  const [phoneRaw, setPhoneRaw] = useState("");
  const [countryCode, setCountryCode] = useState("+27");
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Sync state once user loads
  useEffect(() => {
    if (user) {
      setFirstName(user.firstName || "");
      setLastName(user.lastName || "");
      setEmail(user.email || "");
      
      const dbPhone = user.phone || "";
      if (dbPhone) {
        // Find matching country code prefix
        const foundCountry = COUNTRIES.find(c => dbPhone.startsWith(c.code));
        if (foundCountry) {
          setCountryCode(foundCountry.code);
          const raw = dbPhone.slice(foundCountry.code.length);
          setPhoneRaw(raw);
          // format phone number
          const digits = raw.replace(/\D/g, "");
          let formatted = digits;
          if (digits.length <= 3) {
            formatted = digits;
          } else if (digits.length <= 6) {
            formatted = `${digits.slice(0, 3)} ${digits.slice(3)}`;
          } else {
            formatted = `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 10)}`;
          }
          setPhoneFormatted(formatted);
        } else {
          // Fallback
          setPhoneRaw(dbPhone);
          setPhoneFormatted(dbPhone);
        }
      } else {
        setPhoneRaw("");
        setPhoneFormatted("");
        setCountryCode("+27");
      }
    }
  }, [user]);

  // Construct E.164 formatted number
  const getE164Number = () => {
    if (!phoneRaw) return "";
    if (phoneRaw.startsWith("+")) {
      return phoneRaw;
    }
    // Remove leading zero(s)
    const cleaned = phoneRaw.replace(/^0+/, "");
    return `${countryCode}${cleaned}`;
  };

  const handleSaveProfile = async () => {
    // Basic validations
    const nextErrors: Record<string, string> = {};
    if (!firstName.trim()) nextErrors.firstName = "First name is required";
    if (!lastName.trim()) nextErrors.lastName = "Last name is required";
    
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = "Please enter a valid email address";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      showToast("Please fix the validation errors", "error");
      return;
    }

    setErrors({});
    setIsSaving(true);

    try {
      await updateProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim() || undefined,
        phone: getE164Number() || undefined,
      });
      showToast("Profile updated successfully", "success");
      router.back();
    } catch (err) {
      showToast("Failed to save profile changes", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const fullName = `${firstName} ${lastName}`.trim() || "POS User";

  return (
    <KeyboardAvoidingView 
      style={{ flex: 1 }} 
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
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
            <Text variant="h3" weight="bold">My Profile</Text>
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
        >
          {/* Avatar initials preview */}
          <View centered gap="sm" style={{ marginVertical: Spacing.md }}>
            <Avatar name={fullName} size="lg" style={{ width: 88, height: 88, borderRadius: Radius.full }} />
            <Text variant="body" weight="bold" color="text">
              {fullName}
            </Text>
          </View>

          {/* Form fields */}
          <View gap="md">
            <Input
              label="First Name"
              placeholder="e.g. Sipho"
              value={firstName}
              onChangeText={setFirstName}
              error={errors.firstName}
              iconLeft={<User size={16} color={theme.textMuted} />}
            />

            <Input
              label="Last Name"
              placeholder="e.g. Ndlovu"
              value={lastName}
              onChangeText={setLastName}
              error={errors.lastName}
              iconLeft={<User size={16} color={theme.textMuted} />}
            />

            <Input
              label="Email Address"
              placeholder="e.g. cashier@spazashop.co.za"
              value={email}
              onChangeText={setEmail}
              error={errors.email}
              keyboardType="email-address"
              autoCapitalize="none"
              iconLeft={<Mail size={16} color={theme.textMuted} />}
            />

            <PhoneInput
              label="Phone Number"
              value={phoneFormatted}
              onChangeText={(formatted, raw, country) => {
                setPhoneFormatted(formatted);
                setPhoneRaw(raw);
                setCountryCode(country.code);
                if (errors.phone) setErrors(prev => ({ ...prev, phone: "" }));
              }}
              error={errors.phone}
            />
          </View>

          {/* Save Button */}
          <Button
            size="lg"
            variant="solid"
            color="primary"
            loading={isSaving}
            iconLeft={<Save size={18} color={theme.white} />}
            label="Save Profile Changes"
            onPress={handleSaveProfile}
            style={{ marginTop: Spacing.lg, borderRadius: Radius.xl, height: 48 }}
          />
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({});
