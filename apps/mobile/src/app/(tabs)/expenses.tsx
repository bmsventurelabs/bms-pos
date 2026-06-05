import React, { useState, useMemo } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Modal, Platform, KeyboardAvoidingView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery } from "convex/react";
import { Coins, Settings, Plus, Search, Trash2, Clock, Calendar, Check, Tag, ChevronDown, ChevronRight, Sparkles, X, Pencil, Ban } from "lucide-react-native";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius, Shadows } from "@/components/ui/theme";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import { useOrganization } from "@/context/OrganizationContext";
import { formatCurrency } from "@/lib/formatters";
import { api } from "../../../../../convex/_generated/api";
import { useIsTablet } from "@/hooks/useIsTablet";

export default function ExpensesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();

  const { activeOrgId } = useOrganization();
  const { isOnline } = useConnection();
  const isTablet = useIsTablet();

  // Tab State
  const [activeSubTab, setActiveSubTab] = useState<"expenses" | "categories">("expenses");

  // Bottom sheet state for expense detail
  const [selectedExpense, setSelectedExpense] = useState<any | null>(null);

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
        archived: false,
      };
      const { setCachedData } = require("@/lib/storage");
      await setCachedData(`cache:expense_categories:${activeOrgId}`, [...currentCategories, localCategory]);
    }
  });

  const { mutate: archiveCategory } = useOfflineMutation(api.expenses.archiveCategory, {
    offlineOp: { type: "category_archive" as any, mutationName: "api.expenses.archiveCategory" },
    onOfflineQueue: async (args) => {
      const currentCategories = categoriesList || [];
      const updated = currentCategories.filter(c => c._id !== args.categoryId);
      const { setCachedData } = require("@/lib/storage");
      await setCachedData(`cache:expense_categories:${activeOrgId}`, updated);
    }
  });

  const { mutate: updateCategoryMut } = useOfflineMutation(api.expenses.updateCategory, {
    offlineOp: { type: "category_update" as any, mutationName: "api.expenses.updateCategory" },
    onOfflineQueue: async (args) => {
      const currentCategories = categoriesList || [];
      const updated = currentCategories.map(c => c._id === args.categoryId ? { ...c, name: args.name } : c);
      const { setCachedData } = require("@/lib/storage");
      await setCachedData(`cache:expense_categories:${activeOrgId}`, updated);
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
    offlineOp: { type: "expense_delete", mutationName: "api.expenses.removeExpense" },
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

  // Add/Edit Category Form fields
  const [categoryName, setCategoryName] = useState("");
  const [editingCategory, setEditingCategory] = useState<any | null>(null);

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
  const handleCreateOrUpdateCategory = async () => {
    if (!categoryName.trim()) {
      showToast("Category name is required", "error");
      return;
    }

    try {
      if (editingCategory) {
        // Update existing category
        await updateCategoryMut({
          organisationId: activeOrgId as any,
          categoryId: editingCategory._id as any,
          name: categoryName.trim(),
        });
        showToast(`Category renamed to "${categoryName.trim()}"`, "success");
      } else {
        // Create new category
        const tempId = `offline_cat_${Date.now()}`;
        const payload = {
          organisationId: activeOrgId as any,
          name: categoryName.trim(),
          tempId,
        };
        const res = await createCategory(payload);
        showToast(`Category "${categoryName}" created successfully`, "success");
        const newId = res || tempId;
        setSelectedCategoryId(newId);
      }

      setCategoryName("");
      setEditingCategory(null);
      setAddCategoryOpen(false);
    } catch (e: any) {
      showToast(e.message || "Failed to save category", "error");
    }
  };

  const handleOpenEditCategory = (category: any) => {
    setEditingCategory(category);
    setCategoryName(category.name);
    setAddCategoryOpen(true);
  };

  const handleArchiveCategory = async (categoryId: string, name: string) => {
    try {
      await archiveCategory({
        organisationId: activeOrgId as any,
        categoryId: categoryId as any,
      });
      showToast(`Archived category "${name}"`, "success");
      if (selectedCategoryId === categoryId) {
        setSelectedCategoryId("");
      }
    } catch (e: any) {
      showToast("Failed to archive category", "error");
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
      showToast("Please enter an expense description", "error");
      return;
    }

    try {
      const tempId = `offline_exp_${Date.now()}`;
      await createExpense({
        organisationId: activeOrgId as any,
        categoryId: selectedCategoryId as any,
        amount: amountNum,
        description: expenseDescription.trim(),
        date: Date.now(),
        tempId: tempId as any,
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

  const handleVoidExpense = async (expenseId: string, name: string) => {
    try {
      await removeExpense({
        organisationId: activeOrgId as any,
        expenseId: expenseId as any,
      });
      showToast(`Voided expense "${name}"`, "success");
      setSelectedExpense(null);
    } catch (e: any) {
      showToast("Failed to void expense", "error");
    }
  };

  const renderCategoriesTab = () => {
    if (categoriesList === undefined) {
      return (
        <View centered flex style={{ padding: Spacing.xl }}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>
            Loading categories...
          </Text>
        </View>
      );
    }

    return (
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
        style={{ flex: 1 }}
      >
        <View style={{ width: "100%", marginTop: Spacing.md, paddingHorizontal: Spacing.lg }}>
          {categoriesList.length === 0 ? (
            <Card border style={{ padding: Spacing.xl, alignItems: "center", justifyContent: "center", borderColor: theme.border, gap: Spacing.xs }}>
              <Tag size={32} color={theme.textMuted} />
              <Text variant="body" weight="bold" color="textSecondary">No Categories Yet</Text>
              <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                Create categories to organize your business expenses.
              </Text>
            </Card>
          ) : (
            <Card border style={{ padding: 0, overflow: "hidden", backgroundColor: theme.surface }}>
              {categoriesList.map((category, index) => {
                const count = expensesList?.filter(e => e.categoryId === category._id).length || 0;
                const sum = expensesList?.filter(e => e.categoryId === category._id).reduce((s, e) => s + e.amount, 0) || 0;
                const isLast = index === categoriesList.length - 1;
                const canDelete = count === 0;

                return (
                  <View
                    key={category._id}
                    style={{ 
                      paddingHorizontal: Spacing.md, 
                      paddingVertical: Spacing.md,
                      borderBottomWidth: isLast ? 0 : 1, 
                      borderBottomColor: theme.border,
                      backgroundColor: editingCategory?._id === category._id && isTablet ? theme.primaryLight : "transparent",
                    }}
                  >
                    <View row justify="space-between" align="center">
                      <View row align="center" gap="sm" style={{ flex: 1 }}>
                        <View centered rounded="lg" style={{ width: 36, height: 36, backgroundColor: theme.primaryLight }}>
                          <Tag size={16} color={theme.primary} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text variant="bodySm" weight="bold">{category.name}</Text>
                          <Text variant="caption" color="textSecondary">
                            {count} {count === 1 ? "expense" : "expenses"} • Total: {formatCurrency(sum)}
                          </Text>
                        </View>
                      </View>

                      <View row align="center" gap="md" style={{ marginLeft: Spacing.sm }}>
                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={() => handleOpenEditCategory(category)}
                        >
                          <Pencil size={16} color={theme.primary} />
                        </TouchableOpacity>
                        {canDelete && (
                          <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => handleArchiveCategory(category._id, category.name)}
                          >
                            <Trash2 size={16} color={theme.error} />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  </View>
                );
              })}
            </Card>
          )}
        </View>
      </ScrollView>
    );
  };

  const handleCloseCategoryModal = () => {
    setAddCategoryOpen(false);
    setEditingCategory(null);
    setCategoryName("");
  };

  const renderAddCategoryFormContent = () => {
    return (
      <View style={{ backgroundColor: theme.surface, borderRadius: Radius.xl, padding: Spacing.lg, borderWidth: isTablet ? 1 : 0, borderColor: theme.border, gap: Spacing.md }}>
        <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
          <View>
            <Text variant="body" weight="bold">{editingCategory ? "Edit Category" : "New Expense Category"}</Text>
          </View>
          {!isTablet && (
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={handleCloseCategoryModal}
              style={{ 
                backgroundColor: theme.panel, 
                width: 28, 
                height: 28, 
                borderRadius: Radius.full, 
                alignItems: "center", 
                justifyContent: "center",
                borderWidth: 1,
                borderColor: theme.border
              }}
            >
              <X size={14} color={theme.text} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView 
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ gap: Spacing.md, paddingTop: Spacing.sm }}
          keyboardShouldPersistTaps="handled"
          style={{ maxHeight: 350 }}
        >
          <Input
            label="Category Name"
            placeholder="e.g. Rent, Staff, Utility"
            value={categoryName}
            onChangeText={setCategoryName}
            autoFocus={true}
          />

          <Button
            size="lg"
            variant="solid"
            color="primary"
            label={editingCategory ? "Save Changes" : "Create Category"}
            onPress={handleCreateOrUpdateCategory}
            style={{ borderRadius: Radius.xl, height: 48, marginTop: Spacing.sm }}
          />
        </ScrollView>
      </View>
    );
  };

  const renderAddCategoryModal = () => (
    <Modal
      visible={addCategoryOpen}
      animationType="fade"
      transparent={true}
      onRequestClose={handleCloseCategoryModal}
      onDismiss={handleCloseCategoryModal}
    >
      <View flex style={{ flex: 1, backgroundColor: "rgba(0, 0, 0, 0.6)", justifyContent: "flex-start", alignItems: "center", padding: Spacing.lg, paddingTop: Platform.OS === "ios" ? 120 : 80 }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ width: "100%", maxWidth: 450 }}
        >
          {renderAddCategoryFormContent()}
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );

  const renderExpenseDetailsContent = () => {
    if (!selectedExpense) return null;
    return (
      <View flex gap="md" style={{ paddingBottom: Spacing.lg }}>
        {/* Header / Meta */}
        <View row justify="space-between" align="center" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
          <View row align="center" gap="sm" style={{ flex: 1 }}>
            <View centered rounded="lg" style={{ width: 36, height: 36, backgroundColor: theme.errorLight }}>
              <Coins size={16} color={theme.error} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodySm" weight="bold" numberOfLines={2}>{selectedExpense.description}</Text>
              <Text variant="caption" color="textSecondary">
                {new Date(selectedExpense.date).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}, {new Date(selectedExpense.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
          </View>
          <View row align="center" gap="md">
            <Text variant="h3" weight="bold" color="error" style={{ marginRight: Spacing.xs }}>
              -{formatCurrency(selectedExpense.amount)}
            </Text>
            {isTablet && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setSelectedExpense(null)}
                style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}
              >
                <X size={16} color={theme.text} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Detail Rows */}
        <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
          <Text variant="bodySm" weight="bold">Expense Details</Text>
          <View style={{ height: 1, backgroundColor: theme.border }} />
          <View row justify="space-between" align="center">
            <Text variant="caption" color="textSecondary">Category</Text>
            <Text variant="bodySm" weight="bold">{selectedExpense.categoryName || "Uncategorized"}</Text>
          </View>
          <View row justify="space-between" align="center">
            <Text variant="caption" color="textSecondary">Amount</Text>
            <Text variant="bodySm" weight="semibold" color="error">-{formatCurrency(selectedExpense.amount)}</Text>
          </View>
          <View row justify="space-between" align="center">
            <Text variant="caption" color="textSecondary">Recorded By</Text>
            <Text variant="bodySm" weight="semibold">{selectedExpense.cashierName || "Staff"}</Text>
          </View>
          <View row justify="space-between" align="center">
            <Text variant="caption" color="textSecondary">Date</Text>
            <Text variant="bodySm" weight="semibold">
              {new Date(selectedExpense.date).toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" })}
            </Text>
          </View>
          <View row justify="space-between" align="center">
            <Text variant="caption" color="textSecondary">Time</Text>
            <Text variant="bodySm" weight="semibold">
              {new Date(selectedExpense.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </Text>
          </View>
          {selectedExpense.description && (
            <>
              <View style={{ height: 1, backgroundColor: theme.border }} />
              <View>
                <Text variant="caption" color="textSecondary" style={{ marginBottom: 4 }}>Description</Text>
                <Text variant="bodySm" weight="semibold">{selectedExpense.description}</Text>
              </View>
            </>
          )}
        </Card>

        {/* Void Button */}
        <Button
          size="lg"
          variant="outline"
          color="error"
          label="Void Expense"
          iconLeft={<Ban size={16} color={theme.error} />}
          onPress={() => handleVoidExpense(selectedExpense._id, selectedExpense.description)}
          style={{ borderRadius: Radius.xl, height: 48, borderColor: theme.error }}
        />
      </View>
    );
  };

  const renderAddExpenseContent = () => {
    return (
      <View flex style={{ backgroundColor: theme.background }}>
        {/* Consistent Modal Header — matches customer detail modal */}
        <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
          <View row align="center" gap="md">
            <View centered rounded="lg" style={{ width: 48, height: 48, backgroundColor: theme.errorLight }}>
              <Coins size={22} color={theme.error} />
            </View>
            <View>
              <Text variant="h3" weight="bold">New Expense</Text>
              <Text variant="caption" color="textSecondary">Record a new business expense</Text>
            </View>
          </View>
          {(!isTablet || selectedExpense) && (
            <View row align="center" gap="xs">
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => setAddExpenseOpen(false)}
                style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}
              >
                <X size={16} color={theme.text} />
              </TouchableOpacity>
            </View>
          )}
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: Spacing.md }}>
          <Input
            label="Amount"
            placeholder="e.g. 150"
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="numeric"
            iconLeft={<Text variant="bodySm" weight="bold" color="textSecondary">R</Text>}
          />

          <View gap="xs">
            <Text variant="caption" color="textSecondary" weight="bold">Expense Category</Text>
            
            {categoriesList === undefined ? (
              <ActivityIndicator size="small" color={theme.primary} style={{ alignSelf: "flex-start", marginTop: Spacing.xs }} />
            ) : (
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false} 
                contentContainerStyle={{ gap: Spacing.xs, paddingVertical: Spacing.xs, marginTop: Spacing.xs }}
              >
                {/* Inline '+ Add New' Category Chip */}
                <TouchableOpacity
                  onPress={() => {
                    setEditingCategory(null);
                    setCategoryName("");
                    if (!isTablet) setAddCategoryOpen(true);
                  }}
                  style={{
                    paddingHorizontal: Spacing.md,
                    paddingVertical: Spacing.xs,
                    borderRadius: Radius.full,
                    borderWidth: 1.5,
                    borderColor: theme.border,
                    backgroundColor: theme.panel,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4
                  }}
                >
                  <Plus size={12} color={theme.primary} strokeWidth={3} />
                  <Text variant="caption" weight="bold" color="primary">
                    Add New
                  </Text>
                </TouchableOpacity>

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
                        backgroundColor: isSelected ? theme.primaryLight : theme.surface,
                      }}
                    >
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>

          <Input
            label="Description"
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
            label="Record Expense"
            onPress={handleCreateExpense}
            style={{ borderRadius: Radius.xl, height: 48, marginTop: Spacing.sm }}
          />
        </ScrollView>
      </View>
    );
  };

  return (
    <View flex bg="background" style={{ paddingTop: Platform.OS === "ios" ? insets.top : Spacing.md }}>
      <View row={isTablet} flex>
        {/* Left Side: Ledger / List */}
        <View flex={1} style={{ height: "100%" }}>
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
              {/* Add Button depending on Tab */}
              <Button 
                variant="solid" 
                size="sm" 
                iconLeft={<Plus size={14} color="white" />}
                label={activeSubTab === "expenses" ? "Add Expense" : "Add Category"}
                onPress={() => {
                  if (activeSubTab === "expenses") {
                    setSelectedExpense(null);
                    if (!isTablet) setAddExpenseOpen(true);
                  } else {
                    setEditingCategory(null);
                    setCategoryName("");
                    if (!isTablet) setAddCategoryOpen(true);
                  }
                }}
                style={{ borderRadius: Radius.full, height: 32 }}
              />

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

          {/* Sub-tab Select Header */}
          <View 
            row 
            align="center" 
            justify="space-between" 
            paddingX="lg" 
            border="bottom"
            style={{ height: 50, borderBottomColor: theme.border, backgroundColor: theme.surface }}
          >
            <View row gap="lg" style={{ height: "100%" }}>
              <TouchableOpacity 
                activeOpacity={0.8}
                style={{ 
                  justifyContent: "center", 
                  height: "100%",
                  borderBottomWidth: 2.5,
                  borderBottomColor: activeSubTab === "expenses" ? theme.primary : "transparent"
                }}
                onPress={() => setActiveSubTab("expenses")}
              >
                <Text variant="body" weight="bold" color={activeSubTab === "expenses" ? "primaryText" : "textSecondary"}>
                  Expenses
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                activeOpacity={0.8}
                style={{ 
                  justifyContent: "center", 
                  height: "100%",
                  borderBottomWidth: 2.5,
                  borderBottomColor: activeSubTab === "categories" ? theme.primary : "transparent"
                }}
                onPress={() => setActiveSubTab("categories")}
              >
                <Text variant="body" weight="bold" color={activeSubTab === "categories" ? "primaryText" : "textSecondary"}>
                  Categories
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {activeSubTab === "expenses" ? (
            <>
              {/* Summary + Filters */}
              <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, gap: Spacing.md }}>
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
                <View row gap="sm" style={{ marginBottom: Spacing.xs }}>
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
              </View>

              {/* Expense Ledger List */}
              <ScrollView 
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: Spacing.xl }}
                style={{ flex: 1 }}
              >
                <View style={{ width: "100%", marginTop: Spacing.xs, paddingHorizontal: Spacing.lg }}>
                  {expensesList === undefined ? (
                    <View centered flex style={{ padding: Spacing.xl }}>
                      <ActivityIndicator size="large" color={theme.primary} />
                      <Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>
                        Loading expenses...
                      </Text>
                    </View>
                  ) : filteredExpenses.length === 0 ? (
                    <Card border style={{ padding: Spacing.xl, alignItems: "center", justifyContent: "center", borderColor: theme.border, gap: Spacing.xs }}>
                      <Coins size={32} color={theme.textMuted} />
                      <Text variant="body" weight="bold" color="textSecondary">No Expenses Recorded</Text>
                      <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                        No expenses recorded in this time period.
                      </Text>
                    </Card>
                  ) : (
                    <Card border style={{ padding: 0, overflow: "hidden", backgroundColor: theme.surface }}>
                      {filteredExpenses.map((expense, index) => {
                        const isPending = expense.isPendingSync;
                        const dateStr = new Date(expense.date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                        const dateDay = new Date(expense.date).toLocaleDateString([], { month: "short", day: "numeric" });
                        const isLast = index === filteredExpenses.length - 1;

                        return (
                          <TouchableOpacity 
                            key={expense._id} 
                            activeOpacity={0.7} 
                            onPress={() => setSelectedExpense(expense)}
                            style={{ 
                              paddingHorizontal: Spacing.md, 
                              paddingVertical: Spacing.md,
                              borderBottomWidth: isLast ? 0 : 1, 
                              borderBottomColor: theme.border,
                              opacity: isPending ? 0.6 : 1,
                              backgroundColor: selectedExpense?._id === expense._id && isTablet ? theme.primaryLight : "transparent",
                            }}
                          >
                            <View row justify="space-between" align="center">
                              <View row align="center" gap="sm" style={{ flex: 1, marginRight: Spacing.sm }}>
                                <View centered rounded="lg" style={{ width: 36, height: 36, backgroundColor: theme.errorLight }}>
                                  <Coins size={16} color={theme.error} />
                                </View>
                                <View style={{ flex: 1 }}>
                                  <View row align="center" gap="xs">
                                    <Text variant="bodySm" weight="bold" numberOfLines={1} style={{ flexShrink: 1 }}>{expense.description}</Text>
                                    {isPending && <Clock size={10} color={theme.warning} />}
                                  </View>
                                  <Text variant="caption" color="textSecondary" numberOfLines={1}>
                                    {expense.categoryName || "Uncategorized"} • {dateDay}, {dateStr}
                                  </Text>
                                </View>
                              </View>
                              <View row align="center" gap="xs" style={{ flexShrink: 0 }}>
                                <View style={{ alignItems: "flex-end", marginRight: Spacing.xs }}>
                                  <Text variant="body" weight="bold" color="error">
                                    -{formatCurrency(expense.amount)}
                                  </Text>
                                </View>
                                <ChevronRight size={16} color={theme.textMuted} />
                              </View>
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </Card>
                  )}
                </View>
              </ScrollView>
            </>
          ) : (
            renderCategoriesTab()
          )}
        </View>

        {/* Right Side: Details / Form Panel inline on tablet */}
        {isTablet && (
          <View style={{ flex: 1.5, borderLeftWidth: 1, borderLeftColor: theme.border, backgroundColor: theme.surface, padding: Spacing.lg }}>
            {activeSubTab === "expenses" ? (
              selectedExpense ? (
                renderExpenseDetailsContent()
              ) : (
                renderAddExpenseContent()
              )
            ) : (
              renderAddCategoryFormContent()
            )}
          </View>
        )}
      </View>

      {/* Expense Detail Bottom Sheet (for mobile only) */}
      {!isTablet && (
        <BottomSheet
          isOpen={!!selectedExpense}
          onClose={() => setSelectedExpense(null)}
          snapPoints={["50%", "70%"]}
        >
          {renderExpenseDetailsContent()}
        </BottomSheet>
      )}

      {/* "Add Expense" Modal (for mobile only) */}
      {!isTablet && (
        <Modal
          visible={addExpenseOpen}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setAddExpenseOpen(false)}
          onDismiss={() => setAddExpenseOpen(false)}
        >
          <View flex style={{ backgroundColor: theme.background, padding: Spacing.lg }}>
            {renderAddExpenseContent()}
          </View>
        </Modal>
      )}

      {/* Render category creation modal (for mobile only) */}
      {!isTablet && renderAddCategoryModal()}
    </View>
  );
}
