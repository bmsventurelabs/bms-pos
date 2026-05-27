import React from "react";
import { Pressable, StyleSheet, ViewStyle } from "react-native";
import { Info, CheckCircle2, AlertTriangle, XCircle, X } from "lucide-react-native";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface AlertProps {
  type?: "info" | "success" | "warning" | "error";
  title: string;
  description?: string;
  onClose?: () => void;
  containerStyle?: ViewStyle;
}

export const Alert: React.FC<AlertProps> = ({
  type = "info",
  title,
  description,
  onClose,
  containerStyle,
}) => {
  const theme = useThemeColors();

  // Mapping theme properties based on status type
  const config = {
    info: {
      bg: theme.primaryLight,
      color: theme.primary,
      textColor: theme.primaryText,
      icon: <Info size={18} color={theme.primary} />,
    },
    success: {
      bg: theme.successLight,
      color: theme.success,
      textColor: theme.successText,
      icon: <CheckCircle2 size={18} color={theme.success} />,
    },
    warning: {
      bg: theme.warningLight,
      color: theme.warning,
      textColor: theme.warningText,
      icon: <AlertTriangle size={18} color={theme.warning} />,
    },
    error: {
      bg: theme.errorLight,
      color: theme.error,
      textColor: theme.errorText,
      icon: <XCircle size={18} color={theme.error} />,
    },
  }[type];

  return (
    <View
      row
      align="flex-start"
      style={[
        styles.container,
        {
          backgroundColor: config.bg,
          borderRadius: Radius.xl,
        },
        containerStyle,
      ]}
    >
      {/* Icon block */}
      <View style={styles.iconWrapper}>{config.icon}</View>

      {/* Text block */}
      <View gap="xs" style={styles.textContainer}>
        <Text variant="bodySm" weight="bold" style={{ color: config.textColor }}>
          {title}
        </Text>
        {description && (
          <Text variant="caption" style={{ color: config.textColor, opacity: 0.85 }}>
            {description}
          </Text>
        )}
      </View>

      {/* Dismiss trigger */}
      {onClose && (
        <Pressable
          onPress={onClose}
          style={({ pressed }) => [
            styles.closeButton,
            pressed && { opacity: 0.6 },
          ]}
        >
          <X size={15} color={config.color} />
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    width: "100%",
    gap: Spacing.sm,
  },
  iconWrapper: {
    marginTop: 1.5,
  },
  textContainer: {
    flex: 1,
  },
  closeButton: {
    padding: 2,
    marginLeft: Spacing.xs,
  },
});
