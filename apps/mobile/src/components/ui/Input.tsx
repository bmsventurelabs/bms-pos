import React, { useState } from "react";
import {
  TextInput as RNTextInput,
  StyleSheet,
  TextInputProps as RNTextInputProps,
  ViewStyle,
  TextStyle,
  NativeSyntheticEvent,
  TargetedEvent,
  Platform,
} from "react-native";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface InputProps extends RNTextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  containerStyle?: ViewStyle;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  helperText,
  iconLeft,
  iconRight,
  containerStyle,
  style,
  onFocus,
  onBlur,
  ...rest
}) => {
  const theme = useThemeColors();
  const [focused, setFocused] = useState(false);

  const handleFocus = (e: any) => {
    setFocused(true);
    if (onFocus) onFocus(e);
  };

  const handleBlur = (e: any) => {
    setFocused(false);
    if (onBlur) onBlur(e);
  };

  // Border and focus status styles with explicit string type
  let borderCol: string = theme.border;
  if (error) {
    borderCol = "transparent";
  } else if (focused) {
    borderCol = theme.primary;
  }

  const wrapperStyle: ViewStyle = {
    flexDirection: "row",
    alignItems: rest.multiline ? "flex-start" : "center",
    borderWidth: error ? 0 : (focused ? 1.5 : 1),
    borderColor: borderCol,
    borderRadius: Radius["2xl"], // Highly rounded startup inputs
    backgroundColor: error ? theme.errorLight : theme.panel, // Clean light red or light grey background
    paddingHorizontal: 20,
    height: rest.multiline ? undefined : 48,
    minHeight: rest.multiline ? 80 : undefined,
    paddingVertical: rest.multiline ? Spacing.sm : 0,
    gap: Spacing.sm,
  };

  const inputStyle: TextStyle = {
    flex: 1,
    color: theme.text,
    fontSize: 15,
    paddingVertical: rest.multiline ? 0 : Spacing.sm,
    textAlignVertical: rest.multiline ? "top" : "center",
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
        {iconLeft && iconLeft}
        <RNTextInput
          style={[inputStyle, style]}
          placeholderTextColor={theme.textMuted}
          onFocus={handleFocus}
          onBlur={handleBlur}
          {...rest}
        />
        {iconRight && iconRight}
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
    </View>
  );
};
