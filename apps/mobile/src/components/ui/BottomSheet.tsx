import React, { useRef, useEffect, useMemo, useCallback } from "react";
import { StyleSheet, ViewStyle, Platform, Modal, Pressable } from "react-native";
import { useThemeColors } from "./theme-provider";
import { Radius, Spacing, Shadows } from "./theme";
import { View } from "./View";
import { useBottomSheetContext } from "../../context/BottomSheetContext";

// Dynamically import @gorhom/bottom-sheet components only on Native systems to prevent Web warnings/crashes
let GorhomBottomSheet: any = null;
let BottomSheetView: any = null;
let BottomSheetBackdrop: any = null;

if (Platform.OS !== "web") {
  try {
    const g = require("@gorhom/bottom-sheet");
    GorhomBottomSheet = g.default;
    BottomSheetView = g.BottomSheetView;
    BottomSheetBackdrop = g.BottomSheetBackdrop;
  } catch (e) {
    console.error("Failed to load @gorhom/bottom-sheet natively:", e);
  }
}

export interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  snapPoints?: (string | number)[];
  children: React.ReactNode;
  containerStyle?: ViewStyle;
  portal?: boolean;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  isOpen,
  onClose,
  snapPoints,
  children,
  containerStyle,
  portal,
}) => {
  const theme = useThemeColors();
  const sheetRef = useRef<any>(null);
  const { setSheetOpen } = useBottomSheetContext();
  const sheetId = useRef(Math.random().toString(36).substring(7)).current;

  // Track bottom sheet state globally to hide bottom navigation
  useEffect(() => {
    setSheetOpen(sheetId, isOpen);
    return () => {
      setSheetOpen(sheetId, false);
    };
  }, [isOpen, sheetId, setSheetOpen]);

  // Setup default snap points if none provided
  const finalSnapPoints = useMemo(() => snapPoints || ["25%", "50%", "85%"], [snapPoints]);
  const targetIndex = useMemo(() => finalSnapPoints.length > 1 ? 1 : 0, [finalSnapPoints]);

  // Sync open state with Gorhom bottom sheet on native platforms
  useEffect(() => {
    if (Platform.OS !== "web" && sheetRef.current) {
      if (isOpen) {
        sheetRef.current.snapToIndex(targetIndex);
      } else {
        sheetRef.current.close();
      }
    }
  }, [isOpen, targetIndex]);

  const handleSheetChanges = useCallback(
    (index: number) => {
      if (index === -1) {
        onClose();
      }
    },
    [onClose]
  );

  // Premium darkened backdrop layout for native sheets
  const renderBackdrop = useCallback(
    (props: any) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
        opacity={0.4}
        pressBehavior="close"
      />
    ),
    []
  );

  const ContentContainer = BottomSheetView || View;

  // Portal mode: render Gorhom inside an OS-level Modal to avoid nesting constraints
  if (portal && Platform.OS !== "web") {
    return (
      <Modal visible={isOpen} transparent animationType="none" onRequestClose={onClose}>
        <GorhomBottomSheet
          ref={sheetRef}
          index={isOpen ? targetIndex : -1}
          snapPoints={finalSnapPoints}
          onChange={handleSheetChanges}
          enablePanDownToClose
          backdropComponent={renderBackdrop}
          keyboardBehavior="interactive"
          keyboardBlurBehavior="restore"
          backgroundStyle={[
            styles.sheetBackground,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
          handleIndicatorStyle={{
            backgroundColor: theme.textMuted,
            width: 36,
            height: 4.5,
          }}
        >
          <ContentContainer
            style={[
              styles.contentContainer,
              {
                backgroundColor: theme.surface,
              },
              containerStyle,
            ]}
          >
            {children}
          </ContentContainer>
        </GorhomBottomSheet>
      </Modal>
    );
  }

  // 🌐 1. Elegant Web Fallback (ZERO pointerEvents warnings or Gorhom crashes)
  if (Platform.OS === "web") {
    return (
      <Modal
        visible={isOpen}
        transparent
        animationType="slide"
        onRequestClose={onClose}
      >
        <Pressable style={styles.webOverlay} onPress={onClose}>
          {/* Prevent clicks on the sheet from bubbling up and closing it */}
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={[
              styles.webContent,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                ...Shadows.lg,
              },
              containerStyle,
            ]}
          >
            {/* Soft grab-handle element */}
            <View style={styles.webHandleContainer}>
              <View style={[styles.webHandle, { backgroundColor: theme.textMuted }]} />
            </View>

            {children}
          </Pressable>
        </Pressable>
      </Modal>
    );
  }

  // 📱 2. High-Performance Native Gorhom Bottom Sheet
  return (
    <GorhomBottomSheet
      ref={sheetRef}
      index={isOpen ? targetIndex : -1}
      snapPoints={finalSnapPoints}
      onChange={handleSheetChanges}
      enablePanDownToClose
      backdropComponent={renderBackdrop}
      keyboardBehavior="interactive"
      keyboardBlurBehavior="restore"
      backgroundStyle={[
        styles.sheetBackground,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
      ]}
      handleIndicatorStyle={{
        backgroundColor: theme.textMuted,
        width: 36,
        height: 4.5,
      }}
    >
      <ContentContainer
        style={[
          styles.contentContainer,
          {
            backgroundColor: theme.surface,
          },
          containerStyle,
        ]}
      >
        {children}
      </ContentContainer>
    </GorhomBottomSheet>
  );
};

const styles = StyleSheet.create({
  sheetBackground: {
    borderTopLeftRadius: Radius["2xl"],
    borderTopRightRadius: Radius["2xl"],
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  contentContainer: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xs,
    paddingBottom: Platform.OS === "ios" ? Spacing.lg : Spacing.md,
  },
  // Web Fallback Layout Styles
  webOverlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
    justifyContent: "flex-end",
    alignItems: "center",
  },
  webContent: {
    width: "100%",
    maxWidth: 500,
    borderTopLeftRadius: Radius["2xl"],
    borderTopRightRadius: Radius["2xl"],
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xs,
    paddingBottom: Platform.OS === "ios" ? Spacing.lg : Spacing.md,
  },
  webHandleContainer: {
    alignItems: "center",
    paddingVertical: Spacing.sm,
  },
  webHandle: {
    width: 36,
    height: 4.5,
    borderRadius: Radius.full,
  },
});
