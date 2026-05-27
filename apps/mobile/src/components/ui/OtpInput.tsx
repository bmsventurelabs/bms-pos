import React, { useState, useRef, useEffect } from "react";
import {
  TextInput as RNTextInput,
  StyleSheet,
  ViewStyle,
  TextStyle,
  Pressable,
  Animated,
  Platform,
} from "react-native";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface OtpInputProps {
  length?: number;
  value: string;
  onChangeText: (code: string) => void;
  onComplete?: (code: string) => void;
  error?: string;
  helperText?: string;
  label?: string;
  containerStyle?: ViewStyle;
}

export const OtpInput: React.FC<OtpInputProps> = ({
  length = 6,
  value,
  onChangeText,
  onComplete,
  error,
  helperText,
  label,
  containerStyle,
}) => {
  const theme = useThemeColors();
  const inputRef = useRef<RNTextInput>(null);
  const [isFocused, setIsFocused] = useState(false);

  // Animated value for cursor blinking
  const cursorOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let animation: Animated.CompositeAnimation | null = null;
    
    if (isFocused && value.length < length) {
      // Loop a smooth opacity fade in/out for the cursor
      animation = Animated.loop(
        Animated.sequence([
          Animated.timing(cursorOpacity, {
            toValue: 0.1,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(cursorOpacity, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          }),
        ])
      );
      animation.start();
    } else {
      cursorOpacity.setValue(0);
    }

    return () => {
      animation?.stop();
    };
  }, [isFocused, value, length]);

  const handlePress = () => {
    inputRef.current?.focus();
  };

  const handleTextChange = (text: string) => {
    const cleaned = text.replace(/\D/g, "");
    if (cleaned.length <= length) {
      onChangeText(cleaned);
      if (cleaned.length === length && onComplete) {
        onComplete(cleaned);
      }
    }
  };

  // Adaptive dimensions based on length to maintain aesthetic proportions
  const cellWidth = length === 4 ? 56 : 46;
  const cellHeight = length === 4 ? 58 : 48;

  return (
    <View style={[{ width: "100%", gap: Spacing.xs }, containerStyle]}>
      {label && (
        <Text variant="bodySm" weight="medium" color={error ? "error" : "textSecondary"}>
          {label}
        </Text>
      )}

      {/* Main Pressable target that activates the hidden text input */}
      <Pressable onPress={handlePress} style={styles.otpWrapper}>
        <View row justify="flex-start" style={{ gap: 10 }} pointerEvents="none">
          {Array.from({ length }).map((_, index) => {
            const digit = value[index] || "";
            const isCellFocused = isFocused && index === value.length;
            const hasValue = digit !== "";

            const cellStyle: ViewStyle = {
              width: cellWidth,
              height: cellHeight,
              borderWidth: isCellFocused ? 2 : 1,
              borderColor: error
                ? theme.error
                : isCellFocused
                ? theme.primary
                : theme.border,
              borderRadius: Radius.xl,
              backgroundColor: error
                ? theme.errorLight
                : isCellFocused
                ? theme.primaryLight
                : theme.panel,
              justifyContent: "center",
              alignItems: "center",
              position: "relative",
            };

            const textStyle: TextStyle = {
              fontSize: 20,
              fontWeight: "700",
              color: theme.text,
              textAlign: "center",
            };

            return (
              <View key={index} style={cellStyle}>
                <Text style={textStyle}>{digit}</Text>
                
                {/* Visual Blinking Cursor Insertion Point */}
                {isCellFocused && (
                  <Animated.View
                    style={[
                      styles.cursor,
                      {
                        backgroundColor: theme.primary,
                        opacity: cursorOpacity,
                      },
                    ]}
                  />
                )}
              </View>
            );
          })}
        </View>
      </Pressable>

      {/* Real Single Hidden TextInput */}
      <RNTextInput
        ref={inputRef}
        value={value}
        onChangeText={handleTextChange}
        keyboardType="number-pad"
        maxLength={length}
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
        style={styles.hiddenInput}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        underlineColorAndroid="transparent"
        caretHidden
        autoFocus
      />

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

const styles = StyleSheet.create({
  otpWrapper: {
    paddingVertical: Spacing.xs,
    width: "100%",
  },
  hiddenInput: {
    position: "absolute",
    width: 1,
    height: 1,
    opacity: 0,
    left: -9999,
  },
  cursor: {
    position: "absolute",
    width: 2,
    height: 20,
    borderRadius: 1,
  },
});

