import React, { useState } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform, ActivityIndicator, Modal, KeyboardAvoidingView, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useMutation } from "convex/react";
import { X, UserPlus, Shield, Sparkles, Phone, User, Save, Trash2, Plus } from "lucide-react-native";

// UI System Components & Theme
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Toggle } from "@/components/ui/Toggle";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../../convex/_generated/api";

interface Member {
  memberId: string;
  userId: string;
  role: string;
  firstName: string;
  lastName: string;
  name: string;
  phone: string;
  commissionEnabled: boolean;
  commissionRate: number;
}

export default function TeamModal() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  
  // Active tenant organization context
  const { activeOrgId } = useOrganization();

  // Queries & Mutations
  const members = useQuery(
    api.organisations.listMembers,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  ) as Member[] | undefined;

  const createMember = useMutation(api.organisations.createMemberAndUser);
  const updateMember = useMutation(api.organisations.updateMember);
  const removeMember = useMutation(api.organisations.removeMember);

  // Sub-modal overlay states
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);

  // Form Fields State
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("cashier"); // "admin" | "cashier" | "member"
  const [commEnabled, setCommEnabled] = useState(false);
  const [commRate, setCommRate] = useState("20");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Reset form helper
  const resetForm = () => {
    setFirstName("");
    setLastName("");
    setPhone("");
    setRole("cashier");
    setCommEnabled(false);
    setCommRate("20");
    setErrors({});
    setEditingMember(null);
  };

  const handleOpenAdd = () => {
    resetForm();
    setEditorOpen(true);
  };

  const handleOpenEdit = (member: Member) => {
    setEditingMember(member);
    setFirstName(member.firstName);
    setLastName(member.lastName);
    setPhone(member.phone);
    setRole(member.role);
    setCommEnabled(member.commissionEnabled);
    setCommRate(String(member.commissionRate));
    setErrors({});
    setEditorOpen(true);
  };

  const handleSaveMember = async () => {
    if (!activeOrgId) {
      showToast("No active organisation selected", "error");
      return;
    }

    // Basic Validation
    const nextErrors: Record<string, string> = {};
    if (!firstName.trim()) nextErrors.firstName = "First name is required";
    if (!lastName.trim()) nextErrors.lastName = "Last name is required";
    
    // Check E.164 phone formats
    const phoneClean = phone.trim();
    if (!phoneClean) {
      nextErrors.phone = "Phone number is required";
    } else if (phoneClean.length < 9) {
      nextErrors.phone = "Invalid phone number";
    }

    let rateNum = 0;
    if (commEnabled) {
      rateNum = parseFloat(commRate);
      if (isNaN(rateNum) || rateNum < 0 || rateNum > 100) {
        nextErrors.commRate = "Must be a percentage between 0 and 100";
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      showToast("Please fix the validation errors", "error");
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      if (editingMember) {
        // Edit flow
        await updateMember({
          organisationId: activeOrgId as any,
          memberId: editingMember.memberId as any,
          role,
          commissionEnabled: commEnabled,
          commissionRate: commEnabled ? rateNum : undefined,
        });
        showToast(`Staff member ${firstName} updated successfully`, "success");
      } else {
        // Create flow
        await createMember({
          organisationId: activeOrgId as any,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phoneClean,
          role,
          commissionEnabled: commEnabled,
          commissionRate: commEnabled ? rateNum : undefined,
        });
        showToast(`Staff member ${firstName} added to roster`, "success");
      }
      setEditorOpen(false);
      resetForm();
    } catch (err: any) {
      showToast(err.message || "Failed to save staff member", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveMember = async () => {
    if (!editingMember || !activeOrgId) return;

    setIsSubmitting(true);
    try {
      await removeMember({
        organisationId: activeOrgId as any,
        memberId: editingMember.memberId as any,
      });
      showToast(`${firstName} has been removed from the roster`, "success");
      setEditorOpen(false);
      resetForm();
    } catch (err: any) {
      showToast(err.message || "Failed to remove staff member", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Helper for HSL styled role badges
  const getRoleBadgeConfig = (roleType: string) => {
    switch (roleType.toLowerCase()) {
      case "owner":
        return { bg: theme.warningLight, text: theme.warningText, label: "Owner" };
      case "admin":
        return { bg: theme.primaryLight, text: theme.primaryText, label: "Admin" };
      case "cashier":
        return { bg: theme.successLight, text: theme.successText, label: "Cashier" };
      default:
        return { bg: theme.panel, text: theme.textSecondary, label: "Member" };
    }
  };

  if (members === undefined) {
    return (
      <View flex bg="background" centered gap="md" style={{ paddingTop: insets.top }}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text variant="bodySm" color="textSecondary" weight="medium">
          Loading team roster...
        </Text>
      </View>
    );
  }

  return (
    <View flex bg="background" style={{ paddingTop: Platform.OS === "ios" ? insets.top : Spacing.md }}>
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
          <Text variant="h3" weight="bold">Team Manager</Text>
          <Text variant="caption" color="textSecondary">Manage terminal operators & roster permissions</Text>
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

      {/* Main Roster List */}
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: Spacing.lg, paddingBottom: Spacing.xl + 60, gap: Spacing.md }}
      >
        {members.length === 0 ? (
          <View centered gap="sm" style={{ paddingVertical: Spacing.xl * 2 }}>
            <View bg="panel" centered rounded="full" style={{ width: 64, height: 64 }}>
              <User size={32} color={theme.textMuted} />
            </View>
            <Text variant="body" weight="bold" color="textSecondary">No staff members found</Text>
            <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
              Invite or add operators to start logging cashier checkouts.
            </Text>
          </View>
        ) : (
          members.map((member) => {
            const roleConfig = getRoleBadgeConfig(member.role);
            const memberFullName = `${member.firstName} ${member.lastName}`.trim() || member.name;

            return (
              <TouchableOpacity
                key={member.memberId}
                activeOpacity={0.8}
                onPress={() => handleOpenEdit(member)}
              >
                <Card 
                  border 
                  style={[
                    styles.rosterCard, 
                    { 
                      borderColor: theme.border, 
                      backgroundColor: theme.surface 
                    }
                  ]}
                >
                  <View row align="center" gap="md" style={{ width: "100%" }}>
                    <Avatar name={memberFullName} size="md" />
                    
                    <View flex gap="xs">
                      <View row align="center" justify="space-between">
                        <Text variant="body" weight="bold" color="text">
                          {memberFullName}
                        </Text>
                        
                        <View 
                          rounded="full" 
                          paddingX="sm" 
                          paddingY="xs"
                          style={{ backgroundColor: roleConfig.bg }}
                        >
                          <Text variant="caption" weight="bold" style={{ color: roleConfig.text, fontSize: 10 }}>
                            {roleConfig.label}
                          </Text>
                        </View>
                      </View>

                      <View row align="center" justify="space-between" style={{ marginTop: 2 }}>
                        <View row align="center" gap="xs">
                          <Phone size={10} color={theme.textMuted} />
                          <Text variant="caption" color="textSecondary">
                            {member.phone || "No phone"}
                          </Text>
                        </View>

                        {member.commissionEnabled && (
                          <View 
                            row 
                            align="center" 
                            gap="xs" 
                            bg="warningLight" 
                            rounded="full" 
                            paddingX="sm"
                            style={{ height: 16 }}
                          >
                            <Sparkles size={8} color={theme.warningText} />
                            <Text variant="caption" weight="bold" style={{ color: theme.warningText, fontSize: 8 }}>
                              {member.commissionRate}% COMM
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>
                  </View>
                </Card>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Floating Action Button (FAB) for adding staff */}
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={handleOpenAdd}
        style={[styles.fab, { backgroundColor: theme.primary, shadowColor: theme.primary }]}
      >
        <Plus size={24} color="white" strokeWidth={3} />
      </TouchableOpacity>

      {/* Add / Edit Staff Overlay Modal Sheet */}
      <Modal
        visible={editorOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setEditorOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.backdrop} onPress={() => setEditorOpen(false)} />
          
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.keyboardView}
          >
            <View 
              style={[
                styles.modalContent, 
                { 
                  backgroundColor: theme.background, 
                  borderTopColor: theme.border,
                  borderTopWidth: 1 
                }
              ]}
            >
              {/* Overlay Header */}
              <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md }}>
                <View>
                  <Text variant="body" weight="bold">
                    {editingMember ? "Modify Staff Details" : "Add Team Member"}
                  </Text>
                  <Text variant="caption" color="textSecondary">
                    {editingMember ? "Update operator commissions & roles" : "Provision a new terminal cashier account"}
                  </Text>
                </View>
                <TouchableOpacity 
                  activeOpacity={0.7}
                  onPress={() => setEditorOpen(false)}
                  style={{ 
                    backgroundColor: theme.panel, 
                    width: 32, 
                    height: 32, 
                    borderRadius: Radius.full, 
                    alignItems: "center", 
                    justifyContent: "center",
                    borderWidth: 1,
                    borderColor: theme.border
                  }}
                >
                  <X size={16} color={theme.text} />
                </TouchableOpacity>
              </View>

              <ScrollView 
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.lg }}
                keyboardShouldPersistTaps="handled"
              >
                {/* Name fields */}
                <View row gap="sm" style={{ width: "100%" }}>
                  <Input
                    label="First Name"
                    placeholder="e.g. Lerato"
                    value={firstName}
                    onChangeText={(val) => {
                      setFirstName(val);
                      if (errors.firstName) setErrors(prev => ({ ...prev, firstName: "" }));
                    }}
                    error={errors.firstName}
                    editable={!editingMember} // Placeholder provisioning locks metadata in editing mode
                    containerStyle={{ flex: 1 }}
                  />
                  <Input
                    label="Last Name"
                    placeholder="e.g. Ndlovu"
                    value={lastName}
                    onChangeText={(val) => {
                      setLastName(val);
                      if (errors.lastName) setErrors(prev => ({ ...prev, lastName: "" }));
                    }}
                    error={errors.lastName}
                    editable={!editingMember}
                    containerStyle={{ flex: 1 }}
                  />
                </View>

                {/* Contact phone */}
                <Input
                  label="Contact Phone Number"
                  placeholder="e.g. +27 71 234 5678"
                  value={phone}
                  onChangeText={(val) => {
                    setPhone(val);
                    if (errors.phone) setErrors(prev => ({ ...prev, phone: "" }));
                  }}
                  error={errors.phone}
                  editable={!editingMember}
                  keyboardType="phone-pad"
                  iconLeft={<Phone size={14} color={theme.textMuted} />}
                  helperText="Required E.164 South African format (+27)"
                />

                {/* Role segmented chips */}
                <View gap="xs">
                  <Text variant="bodySm" weight="medium" color="textSecondary">Roster Access Permission</Text>
                  <View row gap="sm" style={{ marginTop: 4 }}>
                    {["admin", "cashier", "member"].map((r) => {
                      const isRoleSelected = role === r;
                      return (
                        <TouchableOpacity
                          key={r}
                          activeOpacity={0.8}
                          onPress={() => setRole(r)}
                          disabled={editingMember?.role === "owner"} // Cannot change owner role
                          style={[
                            styles.roleChip,
                            {
                              backgroundColor: isRoleSelected ? theme.primary : theme.panel,
                              borderColor: isRoleSelected ? theme.primary : theme.border,
                            }
                          ]}
                        >
                          <Text 
                            variant="caption" 
                            weight="bold" 
                            style={{ 
                              color: isRoleSelected ? "white" : theme.text,
                              textTransform: "uppercase" 
                            }}
                          >
                            {r}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Individual Staff Commission override section */}
                <Card 
                  border 
                  style={[
                    styles.commissionCard,
                    { 
                      borderColor: commEnabled ? theme.primary : theme.border,
                      backgroundColor: isDark ? "#1E293B" : "#F8FAFC"
                    }
                  ]}
                >
                  <View row align="center" gap="sm">
                    <Sparkles size={16} color={commEnabled ? theme.warningText : theme.textSecondary} />
                    <Text variant="bodySm" weight="bold">Individual Commission Override</Text>
                  </View>

                  <Toggle
                    label="Active Commission Override"
                    value={commEnabled}
                    onValueChange={(val) => {
                      setCommEnabled(val);
                      if (!val) setErrors(prev => ({ ...prev, commRate: "" }));
                    }}
                  />

                  {commEnabled && (
                    <View style={{ marginTop: Spacing.xs }}>
                      <Input
                        label="Individual Commission Rate %"
                        placeholder="25"
                        value={commRate}
                        onChangeText={(val) => {
                          setCommRate(val);
                          if (errors.commRate) setErrors(prev => ({ ...prev, commRate: "" }));
                        }}
                        error={errors.commRate}
                        keyboardType="numeric"
                        iconLeft={<Text variant="caption" weight="bold" color="textSecondary">R</Text>}
                        iconRight={<Text variant="caption" weight="bold" color="textSecondary">%</Text>}
                        helperText="Overrides the business-wide global rate"
                      />
                    </View>
                  )}
                </Card>

                {/* Actions button blocks */}
                <View gap="sm" style={{ marginTop: Spacing.md }}>
                  <Button
                    size="lg"
                    variant="solid"
                    color="primary"
                    loading={isSubmitting}
                    iconLeft={<Save size={18} color="white" />}
                    label={editingMember ? "Save Staff Parameters" : "Provision Staff Account"}
                    onPress={handleSaveMember}
                    style={{ borderRadius: Radius.xl, height: 48 }}
                  />

                  {editingMember && editingMember.role !== "owner" && (
                    <Button
                      size="lg"
                      variant="soft"
                      color="error"
                      loading={isSubmitting}
                      iconLeft={<Trash2 size={18} color={theme.error} />}
                      label="Remove Staff from Roster"
                      onPress={handleRemoveMember}
                      style={{ borderRadius: Radius.xl, height: 48 }}
                    />
                  )}
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  rosterCard: {
    padding: Spacing.md,
    borderRadius: Radius["2xl"],
    shadowColor: "#000000",
    shadowOpacity: 0.02,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  fab: {
    position: "absolute",
    bottom: Spacing.xl,
    right: Spacing.xl,
    width: 56,
    height: 56,
    borderRadius: Radius.full,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
    zIndex: 10,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  keyboardView: {
    width: "100%",
  },
  modalContent: {
    width: "100%",
    borderTopLeftRadius: Radius["2xl"],
    borderTopRightRadius: Radius["2xl"],
    padding: Spacing.lg,
    maxHeight: "90%",
  },
  roleChip: {
    flex: 1,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.xl,
    borderWidth: 1.5,
    alignItems: "center",
  },
  commissionCard: {
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1.5,
    gap: Spacing.sm,
  },
});
