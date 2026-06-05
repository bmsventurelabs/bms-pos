import React from "react";
import { View as RNView, StyleSheet, TouchableOpacity } from "react-native";
import { useThemeColors } from "./theme-provider";
import { Spacing, Radius } from "./theme";
import { View } from "./View";
import { Text } from "./Text";

export interface StepProgressProps {
  steps: string[];
  currentStep: number; // 0-indexed
  onStepPress?: (stepIndex: number) => void;
}

export const StepProgress: React.FC<StepProgressProps> = ({
  steps,
  currentStep,
  onStepPress,
}) => {
  const theme = useThemeColors();
  const n = steps.length;
  
  if (n === 0) return null;

  // Calculate mathematically exact positions for the connector lines
  const leftPercent = 100 / (2 * n);
  const totalWidthPercent = (100 * (n - 1)) / n;
  const activeWidthPercent = n > 1 
    ? (totalWidthPercent * Math.min(currentStep, n - 1)) / (n - 1) 
    : 0;

  return (
    <View style={styles.container}>
      <RNView style={styles.stepsWrapper}>
        {/* Background connector line */}
        {n > 1 && (
          <RNView
            style={[
              styles.connectorLine,
              {
                backgroundColor: theme.border,
                left: `${leftPercent}%`,
                width: `${totalWidthPercent}%`,
              },
            ]}
          />
        )}
        
        {/* Foreground active connector line */}
        {n > 1 && (
          <RNView
            style={[
              styles.connectorLine,
              {
                backgroundColor: theme.primary,
                left: `${leftPercent}%`,
                width: `${activeWidthPercent}%`,
              },
            ]}
          />
        )}

        <View row style={styles.stepsRow}>
          {steps.map((label, index) => {
            const isCompleted = index < currentStep;
            const isActive = index === currentStep;

            return (
              <TouchableOpacity
                key={label}
                activeOpacity={onStepPress ? 0.7 : 1}
                onPress={() => onStepPress && onStepPress(index)}
                disabled={!onStepPress}
                style={styles.stepItem}
              >
                {/* Circle container */}
                <View
                  centered
                  style={[
                    styles.circle,
                    {
                      borderColor: isActive || isCompleted ? theme.primary : theme.border,
                      backgroundColor: isCompleted
                        ? theme.primary
                        : isActive
                        ? theme.primaryLight
                        : theme.surface,
                    },
                  ]}
                >
                  <Text
                    variant="caption"
                    weight="bold"
                    color={isCompleted ? "white" : isActive ? "primaryText" : "textMuted"}
                    style={{ fontSize: 10, lineHeight: 14 }}
                  >
                    {index + 1}
                  </Text>
                </View>

                {/* Label */}
                <Text
                  variant="caption"
                  weight={isActive ? "bold" : "semibold"}
                  color={isActive ? "text" : "textMuted"}
                  style={styles.label}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </RNView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: "100%",
    paddingTop: Spacing.xs,
    paddingBottom: 0,
  },
  stepsWrapper: {
    position: "relative",
    width: "100%",
  },
  connectorLine: {
    position: "absolute",
    height: 2.5,
    borderRadius: 2,
    // Center vertically with the 24px circle (circle is 24px high, line height is 2.5px, so top = 12 - 1.25 = 10.75px)
    top: 10.75,
    zIndex: 1,
  },
  stepsRow: {
    width: "100%",
    zIndex: 2,
  },
  stepItem: {
    alignItems: "center",
    flex: 1,
  },
  circle: {
    width: 24,
    height: 24,
    borderRadius: Radius.full,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  label: {
    fontSize: 9,
    marginTop: 4,
    textAlign: "center",
  },
});
