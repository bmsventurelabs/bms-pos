import React, { useState, useEffect } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { X, User, Mail, Save, Camera } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";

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
  const { mutate: generateUploadUrl } = useOfflineMutation(api.organisations.generateUploadUrl);

  // Local Form State
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneFormatted, setPhoneFormatted] = useState("");
  const [phoneRaw, setPhoneRaw] = useState("");
  const [countryCode, setCountryCode] = useState("+27");
  const [uploadedStorageId, setUploadedStorageId] = useState<string | null>(null);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Sync state once user loads
  useEffect(() => {
    if (user) {
      setFirstName(user.firstName || "");
      setLastName(user.lastName || "");
      setEmail(user.email || "");
      setUploadedStorageId(user.image || null);
      setPreviewUri(user.imageSignedUrl || null);
      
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

  // Handle Avatar selection and upload to Convex Storage
  const selectImage = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        showToast("Permission to access gallery is required", "error");
        return;
      }

      setIsUploading(true);

      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (pickerResult.canceled) {
        setIsUploading(false);
        return;
      }

      const selectedUri = pickerResult.assets[0].uri;

      // 1. Generate upload URL
      const uploadUrl = await generateUploadUrl();

      // 2. Fetch binary data and upload to Convex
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
      setUploadedStorageId(storageId);
      setPreviewUri(selectedUri);
      showToast("Avatar uploaded successfully!", "success");
    } catch (e: any) {
      console.warn("Upload avatar error:", e);
      showToast("Failed to upload avatar", "error");
    } finally {
      setIsUploading(false);
    }
  };

  const removeImage = () => {
    setUploadedStorageId(null);
    setPreviewUri(null);
    showToast("Avatar removed", "info");
  };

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
        image: uploadedStorageId || undefined,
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
          {/* Clickable Avatar Picker */}
          <View centered gap="sm" style={{ marginVertical: Spacing.md }}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={selectImage}
              disabled={isUploading}
              style={{ position: "relative" }}
            >
              <Avatar 
                source={previewUri} 
                name={fullName} 
                size="lg" 
                style={{ width: 88, height: 88, borderRadius: Radius.full }} 
              />
              {isUploading ? (
                <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0, 0, 0, 0.4)", borderRadius: Radius.full, justifyContent: "center", alignItems: "center" }]}>
                  <ActivityIndicator size="small" color="#fff" />
                </View>
              ) : (
                <View style={{
                  position: "absolute",
                  bottom: 0,
                  right: 0,
                  backgroundColor: theme.primary,
                  borderRadius: Radius.full,
                  width: 28,
                  height: 28,
                  justifyContent: "center",
                  alignItems: "center",
                  borderWidth: 2,
                  borderColor: theme.surface
                }}>
                  <Camera size={14} color="white" />
                </View>
              )}
            </TouchableOpacity>

            {previewUri && (
              <TouchableOpacity onPress={removeImage} activeOpacity={0.7} style={{ marginTop: 2 }}>
                <Text variant="caption" color="error" weight="bold">
                  Remove Avatar
                </Text>
              </TouchableOpacity>
            )}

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
