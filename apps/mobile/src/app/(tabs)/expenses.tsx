import React, { useState, useMemo } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Modal, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { Coins, RefreshCw, Settings, Plus, Search, Trash2, Clock, Calendar, Check, Tag, ChevronDown, Sparkles, X } from "lucide-react-native";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius, Shadows } from "@/components/ui/theme";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useSync } from "@/context/SyncContext";
import { useConnection } from "@/context/ConnectionContext";
import { useOrganization } from "@/context/OrganizationContext";
import { formatCurrency } from "@/lib/formatters";
import { api } from "../../../../../convex/_generated/api";

export default function ExpensesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();

  const { activeOrgId } = useOrganization();
  const { isOnline } = useConnection();
  const { offlineQueue, offlineOpsQueue, triggerManualSync, addOfflineOpToQueue } = useSync();
  
  const pendingCount = (offlineQueue?.length || 0) + (offlineOpsQueue?.length || 0);

  // Load offline-first queries
  const { data: expensesList } = useOfflineQuery<any[]>(
    api.expenses.listExpenses,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:expenses:${activeOrgId}`
  );

  const { data: categoriesList } = useOfflineQuery<any[]>(
    api.expenses.listCategories,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:expense_categories:${activeOrgId}`
  );

  // Mutations
  const { mutate: createCategory } = useOfflineMutation(api.expenses.createCategory, {
    offlineOp: { type: "category_create", mutationName: "api.expenses.createCategory" },
    onOfflineQueue: async (args) => {
      const currentCategories = categoriesList || [];
      const localCategory = {
        _id: args.tempId || `offline_cat_${Date.now()}`,
        organisationId: activeOrgId as string,
        name: args.name,
        description: args.description,
        archived: false,
      };
      const { setCachedData } = require("@/lib/storage");
      await setCachedData(`cache:expense_categories:${activeOrgId}`, [...currentCategories, localCategory]);
    }
  });

  const { mutate: createExpense } = useOfflineMutation(api.expenses.createExpense, {
    offlineOp: { type: "expense_create", mutationName: "api.expenses.createExpense" },
    onOfflineQueue: async (args) => {
      const currentExpenses = expensesList || [];
      const localExpense = {
        _id: `offline_exp_${Date.now()}`,
        organisationId: activeOrgId as string,
        categoryId: args.categoryId,
        amount: args.amount,
        description: args.description,
        date: args.date,
        cashierId: "offline",
        localCreatedAt: Date.now(),
        categoryName: categoriesList?.find(c => c._id === args.categoryId)?.name || "Expenses",
        cashierName: "Cashier",
        isPendingSync: true
      };
      const { setCachedData } = require("@/lib/storage");
      await setCachedData(`cache:expenses:${activeOrgId}`, [...currentExpenses, localExpense]);
    }
  });

  const { mutate: removeExpense } = useOfflineMutation(api.expenses.removeExpense, {
    onOfflineQueue: async (args) => {
      const currentExpenses = expensesList || [];
      const updated = currentExpenses.filter(e => e._id !== args.expenseId);
      const { setCachedData } = require("@/lib/storage");
      await setCachedData(`cache:expenses:${activeOrgId}`, updated);
    }
  });

  // UI Filter States
  const [dateFilter, setDateFilter] = useState<"today" | "week" | "month">("today");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string | null>(null);

  // Form Modals states
  const [addExpenseOpen, setAddExpenseOpen] = useState(false);
  const [addCategoryOpen, setAddCategoryOpen] = useState(false);

  // Add Expense Form fields
  const [amountText, setAmountText] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [expenseDescription, setExpenseDescription] = useState("");

  // Add Category Form fields
  const [categoryName, setCategoryName] = useState("");
  const [categoryDesc, setCategoryDesc] = useState("");

  // Calculations for filtered ranges
  const startOfDayTimestamp = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };

  const startOfWeekTimestamp = () => {
    const d = new Date();
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const nd = new Date(d.setDate(diff));
    nd.setHours(0, 0, 0, 0);
    return nd.getTime();
  };

  const startOfMonthTimestamp = () => {
    const d = new Date();
    const nd = new Date(d.getFullYear(), d.getMonth(), 1);
    nd.setHours(0, 0, 0, 0);
    return nd.getTime();
  };

  const activeTimeLimit = useMemo(() => {
    if (dateFilter === "today") return startOfDayTimestamp();
    if (dateFilter === "week") return startOfWeekTimestamp();
    return startOfMonthTimestamp();
  }, [dateFilter]);

  const filteredExpenses = useMemo(() => {
    if (!expensesList) return [];
    return expensesList.filter((e) => {
      const matchesDate = e.date >= activeTimeLimit;
      const matchesCategory = !selectedCategoryFilter || e.categoryId === selectedCategoryFilter;
      return matchesDate && matchesCategory;
    });
  }, [expensesList, activeTimeLimit, selectedCategoryFilter]);

  const totalExpenseSum = useMemo(() => {
    return filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
  }, [filteredExpenses]);

  // Action Handlers
  const handleCreateCategory = async () => {
    if (!categoryName.trim()) {
      showToast("Category name is required", "error");
      return;
    }

    try {
      const tempId = `offline_cat_${Date.now()}`;
      const payload = {
        organisationId: activeOrgId as any,
        name: categoryName.trim(),
        description: categoryDesc.trim() || undefined,
        tempId,
      };

      await createCategory(payload);
      showToast(`Category "${categoryName}" registered successfully`, "success");
      setCategoryName("");
      setCategoryDesc("");
      setAddCategoryOpen(false);
    } catch (e: any) {
      showToast(e.message || "Failed to create category", "error");
    }
  };

  const handleCreateExpense = async () => {
    const amountNum = parseFloat(amountText);
    if (isNaN(amountNum) || amountNum <= 0) {
      showToast("Please enter a valid expense amount", "error");
      return;
    }
    if (!selectedCategoryId) {
      showToast("Please select an expense category", "error");
      return;
    }
    if (!expenseDescription.trim()) {
      showToast("Please enter an outlay description", "error");
      return;
    }

    try {
      await createExpense({
        organisationId: activeOrgId as any,
        categoryId: selectedCategoryId as any,
        amount: amountNum,
        description: expenseDescription.trim(),
        date: Date.now(),
      });

      showToast("Expense recorded successfully 💰", "success");
      setAmountText("");
      setSelectedCategoryId("");
      setExpenseDescription("");
      setAddExpenseOpen(false);
    } catch (e: any) {
      showToast(e.message || "Failed to record expense", "error");
    }
  };

  const handleDeleteExpense = async (expenseId: string, name: string) => {
    try {
      await removeExpense({
        organisationId: activeOrgId as any,
        expenseId: expenseId as any,
      });
      showToast(`Voided outlay "${name}"`, "success");
    } catch (e: any) {
      showToast("Failed to void expense ledger entry", "error");
    }
  };

  return (
    <View flex bg="background" style={{ paddingTop: Platform.OS === "ios" ? insets.top : Spacing.md }}>
      {/* 1. Consistent Topbar Header */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        paddingY="sm"
        border="bottom"
        style={{ height: 56, borderBottomColor: theme.border }}
      >
        {/* Left: Page Title */}
        <Text variant="h3" weight="bold">Expenses</Text>

        {/* Right Items */}
        <View row align="center" gap="sm">
          {/* Add Expense */}
          <Button 
            variant="solid" 
            size="sm" 
            iconLeft={<Plus size={14} color="white" />}
            label="Add Expense"
            onPress={() => setAddExpenseOpen(true)}
            style={{ borderRadius: Radius.full, height: 32 }}
          />
          {/* Sync status */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={triggerManualSync}
            style={{
              backgroundColor: theme.primaryLight,
              width: 34,
              height: 34,
              borderRadius: Radius.full,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: theme.primary,
              position: "relative"
            }}
          >
            <RefreshCw size={16} color={theme.primary} />
            {pendingCount > 0 && (
              <View
                centered
                style={{
                  position: "absolute",
                  top: -2,
                  right: -2,
                  backgroundColor: theme.error,
                  borderRadius: 8,
                  width: 16,
                  height: 16,
                }}
              >
                <Text variant="caption" color="white" weight="bold" style={{ fontSize: 8 }}>
                  {pendingCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          {/* Settings Icon */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.push("/settings" as any)}
            style={{
              backgroundColor: theme.black,
              width: 34,
              height: 34,
              borderRadius: Radius.full,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: theme.black
            }}
          >
            <Settings size={18} color={theme.white} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.md, paddingBottom: 100 }}
        style={{ flex: 1 }}
      >
        {/* Top Summary Card */}
        <Card
          glow
          rounded="2xl"
          style={{
            padding: Spacing.lg,
            borderColor: "#F59E0B",
            borderWidth: 1.5,
            backgroundColor: theme.surface,
          }}
        >
          <View gap="xs">
            <Text variant="caption" color="textSecondary" weight="bold" style={{ letterSpacing: 0.5 }}>
              TOTAL EXPENSES ({dateFilter.toUpperCase()})
            </Text>
            <Text variant="h1" weight="bold" style={{ color: "#F59E0B", marginTop: 4, fontSize: 32 }}>
              {formatCurrency(totalExpenseSum)}
            </Text>
          </View>
        </Card>

        {/* Filters and Date pills */}
        <View row gap="sm" style={{ marginVertical: Spacing.xs }}>
          {(["today", "week", "month"] as const).map((filter) => {
            const isActive = dateFilter === filter;
            return (
              <TouchableOpacity
                key={filter}
                activeOpacity={0.8}
                onPress={() => setDateFilter(filter)}
                style={{
                  paddingHorizontal: Spacing.md,
                  paddingVertical: Spacing.xs,
                  borderRadius: Radius.full,
                  borderWidth: 1.5,
                  borderColor: isActive ? theme.primary : theme.border,
                  backgroundColor: isActive ? theme.primaryLight : theme.panel,
                }}
              >
                <Text
                  variant="caption"
                  weight="bold"
                  color={isActive ? "primaryText" : "textSecondary"}
                  style={{ textTransform: "uppercase" }}
                >
                  {filter}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Ledger List */}
        <View gap="sm" style={{ marginTop: Spacing.xs }}>
          <Text variant="body" weight="bold">Outlays Ledger</Text>

          {expensesList === undefined ? (
            <ActivityIndicator size="small" color={theme.primary} />
          ) : filteredExpenses.length === 0 ? (
            <Card border style={{ padding: Spacing.xl, alignItems: "center", justifyContent: "center", borderColor: theme.border }}>
              <Coins size={32} color={theme.textMuted} />
              <Text variant="caption" color="textMuted" style={{ textAlign: "center", marginTop: Spacing.xs }}>
                No expenses recorded inside this filter window.
              </Text>
            </Card>
          ) : (
            filteredExpenses.map((expense) => {
              const isPending = expense.isPendingSync;
              const dateStr = new Date(expense.date).toLocaleDateString([], { month: "short", day: "numeric" });
              const timeStr = new Date(expense.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

              return (
                <Card
                  key={expense._id}
                  border
                  style={{
                    padding: Spacing.md,
                    borderColor: theme.border,
                    backgroundColor: theme.panel,
                    opacity: isPending ? 0.6 : 1,
                  }}
                >
                  <View row justify="space-between" align="center">
                    <View row align="center" gap="sm" style={{ flex: 1 }}>
                      <View centered rounded="lg" style={{ width: 36, height: 36, backgroundColor: theme.errorLight }}>
                        <Coins size={16} color={theme.error} />
                      </View>
                      <View style={{ flex: 1, marginRight: Spacing.xs }}>
                        <View row align="center" gap="xs">
                          <Text variant="bodySm" weight="bold">{expense.description}</Text>
                          {isPending && <Clock size={10} color={theme.warning} />}
                        </View>
                        <Text variant="caption" color="textSecondary">
                          {expense.categoryName || "Outlay"} • By {expense.cashierName} • {dateStr}, {timeStr}
                        </Text>
                      </View>
                    </View>

                    <View row align="center" gap="md">
                      <Text variant="body" weight="bold" color="error">
                        - {formatCurrency(expense.amount)}
                      </Text>
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => handleDeleteExpense(expense._id, expense.description)}
                      >
                        <Trash2 size={16} color={theme.error} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </Card>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* "Add Expense" Overlay Modal Drawer */}
      <Modal
        visible={addExpenseOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setAddExpenseOpen(false)}
      >
        <View flex style={{ backgroundColor: theme.background, padding: Spacing.lg }}>
          <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm, marginBottom: Spacing.md }}>
            <Text variant="h3" weight="bold">Log Cash Outlay</Text>
            <TouchableOpacity onPress={() => setAddExpenseOpen(false)}>
              <X size={18} color={theme.text} />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: Spacing.md }}>
            <Input
              label="Outlay Amount"
              placeholder="e.g. 150"
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="numeric"
              iconLeft={<Text variant="bodySm" weight="bold" color="textSecondary">R</Text>}
            />

            <View gap="xs">
              <View row justify="space-between" align="center">
                <Text variant="caption" color="textSecondary" weight="bold">Expense Category</Text>
                <TouchableOpacity onPress={() => setAddCategoryOpen(true)}>
                  <Text variant="caption" color="primary" weight="bold">+ Create Category</Text>
                </TouchableOpacity>
              </View>
              {categoriesList === undefined ? (
                <ActivityIndicator size="small" />
              ) : (
                <View row style={{ flexWrap: "wrap", gap: Spacing.xs, marginTop: Spacing.xs }}>
                  {categoriesList.map((cat) => {
                    const isSelected = selectedCategoryId === cat._id;
                    return (
                      <TouchableOpacity
                        key={cat._id}
                        onPress={() => setSelectedCategoryId(cat._id)}
                        style={{
                          paddingHorizontal: Spacing.md,
                          paddingVertical: Spacing.xs,
                          borderRadius: Radius.full,
                          borderWidth: 1.5,
                          borderColor: isSelected ? theme.primary : theme.border,
                          backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                        }}
                      >
                        <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                          {cat.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>

            <Input
              label="Outlay Description"
              placeholder="e.g. Buying cleaning liquids for standard service bays"
              value={expenseDescription}
              onChangeText={setExpenseDescription}
              multiline
              numberOfLines={3}
            />

            <Button
              size="lg"
              variant="solid"
              color="primary"
              label="Record Daily Outlay"
              onPress={handleCreateExpense}
              style={{ borderRadius: Radius.xl, height: 48, marginTop: Spacing.sm }}
            />
          </ScrollView>
        </View>
      </Modal>

      {/* "Add Category" Popup overlay dialog */}
      <Modal
        visible={addCategoryOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAddCategoryOpen(false)}
      >
        <View centered style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", padding: Spacing.lg, paddingBottom: 120 }}>
          <Card border style={{ width: "100%", maxWidth: 320, padding: Spacing.lg, gap: Spacing.md, backgroundColor: theme.surface, borderColor: theme.border }}>
            <View row justify="space-between" align="center" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
              <Text variant="body" weight="bold">New Expense Category</Text>
              <TouchableOpacity onPress={() => setAddCategoryOpen(false)}>
                <X size={14} color={theme.text} />
              </TouchableOpacity>
            </View>

            <Input
              label="Category Name"
              placeholder="e.g. Rent, Staff, Utility"
              value={categoryName}
              onChangeText={setCategoryName}
            />

            <Input
              label="Description (Optional)"
              placeholder="Outlay headers details"
              value={categoryDesc}
              onChangeText={setCategoryDesc}
            />

            <Button
              size="md"
              variant="solid"
              color="primary"
              label="Provision Header"
              onPress={handleCreateCategory}
              style={{ borderRadius: Radius.xl, height: 40 }}
            />
          </Card>
        </View>
      </Modal>
    </View>
  );
}


