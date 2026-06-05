import React, { useState } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform, KeyboardAvoidingView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useMutation } from "convex/react";
import { X, Plus, Check, Trash2, Edit2, Camera, Play, MessageCircle, Send, Globe, ShoppingCart, Phone, Mail, MessageSquare, Music2, Hash, Users } from "lucide-react-native";

// UI System Components & Theme
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../../convex/_generated/api";
import { getChannelConfig, hexToRgba } from "../../components/ops/opsHelpers";

export default function ChannelsModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  
  // Active tenant organization context
  const { activeOrgId } = useOrganization();

  // Queries & Mutations
  const orgDetails = useQuery(
    api.organisations.get,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );
  
  const updateOrderChannels = useMutation(api.organisations.updateOrderChannels);

  // Channels management states
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelColor, setNewChannelColor] = useState("#10B981");
  const [newChannelIcon, setNewChannelIcon] = useState("whatsapp");
  const [editingChannelIndex, setEditingChannelIndex] = useState<number | null>(null);

  const resetChannelForm = () => {
    setNewChannelName("");
    setNewChannelColor("#10B981");
    setNewChannelIcon("whatsapp");
    setEditingChannelIndex(null);
  };

  const PRESET_COLORS = [
    "#10B981", // WhatsApp Green
    "#E1306C", // Instagram Pink
    "#1877F2", // Facebook Blue
    "#1DA1F2", // Twitter Blue
    "#FF0000", // YouTube Red
    "#0088CC", // Telegram Blue
    "#FF007F", // TikTok Pink
    "#8B5CF6", // Indigo/Purple
    "#F59E0B", // Amber/Orange
    "#EF4444", // Red
    "#6B7280", // Gray
  ];

  const PRESET_ICONS = [
    { key: "whatsapp", label: "WhatsApp", icon: <MessageSquare size={16} /> },
    { key: "instagram", label: "Instagram", icon: <Camera size={16} /> },
    { key: "facebook", label: "Facebook", icon: <Users size={16} /> },
    { key: "tiktok", label: "TikTok", icon: <Music2 size={16} /> },
    { key: "telegram", label: "Telegram", icon: <Send size={16} /> },
    { key: "twitter", label: "Twitter", icon: <MessageCircle size={16} /> },
    { key: "youtube", label: "YouTube", icon: <Play size={16} /> },
    { key: "globe", label: "Website", icon: <Globe size={16} /> },
    { key: "shopping-cart", label: "Shop", icon: <ShoppingCart size={16} /> },
    { key: "phone", label: "Phone", icon: <Phone size={16} /> },
    { key: "mail", label: "Email", icon: <Mail size={16} /> },
    { key: "hash", label: "Custom", icon: <Hash size={16} /> },
  ];

  if (orgDetails && orgDetails.businessType !== "retail") {
    return (
      <View flex bg="background" centered style={{ padding: Spacing.xl, gap: Spacing.md }}>
        <Text variant="h3" weight="bold">Access Denied</Text>
        <Text variant="body" color="textSecondary" style={{ textAlign: "center" }}>
          Order channels and settings are only available for retail business type.
        </Text>
        <Button 
          variant="solid"
          color="primary"
          label="Go Back" 
          onPress={() => router.back()} 
          style={{ width: 140, borderRadius: Radius.xl, height: 44, marginTop: Spacing.md }} 
        />
      </View>
    );
  }

  const channelsList = orgDetails?.orderChannels || ["whatsapp", "ecommerce", "marketplace"];
  const normalizedChannels = channelsList.map((ch: any) => {
    if (typeof ch === "object" && ch !== null && ch.name) {
      return { name: ch.name, color: ch.color, icon: ch.icon };
    }
    const def = getChannelConfig(String(ch), isDark);
    let iconKey = "hash";
    if (ch === "whatsapp") iconKey = "whatsapp";
    else if (ch === "ecommerce") iconKey = "shopping-cart";
    else if (ch === "marketplace") iconKey = "globe";
    else if (ch === "pos") iconKey = "shopping-bag";

    return {
      name: String(ch),
      color: def.color || "#8B5CF6",
      icon: iconKey,
    };
  });

  const handleAddChannel = async () => {
    const name = newChannelName.trim();
    if (!name) return;
    
    if (normalizedChannels.some((ch: any) => ch.name.toLowerCase() === name.toLowerCase())) {
      showToast("Channel already exists", "info");
      return;
    }

    const newChannelObj = {
      name,
      color: newChannelColor,
      icon: newChannelIcon,
    };

    const updatedChannels = [...normalizedChannels, newChannelObj];
    try {
      await updateOrderChannels({
        organisationId: activeOrgId as any,
        channels: updatedChannels,
      });
      showToast(`Channel "${name}" added!`, "success");
      resetChannelForm();
    } catch (e: any) {
      showToast(e.message || "Failed to add channel", "error");
    }
  };

  const handleEditChannel = (ch: any, idx: number) => {
    setNewChannelName(ch.name);
    setNewChannelColor(ch.color);
    setNewChannelIcon(ch.icon);
    setEditingChannelIndex(idx);
  };

  const handleSaveChanges = async () => {
    const name = newChannelName.trim();
    if (!name || editingChannelIndex === null) return;

    const exists = normalizedChannels.some((ch: any, idx: number) => 
      idx !== editingChannelIndex && ch.name.toLowerCase() === name.toLowerCase()
    );
    if (exists) {
      showToast("Another channel already has this name", "info");
      return;
    }

    const updated = [...normalizedChannels];
    updated[editingChannelIndex] = {
      name,
      color: newChannelColor,
      icon: newChannelIcon,
    };

    try {
      await updateOrderChannels({
        organisationId: activeOrgId as any,
        channels: updated,
      });
      showToast(`Channel "${name}" updated!`, "success");
      resetChannelForm();
    } catch (e: any) {
      showToast(e.message || "Failed to update channel", "error");
    }
  };

  const handleDeleteChannel = async (nameToDelete: string) => {
    const updated = normalizedChannels.filter((ch: any) => ch.name !== nameToDelete);
    try {
      await updateOrderChannels({
        organisationId: activeOrgId as any,
        channels: updated,
      });
      showToast(`Channel "${nameToDelete}" removed`, "success");
      if (editingChannelIndex !== null && normalizedChannels[editingChannelIndex]?.name === nameToDelete) {
        resetChannelForm();
      }
    } catch (e: any) {
      showToast(e.message || "Failed to remove channel", "error");
    }
  };

  return (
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
          <Text variant="h3" weight="bold">Order Channels</Text>
          <Text variant="caption" color="textSecondary">Manage operator order sources & styles</Text>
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

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView 
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: Spacing.lg, paddingBottom: Spacing.xl + 60, gap: Spacing.md }}
          keyboardShouldPersistTaps="handled"
        >
          {/* Teams Form Input Panel */}
          <Card border bg="surface" style={{ padding: Spacing.md, borderRadius: Radius.xl, borderColor: theme.border, gap: Spacing.md }}>
            <Input
              label="Channel Name"
              placeholder="e.g. Instagram"
              value={newChannelName}
              onChangeText={setNewChannelName}
            />

            {/* Colors Swatches Grid */}
            <View style={{ gap: 4 }}>
              <Text variant="caption" weight="bold" color="textMuted">CHANNEL COLOR</Text>
              <View row gap="sm" style={{ flexWrap: "wrap", paddingVertical: 4 }}>
                {PRESET_COLORS.map((color) => (
                  <TouchableOpacity
                    key={color}
                    activeOpacity={0.7}
                    onPress={() => setNewChannelColor(color)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      backgroundColor: color,
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: newChannelColor === color ? 3 : 0,
                      borderColor: theme.text,
                    }}
                  >
                    {newChannelColor === color && (
                      <Check size={14} color="white" />
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Icon Row (Social Media Upfront) */}
            <View style={{ gap: 4 }}>
              <Text variant="caption" weight="bold" color="textMuted">CHANNEL ICON (SOCIAL MEDIA UPFRONT)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingVertical: 4 }}>
                {PRESET_ICONS.map((item) => {
                  const isSelected = newChannelIcon === item.key;
                  return (
                    <TouchableOpacity
                      key={item.key}
                      activeOpacity={0.7}
                      onPress={() => setNewChannelIcon(item.key)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        paddingHorizontal: Spacing.md,
                        paddingVertical: Spacing.xs,
                        borderRadius: Radius.lg,
                        borderWidth: 1.5,
                        borderColor: isSelected ? newChannelColor : theme.border,
                        backgroundColor: isSelected ? hexToRgba(newChannelColor, 0.15) : theme.panel,
                        gap: Spacing.xs,
                      }}
                    >
                      {React.cloneElement(item.icon, { color: isSelected ? newChannelColor : theme.textSecondary })}
                      <Text variant="caption" weight="bold" style={{ color: isSelected ? newChannelColor : theme.textSecondary }}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Action Buttons */}
            {editingChannelIndex === null ? (
              <Button
                variant="solid"
                color="primary"
                size="md"
                iconLeft={<Plus size={16} color="white" />}
                label="Add Channel"
                disabled={!newChannelName.trim()}
                onPress={handleAddChannel}
                style={{ borderRadius: Radius.xl, height: 44, marginTop: 4 }}
              />
            ) : (
              <View row gap="sm" style={{ marginTop: 4 }}>
                <Button
                  variant="soft"
                  color="neutral"
                  size="md"
                  label="Cancel"
                  onPress={resetChannelForm}
                  style={{ flex: 1, borderRadius: Radius.xl, height: 44 }}
                />
                <Button
                  variant="solid"
                  color="primary"
                  size="md"
                  label="Save Changes"
                  disabled={!newChannelName.trim()}
                  onPress={handleSaveChanges}
                  style={{ flex: 2, borderRadius: Radius.xl, height: 44 }}
                />
              </View>
            )}
          </Card>

          {/* List Below (Teams Style) */}
          <View gap="xs" style={{ marginTop: Spacing.sm }}>
            <Text variant="caption" weight="bold" color="textMuted">ACTIVE CHANNELS</Text>
            {normalizedChannels.length === 0 ? (
              <Card border style={{ padding: Spacing.lg, alignItems: "center", justifyContent: "center", borderColor: theme.border }}>
                <Text variant="caption" color="textMuted">No channels configured</Text>
              </Card>
            ) : (
              <View gap="sm">
                {normalizedChannels.map((ch: any, idx: number) => {
                  const config = getChannelConfig(ch.name, isDark, normalizedChannels);
                  return (
                    <Card 
                      key={`${ch.name}-${idx}`} 
                      border 
                      style={{ 
                        padding: Spacing.md, 
                        borderColor: theme.border, 
                        backgroundColor: theme.surface, 
                        flexDirection: "row", 
                        alignItems: "center", 
                        justifyContent: "space-between" 
                      }}
                    >
                      <View row align="center" gap="sm">
                        <View row align="center" gap="xs" rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: config.bgColor }}>
                          {config.icon}
                          <Text variant="caption" weight="bold" style={{ fontSize: 10, color: config.textColor }}>
                            {config.label}
                          </Text>
                        </View>
                      </View>
                      <View row gap="lg" align="center">
                        <TouchableOpacity activeOpacity={0.6} onPress={() => handleEditChannel(ch, idx)}>
                          <Edit2 size={16} color={theme.textSecondary} />
                        </TouchableOpacity>
                        <TouchableOpacity activeOpacity={0.6} onPress={() => handleDeleteChannel(ch.name)}>
                          <Trash2 size={16} color={theme.error} />
                        </TouchableOpacity>
                      </View>
                    </Card>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
