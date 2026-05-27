import React, { useState } from "react";
import {
  TextInput as RNTextInput,
  TextInputProps as RNTextInputProps,
  ViewStyle,
  TextStyle,
  Platform,
} from "react-native";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface TextareaProps extends RNTextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  containerStyle?: ViewStyle;
}

export const Textarea: React.FC<TextareaProps> = ({
  label,
  error,
  helperText,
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

  // Border and focus status styles
  let borderCol: string = theme.border;
  if (error) {
    borderCol = "transparent";
  } else if (focused) {
    borderCol = theme.primary;
  }

  const wrapperStyle: ViewStyle = {
    borderWidth: error ? 0 : (focused ? 1.5 : 1),
    borderColor: borderCol,
    borderRadius: Radius["2xl"],
    backgroundColor: error ? theme.errorLight : theme.panel,
    paddingHorizontal: 20,
    paddingVertical: Spacing.sm,
    minHeight: 110,
    justifyContent: "flex-start",
  };

  const inputStyle: TextStyle = {
    flex: 1,
    color: theme.text,
    fontSize: 15,
    textAlignVertical: "top", // Android top-align
    paddingTop: Platform.OS === "ios" ? 4 : 0,
    paddingBottom: Spacing.xs,
    minHeight: 90,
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
        <RNTextInput
          style={[inputStyle, style]}
          placeholderTextColor={theme.textMuted}
          onFocus={handleFocus}
          onBlur={handleBlur}
          multiline={true}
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
    </View>
  );
};
