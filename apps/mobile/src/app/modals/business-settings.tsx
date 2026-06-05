import React, { useState, useEffect } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform, ActivityIndicator, Image as RNImage, Pressable, KeyboardAvoidingView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useMutation } from "convex/react";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { X, Building, MapPin, Percent, Save, Camera, Sparkles } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";

// UI System Components & Theme
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Toggle } from "@/components/ui/Toggle";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../../convex/_generated/api";

export default function BusinessSettingsModal() {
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
  const { mutate: generateUploadUrl } = useOfflineMutation(api.organisations.generateUploadUrl);

  // Local Form State
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [commissionEnabled, setCommissionEnabled] = useState(false);
  const [commissionRate, setCommissionRate] = useState("0");
  const [logoUrl, setLogoUrl] = useState(""); // Stores Convex storage ID
  const [previewUri, setPreviewUri] = useState<string | null>(null); // For local preview / signed URL
  const [numTables, setNumTables] = useState<number>(10);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Sync state once organisation data loads
  useEffect(() => {
    if (org) {
      setName(org.name || "");
      setAddress(org.address || "");
      setCommissionEnabled(!!org.commissionEnabled);
      setCommissionRate(org.globalCommissionRate !== undefined ? String(org.globalCommissionRate) : "0");
      setLogoUrl(org.logoUrl || "");
      setPreviewUri(org.logoSignedUrl || null);
      setNumTables(org.numTables || 10);
    }
  }, [org]);

  // Handle Logo selection and upload to Convex Storage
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
      setLogoUrl(storageId);
      setPreviewUri(selectedUri); // Cache picked image locally to show immediate preview
      showToast("Logo uploaded successfully", "success");
    } catch (e: any) {
      console.warn("Upload logo error:", e);
      showToast("Failed to upload logo", "error");
    } finally {
      setIsUploading(false);
    }
  };

  const removeImage = () => {
    setLogoUrl("");
    setPreviewUri(null);
    showToast("Logo removed", "info");
  };

  const handleSaveChanges = async () => {
    if (!activeOrgId) {
      showToast("No active organisation selected", "error");
      return;
    }

    // Basic Validations
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = "Business name is required";
    
    let rateNum = 0;
    if (commissionEnabled) {
      rateNum = parseFloat(commissionRate);
      if (isNaN(rateNum) || rateNum < 0 || rateNum > 100) {
        nextErrors.commissionRate = "Rate must be a percentage between 0 and 100";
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
        name: name.trim(),
        logoUrl: logoUrl.trim() || undefined,
        address: address.trim() || undefined,
        commissionEnabled,
        globalCommissionRate: commissionEnabled ? rateNum : undefined,
        numTables: org?.businessType === "restaurant" ? numTables : undefined,
      });

      showToast("Business settings saved successfully!", "success");
      router.back();
    } catch (err: any) {
      showToast(err.message || "Failed to update business settings", "error");
    } finally {
      setIsSaving(false);
    }
  };

  if (org === undefined) {
    return (
      <View flex bg="background" centered gap="md" style={{ paddingTop: insets.top }}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text variant="bodySm" color="textSecondary" weight="medium">
          Loading business details...
        </Text>
      </View>
    );
  }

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
            <Text variant="h3" weight="bold">Business Settings</Text>
            <Text variant="caption" color="textSecondary">Configure company profile parameters</Text>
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
          {/* Logo Uploader Card Preview */}
          <View gap="xs">
            <Text variant="bodySm" weight="medium" color="textSecondary">
              Business Logo
            </Text>
            {previewUri ? (
              <View
                relative
                rounded="xl"
                style={{
                  width: "100%",
                  height: 140,
                  overflow: "hidden",
                  borderWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: theme.surface
                }}
              >
                <RNImage
                  source={{ uri: previewUri }}
                  style={{ width: "100%", height: "100%" }}
                  resizeMode="contain"
                />
                <Pressable
                  onPress={removeImage}
                  style={{
                    position: "absolute",
                    top: 10,
                    right: 10,
                    backgroundColor: "rgba(0, 0, 0, 0.6)",
                    borderRadius: Radius.full,
                    padding: 6
                  }}
                >
                  <X size={16} color="white" />
                </Pressable>
              </View>
            ) : (
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={selectImage}
                disabled={isUploading}
                style={{
                  width: "100%",
                  height: 140,
                  borderRadius: Radius.xl,
                  borderWidth: 1.5,
                  borderColor: theme.primary,
                  borderStyle: "dashed",
                  backgroundColor: theme.panel,
                  justifyContent: "center",
                  alignItems: "center",
                  gap: Spacing.xs,
                  padding: Spacing.md
                }}
              >
                {isUploading ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <>
                    <View bg="primaryLight" centered rounded="full" style={{ padding: 10 }}>
                      <Camera size={24} color={theme.primary} />
                    </View>
                    <Text variant="body" weight="bold" color="primaryText">
                      Upload Logo Image
                    </Text>
                    <Text variant="caption" color="textSecondary">
                      Support PNG, JPG under 1MB size
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>

          {/* Form Fields */}
          <View gap="md">
            <Input
              label="Business Name"
              placeholder="e.g. Sipho's Spaza Shop"
              value={name}
              onChangeText={(text) => {
                setName(text);
                if (errors.name) setErrors(prev => ({ ...prev, name: "" }));
              }}
              error={errors.name}
              iconLeft={<Building size={16} color={theme.textMuted} />}
            />

            <Input
              label="Branch / Physical Address"
              placeholder="e.g. 12 Park Street, Hatfield, Pretoria"
              value={address}
              onChangeText={setAddress}
              iconLeft={<MapPin size={16} color={theme.textMuted} />}
            />
          </View>

          {/* Restaurant Tables Config */}
          {org?.businessType === "restaurant" && (
            <Card 
              border 
              style={{ 
                padding: Spacing.lg, 
                borderRadius: Radius["2xl"], 
                gap: Spacing.sm,
                borderColor: theme.border,
                backgroundColor: isDark ? "#1E293B" : "#F8FAFC"
              }}
            >
              <Text variant="body" weight="bold">Restaurant Settings</Text>
              <Text variant="bodySm" weight="medium" color="textSecondary">
                Number of Dining Floor Tables: {numTables}
              </Text>
              <View row gap="xs" style={{ flexWrap: "wrap", marginTop: Spacing.xs }}>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((num) => {
                  const isSelected = numTables === num;
                  return (
                    <TouchableOpacity
                      key={num}
                      activeOpacity={0.8}
                      onPress={() => setNumTables(num)}
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: Radius.lg,
                        borderWidth: 1.5,
                        borderColor: isSelected ? theme.primary : theme.border,
                        backgroundColor: isSelected ? theme.primaryLight : theme.surface,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        variant="body"
                        weight="bold"
                        style={{ color: isSelected ? theme.primary : theme.textSecondary }}
                      >
                        {num}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text variant="caption" color="textSecondary" style={{ marginTop: Spacing.xs }}>
                Configure how many active tables appear on the service floor (1 to 10).
              </Text>
            </Card>
          )}

          {/* High-Contrast Commission Card Section */}
          <Card 
            border 
            style={[
              styles.commissionCard,
              { 
                borderColor: commissionEnabled ? theme.primary : theme.border,
                backgroundColor: isDark ? "#1E293B" : "#F8FAFC"
              }
            ]}
          >
            <View row align="center" gap="sm" style={{ marginBottom: Spacing.xs }}>
              <View bg={commissionEnabled ? "primary" : "panel"} centered rounded="full" style={{ width: 32, height: 32 }}>
                <Sparkles size={16} color={commissionEnabled ? "white" : theme.textSecondary} />
              </View>
              <View flex gap="xs">
                <Text variant="body" weight="bold">Staff Sales Commissions</Text>
                <Text variant="caption" color="textSecondary">Reward operators on closed sales totals</Text>
              </View>
            </View>

            {/* Divider */}
            <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />

            <Toggle
              label="Enable Staff Commissions"
              value={commissionEnabled}
              onValueChange={(val) => {
                setCommissionEnabled(val);
                if (!val) setErrors(prev => ({ ...prev, commissionRate: "" }));
              }}
            />

            {commissionEnabled && (
              <View style={{ marginTop: Spacing.xs }} gap="xs">
                <Input
                  label="Global Commission Percentage"
                  placeholder="20"
                  value={commissionRate}
                  onChangeText={(text) => {
                    setCommissionRate(text);
                    if (errors.commissionRate) setErrors(prev => ({ ...prev, commissionRate: "" }));
                  }}
                  keyboardType="numeric"
                  error={errors.commissionRate}
                  iconRight={
                    <Text variant="body" weight="bold" color="textSecondary" style={{ marginLeft: 4 }}>
                      %
                    </Text>
                  }
                  helperText="Default payout rate assigned to registered cashiers"
                />
              </View>
            )}
          </Card>

          {/* Save Button */}
          <Button
            size="lg"
            variant="solid"
            color="primary"
            loading={isSaving}
            iconLeft={<Save size={18} color="white" />}
            label="Save Business Settings"
            onPress={handleSaveChanges}
            style={{ marginTop: Spacing.sm, borderRadius: Radius.xl, height: 48 }}
          />
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  commissionCard: {
    padding: Spacing.lg,
    borderRadius: Radius["2xl"],
    gap: Spacing.md,
    borderWidth: 1.5,
  },
});
