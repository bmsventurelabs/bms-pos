import React, { useState, useEffect } from "react";
import { Modal, ScrollView, TouchableOpacity, StyleSheet, Platform, KeyboardAvoidingView } from "react-native";
import { X, User, Save } from "lucide-react-native";
import { View } from "./ui/View";
import { Text } from "./ui/Text";
import { Card } from "./ui/Card";
import { Input } from "./ui/Input";
import { Button } from "./ui/Button";
import { PhoneInput, Country, COUNTRIES } from "./ui/PhoneInput";
import { Spacing, Radius } from "./ui/theme";
import { useThemeColors } from "./ui/theme-provider";

export interface RegisterCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (name: string, phoneClean: string | undefined) => Promise<void>;
  isSubmitting: boolean;
}

export const RegisterCustomerModal: React.FC<RegisterCustomerModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting,
}) => {
  const theme = useThemeColors();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [rawPhone, setRawPhone] = useState("");
  const [selectedCountry, setSelectedCountry] = useState<Country>(COUNTRIES[0]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      setName("");
      setPhone("");
      setRawPhone("");
      setSelectedCountry(COUNTRIES[0]);
      setErrors({});
    }
  }, [isOpen]);

  const handleRegister = async () => {
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) {
      nextErrors.name = "Customer name is required";
    }

    if (rawPhone.trim() && rawPhone.trim().length < 9) {
      nextErrors.phone = "Invalid phone number";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    
    const cleanRawPhone = rawPhone.trim();
    const phoneClean = cleanRawPhone
      ? (cleanRawPhone.startsWith("0")
          ? `${selectedCountry.code}${cleanRawPhone.slice(1)}`
          : `${selectedCountry.code}${cleanRawPhone}`)
      : undefined;

    await onSubmit(name.trim(), phoneClean);
  };

  return (
    <Modal
      visible={isOpen}
      animationType="fade"
      transparent={true}
      onRequestClose={onClose}
    >
      <View flex style={{ flex: 1, backgroundColor: "rgba(0, 0, 0, 0.6)", justifyContent: "flex-start", alignItems: "center", padding: Spacing.lg, paddingTop: Platform.OS === "ios" ? 120 : 80 }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ width: "100%", maxWidth: 420 }}
        >
          <View style={{ backgroundColor: theme.surface, borderRadius: Radius.xl, padding: Spacing.lg, borderWidth: 1, borderColor: theme.border, gap: Spacing.md, shadowColor: "#000000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 5 }}>
            <View row align="center" justify="space-between" style={{ borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
              <View style={{ flex: 1, marginRight: Spacing.sm }}>
                <Text variant="body" weight="bold">Register Customer</Text>
                <Text variant="caption" color="textSecondary">Create a new customer profile for checkout & credit</Text>
              </View>
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={onClose}
                style={{ 
                  backgroundColor: theme.panel, 
                  width: 28, 
                  height: 28, 
                  borderRadius: Radius.full, 
                  alignItems: "center", 
                  justifyContent: "center",
                  borderWidth: 1,
                  borderColor: theme.border
                }}
              >
                <X size={14} color={theme.text} />
              </TouchableOpacity>
            </View>
            
            <ScrollView 
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: Spacing.md, paddingTop: Spacing.xs }}
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 320 }}
            >
              <Input
                label="Customer Full Name"
                placeholder="e.g. Jack Ndlovu"
                value={name}
                onChangeText={(val) => {
                  setName(val);
                  if (errors.name) setErrors(prev => ({ ...prev, name: "" }));
                }}
                error={errors.name}
                iconLeft={<User size={14} color={theme.textMuted} />}
                autoFocus={true}
              />

              <PhoneInput
                label="Phone Number (Optional)"
                value={phone}
                onChangeText={(formatted, raw, country) => {
                  setPhone(formatted);
                  setRawPhone(raw);
                  setSelectedCountry(country);
                  if (errors.phone) setErrors(prev => ({ ...prev, phone: "" }));
                }}
                error={errors.phone}
              />

              <Button
                size="lg"
                variant="solid"
                color="primary"
                loading={isSubmitting}
                iconLeft={<Save size={18} color="white" />}
                label="Provision Customer Profile"
                onPress={handleRegister}
                style={{ borderRadius: Radius.xl, height: 48, marginTop: Spacing.sm }}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
};
