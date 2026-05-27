import React, { useState } from "react";
import {
  TextInput as RNTextInput,
  StyleSheet,
  TextInputProps as RNTextInputProps,
  ViewStyle,
  TextStyle,
  Platform,
  Pressable,
  Modal,
  FlatList,
  Dimensions,
} from "react-native";
import { ChevronDown } from "lucide-react-native";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius, Shadows } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface Country {
  code: string;
  flag: string;
  name: string;
}

export const COUNTRIES: Country[] = [
  { code: "+27", flag: "🇿🇦", name: "South Africa" },
  { code: "+1", flag: "🇺🇸", name: "United States" },
  { code: "+44", flag: "🇬🇧", name: "United Kingdom" },
  { code: "+61", flag: "🇦🇺", name: "Australia" },
  { code: "+1", flag: "🇨🇦", name: "Canada" },
  { code: "+353", flag: "🇮🇪", name: "Ireland" },
  { code: "+64", flag: "🇳🇿", name: "New Zealand" },
];

export interface PhoneInputProps extends Omit<RNTextInputProps, "value" | "onChangeText"> {
  label?: string;
  error?: string;
  helperText?: string;
  value: string; // Formatted/masked phone number, e.g. "071 234 5678"
  onChangeText: (formatted: string, raw: string, country: Country) => void;
  containerStyle?: ViewStyle;
}

export const PhoneInput: React.FC<PhoneInputProps> = ({
  label,
  error,
  helperText,
  value,
  onChangeText,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...rest
}) => {
  const theme = useThemeColors();
  const [focused, setFocused] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedCountry, setSelectedCountry] = useState<Country>(COUNTRIES[0]); // South Africa by default

  const handleFocus = (e: any) => {
    setFocused(true);
    if (onFocus) onFocus(e);
  };

  const handleBlur = (e: any) => {
    setFocused(false);
    if (onBlur) onBlur(e);
  };

  const formatPhoneNumber = (val: string): string => {
    // Retain only digits
    const digits = val.replace(/\D/g, "");
    
    // Mask format: XXX XXX XXXX (matching 071 234 5678)
    if (digits.length <= 3) {
      return digits;
    } else if (digits.length <= 6) {
      return `${digits.slice(0, 3)} ${digits.slice(3)}`;
    } else {
      return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 10)}`;
    }
  };

  const handleChangeText = (text: string) => {
    let cleaned = text.replace(/\D/g, "");
    
    // Deletion detection logic: If the user backspaces when the last character is a space,
    // delete the trailing space AND the digit preceding it so the cursor never gets stuck.
    if (value && text.length < value.length) {
      const lastCharOfOld = value[value.length - 1];
      if (lastCharOfOld === " ") {
        cleaned = cleaned.slice(0, -1);
      }
    }
    
    const formatted = formatPhoneNumber(cleaned);
    onChangeText(formatted, cleaned, selectedCountry);
  };

  const handleSelectCountry = (country: Country) => {
    setSelectedCountry(country);
    setModalVisible(false);
    
    // Re-propagate value with the newly selected country
    const cleaned = value.replace(/\D/g, "");
    onChangeText(value, cleaned, country);
  };

  // Border & background configuration matching standard inputs
  let borderCol: string = theme.border;
  if (error) {
    borderCol = "transparent";
  } else if (focused) {
    borderCol = theme.primary;
  }

  const wrapperStyle: ViewStyle = {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: error ? 0 : (focused ? 1.5 : 1),
    borderColor: borderCol,
    borderRadius: Radius["2xl"], // Rounded pill style
    backgroundColor: error ? theme.errorLight : theme.panel,
    paddingHorizontal: 20,
    height: 48,
    gap: Spacing.sm,
  };

  const inputStyle: TextStyle = {
    flex: 1,
    color: theme.text,
    fontSize: 15,
    paddingVertical: Spacing.sm,
    ...Platform.select({
      web: {
        outlineStyle: "none",
      } as any,
      default: {},
    }),
  };

  return (
    <View style={[{ width: "100%", gap: Spacing.xs }, containerStyle]}>
      {label && (
        <Text variant="bodySm" weight="medium" color={error ? "error" : "textSecondary"}>
          {label}
        </Text>
      )}

      <View style={wrapperStyle}>
        {/* Country Selector Trigger inside the Input */}
        <Pressable
          onPress={() => setModalVisible(true)}
          style={({ pressed }) => [
            {
              flexDirection: "row",
              alignItems: "center",
              gap: Spacing.xs,
              paddingRight: Spacing.xs,
              opacity: pressed ? 0.6 : 1,
            },
          ]}
        >
          <Text style={{ fontSize: 18 }}>{selectedCountry.flag}</Text>
          <Text variant="bodySm" weight="semibold" color="text">
            {selectedCountry.code}
          </Text>
          <ChevronDown size={14} color={theme.textSecondary} />
        </Pressable>

        {/* Elegant vertical separator */}
        <View style={{ width: 1, height: "45%", backgroundColor: theme.border }} />

        {/* Masked TextInput */}
        <RNTextInput
          style={[inputStyle, style]}
          placeholder="071 234 5678"
          placeholderTextColor={theme.textMuted}
          keyboardType="number-pad"
          value={value}
          onChangeText={handleChangeText}
          onFocus={handleFocus}
          onBlur={handleBlur}
          maxLength={12} // 10 digits + 2 spaces = 12 chars max
          {...rest}
        />
      </View>

      {error ? (
        <Text variant="caption" color="error" style={{ marginTop: 2 }}>
          {error}
        </Text>
      ) : helperText ? (
        <Text variant="caption" color="textMuted" style={{ marginTop: 2 }}>
          {helperText}
        </Text>
      ) : null}

      {/* Premium Country Picker Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setModalVisible(false)}
        >
          <View
            style={[
              styles.modalContent,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                ...Shadows.lg,
              },
            ]}
          >
            <View
              row
              align="center"
              justify="space-between"
              style={{
                paddingBottom: Spacing.md,
                borderBottomWidth: 1,
                borderBottomColor: theme.border,
                marginBottom: Spacing.sm,
              }}
            >
              <Text variant="body" weight="bold">
                Select Country
              </Text>
              <Pressable onPress={() => setModalVisible(false)}>
                <Text variant="bodySm" color="primary" weight="semibold">
                  Close
                </Text>
              </Pressable>
            </View>

            <FlatList
              data={COUNTRIES}
              keyExtractor={(item) => item.code + item.name}
              renderItem={({ item }) => {
                const isSelected = item.code === selectedCountry.code && item.name === selectedCountry.name;
                return (
                  <Pressable
                    onPress={() => handleSelectCountry(item)}
                    style={({ pressed }) => [
                      {
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingVertical: Spacing.md,
                        paddingHorizontal: Spacing.sm,
                        borderRadius: Radius.lg,
                        backgroundColor: isSelected
                          ? theme.primaryLight
                          : pressed
                          ? theme.panel
                          : "transparent",
                      },
                    ]}
                  >
                    <View row align="center" gap="sm">
                      <Text style={{ fontSize: 20 }}>{item.flag}</Text>
                      <Text
                        variant="bodySm"
                        weight={isSelected ? "semibold" : "normal"}
                        color={isSelected ? "primaryText" : "text"}
                      >
                        {item.name}
                      </Text>
                    </View>
                    <Text
                      variant="bodySm"
                      weight="bold"
                      color={isSelected ? "primaryText" : "textSecondary"}
                    >
                      {item.code}
                    </Text>
                  </Pressable>
                );
              }}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: Spacing.xl,
  },
  modalContent: {
    width: "100%",
    maxWidth: 340,
    maxHeight: Dimensions.get("window").height * 0.6,
    borderRadius: Radius["2xl"],
    borderWidth: 1,
    padding: Spacing.lg,
  },
});
