import React from "react";
import { TouchableOpacity } from "react-native";
import { Plus, RefreshCw, Settings } from "lucide-react-native";
import { router } from "expo-router";
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";

interface OpsHeaderProps {
  businessType: string;
  isOnline: boolean;
  onRefresh: () => void;
  onAddVehicle?: () => void;
  onNewOrder?: () => void;
}

export function OpsHeader({ businessType, isOnline, onRefresh, onAddVehicle, onNewOrder }: OpsHeaderProps) {
  const theme = useThemeColors();

  const title = businessType === "car wash" ? "Car Wash Board"
    : businessType === "salon" ? "Salon Scheduler"
    : businessType === "restaurant" ? "Dining Floor"
    : "Online Orders";

  return (
    <View row align="center" justify="space-between" paddingX="lg" paddingY="md" border="bottom" style={{ height: 60, borderBottomColor: theme.border }}>
      <View row align="center" gap="sm">
        <Text variant="body" weight="bold">{title}</Text>
        {!isOnline && (
          <View bg="warningLight" paddingX="sm" paddingY="xs" rounded="full" style={{ borderWidth: 1, borderColor: theme.warning }}>
            <Text variant="caption" weight="bold" color="warningText" style={{ fontSize: 9 }}>Offline Mode ⚠️</Text>
          </View>
        )}
      </View>
      <View row align="center" gap="sm">
        {businessType === "car wash" && onAddVehicle && (
          <Button variant="solid" size="sm" iconLeft={<Plus size={14} color="white" />} label="Add Vehicle" onPress={onAddVehicle} style={{ borderRadius: Radius.xl }} />
        )}
        {businessType === "retail" && onNewOrder && (
          <Button variant="solid" size="sm" iconLeft={<Plus size={14} color="white" />} label="New Order" onPress={onNewOrder} style={{ borderRadius: Radius.xl }} />
        )}
        <TouchableOpacity onPress={onRefresh} style={{ backgroundColor: theme.primaryLight, width: 34, height: 34, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.primary }}>
          <RefreshCw size={16} color={theme.primary} />
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.7} onPress={() => router.push("/settings" as any)} style={{ backgroundColor: theme.black, width: 34, height: 34, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.black }}>
          <Settings size={18} color={theme.white} />
        </TouchableOpacity>
      </View>
    </View>
  );
}
