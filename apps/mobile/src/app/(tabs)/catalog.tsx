import React, { useState, useEffect } from "react";
import { StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Modal, KeyboardAvoidingView, Platform, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Search, Plus, Filter, Tag, X, Percent, DollarSign, Sparkles, Save, Trash2, Clock, Layers } from "lucide-react-native";
import { useQuery, useMutation } from "convex/react";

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

interface Product {
  _id: string;
  _creationTime: number;
  organisationId: string;
  name: string;
  description?: string;
  imageUrl?: string;
  price: number;
  cost?: number;
  qtyAvailable?: number;
  type?: "product" | "service";
  addons?: string[];
}

export default function CatalogScreen() {
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();

  // Active tenant organization context
  const { activeOrgId } = useOrganization();

  // Queries & Mutations
  const productsList = useQuery(
    api.products.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  ) as Product[] | undefined;

  const createProduct = useMutation(api.products.create);
  const updateProduct = useMutation(api.products.update);
  const removeProduct = useMutation(api.products.remove);

  // Tab State
  const [activeTab, setActiveTab] = useState<"products" | "services">("products");
  const [searchQuery, setSearchQuery] = useState("");

  // Sub-modal overlay states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Product | null>(null);

  // Form Fields State
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("0");
  const [qtyAvailable, setQtyAvailable] = useState("");
  const [addonsText, setAddonsText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Real-time calculation state derived from price and cost inputs
  const [calculatedProfit, setCalculatedProfit] = useState(0);
  const [calculatedMargin, setCalculatedMargin] = useState(0);

  // Calculate profit and margin reactively on cost/price state changes
  useEffect(() => {
    const priceNum = parseFloat(price) || 0;
    const costNum = parseFloat(cost) || 0;
    const profit = priceNum - costNum;
    const margin = priceNum > 0 ? (profit / priceNum) * 100 : 0;
    
    setCalculatedProfit(profit);
    setCalculatedMargin(margin);
  }, [price, cost]);

  const resetForm = () => {
    setName("");
    setDescription("");
    setPrice("");
    setCost("0");
    setQtyAvailable("");
    setAddonsText("");
    setErrors({});
    setEditingItem(null);
  };

  const handleOpenAdd = () => {
    resetForm();
    setModalOpen(true);
  };

  const handleOpenEdit = (item: Product) => {
    setEditingItem(item);
    setName(item.name);
    setDescription(item.description || "");
    setPrice(String(item.price));
    setCost(item.cost !== undefined ? String(item.cost) : "0");
    setQtyAvailable(item.qtyAvailable !== undefined ? String(item.qtyAvailable) : "");
    setAddonsText(item.addons ? item.addons.join(", ") : "");
    setErrors({});
    setModalOpen(true);
  };

  const handleSaveItem = async () => {
    if (!activeOrgId) {
      showToast("No active organisation selected", "error");
      return;
    }

    // Basic Validations
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = "Item name is required";
    
    const priceNum = parseFloat(price);
    if (isNaN(priceNum) || priceNum < 0) {
      nextErrors.price = "Valid price is required";
    }

    const costNum = parseFloat(cost);
    if (isNaN(costNum) || costNum < 0) {
      nextErrors.cost = "Valid cost is required";
    }

    let qtyNum = undefined;
    if (activeTab === "products" && qtyAvailable.trim()) {
      qtyNum = parseInt(qtyAvailable);
      if (isNaN(qtyNum) || qtyNum < 0) {
        nextErrors.qtyAvailable = "Stock must be a positive integer";
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      showToast("Please fix the validation errors", "error");
      return;
    }

    // Parse modifiers (split by comma and trim whitespaces)
    const addonsArray = addonsText.trim()
      ? addonsText.split(",").map(a => a.trim()).filter(a => a.length > 0)
      : undefined;

    setErrors({});
    setIsSubmitting(true);

    try {
      if (editingItem) {
        // Edit flow
        await updateProduct({
          organisationId: activeOrgId as any,
          productId: editingItem._id as any,
          name: name.trim(),
          description: description.trim() || undefined,
          price: priceNum,
          cost: costNum,
          qtyAvailable: activeTab === "products" ? (qtyNum ?? 0) : undefined,
          type: activeTab === "products" ? "product" : "service",
          addons: addonsArray,
        });
        showToast(`${name} updated successfully`, "success");
      } else {
        // Create flow
        await createProduct({
          organisationId: activeOrgId as any,
          name: name.trim(),
          description: description.trim() || undefined,
          price: priceNum,
          cost: costNum,
          qtyAvailable: activeTab === "products" ? (qtyNum ?? 0) : undefined,
          type: activeTab === "products" ? "product" : "service",
          addons: addonsArray,
        });
        showToast(`${name} added to catalogue`, "success");
      }
      setModalOpen(false);
      resetForm();
    } catch (err: any) {
      showToast(err.message || "Failed to save catalogue item", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveItem = async () => {
    if (!editingItem || !activeOrgId) return;

    setIsSubmitting(true);
    try {
      await removeProduct({
        organisationId: activeOrgId as any,
        productId: editingItem._id as any,
      });
      showToast(`${name} deleted from catalogue`, "success");
      setModalOpen(false);
      resetForm();
    } catch (err: any) {
      showToast(err.message || "Failed to delete item", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter listings based on active tab and search query
  const filteredItems = productsList?.filter(item => {
    const typeMatch = (item.type || "product") === (activeTab === "products" ? "product" : "service");
    const searchMatch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));
    return typeMatch && searchMatch;
  });

  return (
    <View flex bg="background" style={{ paddingTop: Platform.OS === "ios" ? insets.top : Spacing.md }}>
      {/* 1. Header */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        paddingY="md"
        border="bottom"
        style={{ height: 60, borderBottomColor: theme.border }}
      >
        <Text variant="h3" weight="bold">Catalogue & Stock</Text>
        <Button 
          variant="soft" 
          size="sm" 
          iconLeft={<Plus size={16} color={theme.primary} />}
          label="Add Item" 
          onPress={handleOpenAdd}
          style={{ height: 36, borderRadius: Radius.xl }}
        />
      </View>

      {/* 2. Search & Filter Bar */}
      <View paddingX="lg" style={{ marginTop: Spacing.md }}>
        <View 
          row 
          align="center" 
          bg="panel" 
          rounded="2xl" 
          paddingX="md" 
          style={{ height: 48, borderWidth: 1, borderColor: theme.border }}
        >
          <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
          <TextInput
            placeholder={`Search ${activeTab}...`}
            placeholderTextColor={theme.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={{ flex: 1, color: theme.text, fontSize: 14 }}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery("")}>
              <X size={16} color={theme.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* 3. Segmented Slider Tabs Toggle */}
      <View paddingX="lg" style={{ marginTop: Spacing.md }}>
        <View row bg="panel" rounded="2xl" padding="xs" style={{ width: "100%", height: 44 }}>
          <TouchableOpacity 
            activeOpacity={0.8}
            style={{ 
              flex: 1, 
              borderRadius: Radius.xl, 
              alignItems: "center", 
              justifyContent: "center",
              backgroundColor: activeTab === "products" ? theme.surface : "transparent"
            }}
            onPress={() => setActiveTab("products")}
          >
            <Text variant="bodySm" weight="bold" color={activeTab === "products" ? "primaryText" : "textSecondary"}>
              Products Inventory
            </Text>
          </TouchableOpacity>
          <TouchableOpacity 
            activeOpacity={0.8}
            style={{ 
              flex: 1, 
              borderRadius: Radius.xl, 
              alignItems: "center", 
              justifyContent: "center",
              backgroundColor: activeTab === "services" ? theme.surface : "transparent"
            }}
            onPress={() => setActiveTab("services")}
          >
            <Text variant="bodySm" weight="bold" color={activeTab === "services" ? "primaryText" : "textSecondary"}>
              Services Catalogue
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 4. Scrollable Catalogue Grid */}
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: Spacing.lg, paddingBottom: Spacing.xl + 40, gap: Spacing.md }}
      >
        {productsList === undefined ? (
          <View centered style={{ paddingVertical: Spacing.xl * 2 }}>
            <ActivityIndicator size="large" color={theme.primary} />
          </View>
        ) : filteredItems && filteredItems.length === 0 ? (
          <View centered gap="sm" style={{ paddingVertical: Spacing.xl * 2 }}>
            <Tag size={32} color={theme.textMuted} />
            <Text variant="body" weight="bold" color="textSecondary">No items found</Text>
            <Text variant="caption" color="textMuted">
              Add catalog records to populate your sales registers.
            </Text>
          </View>
        ) : (
          filteredItems?.map((item) => {
            const cost = item.cost || 0;
            const price = item.price || 0;
            const profit = price - cost;
            const margin = price > 0 ? (profit / price) * 100 : 0;
            const isLowStock = activeTab === "products" && (item.qtyAvailable || 0) < 5;

            return (
              <TouchableOpacity
                key={item._id}
                activeOpacity={0.8}
                onPress={() => handleOpenEdit(item)}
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
                  <View row justify="space-between" align="flex-start">
                    <View gap="xs" style={{ flex: 1, paddingRight: Spacing.sm }}>
                      <Text variant="body" weight="bold">{item.name}</Text>
                      {item.description ? (
                        <Text variant="caption" color="textSecondary" numberOfLines={1}>
                          {item.description}
                        </Text>
                      ) : null}
                    </View>
                    
                    {activeTab === "products" ? (
                      <View 
                        row 
                        align="center" 
                        paddingX="sm" 
                        paddingY="xs" 
                        rounded="full" 
                        style={{ backgroundColor: isLowStock ? theme.errorLight : theme.successLight }}
                      >
                        <Text 
                          variant="caption" 
                          weight="bold" 
                          style={{ 
                            color: isLowStock ? theme.error : theme.successText, 
                            fontSize: 9, 
                            textTransform: "uppercase" 
                          }}
                        >
                          {isLowStock ? "LOW STOCK" : "IN STOCK"}: {item.qtyAvailable || 0}
                        </Text>
                      </View>
                    ) : (
                      <View bg="panel" rounded="full" paddingX="sm" paddingY="xs">
                        <Text variant="caption" color="textSecondary" weight="bold" style={{ fontSize: 9 }}>
                          SERVICE
                        </Text>
                      </View>
                    )}
                  </View>
                  
                  <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.md }} />
                  
                  <View row justify="space-between" align="center">
                    <View row gap="lg">
                      <View>
                        <Text variant="caption" color="textMuted">COST</Text>
                        <Text variant="bodySm" weight="semibold">R {cost.toFixed(2)}</Text>
                      </View>
                      <View>
                        <Text variant="caption" color="textMuted">PRICE</Text>
                        <Text variant="bodySm" weight="bold" color="primaryText">R {price.toFixed(2)}</Text>
                      </View>
                    </View>
                    
                    <View 
                      rounded="lg" 
                      paddingX="sm" 
                      paddingY="xs"
                      style={{ backgroundColor: profit >= 0 ? theme.successLight : theme.errorLight }}
                    >
                      <Text 
                        variant="caption" 
                        weight="bold" 
                        style={{ 
                          color: profit >= 0 ? theme.successText : theme.error,
                          fontSize: 10 
                        }}
                      >
                        {margin.toFixed(1)}% Margin
                      </Text>
                    </View>
                  </View>

                  {/* Addon modifiers list tags */}
                  {item.addons && item.addons.length > 0 && (
                    <View row gap="xs" style={{ flexWrap: "wrap", marginTop: Spacing.sm }}>
                      {item.addons.map((addon, index) => (
                        <View 
                          key={index}
                          row
                          align="center"
                          gap="xs"
                          bg="panel"
                          rounded="full"
                          paddingX="sm"
                          style={{ height: 16 }}
                        >
                          <Layers size={8} color={theme.textSecondary} />
                          <Text variant="caption" color="textSecondary" style={{ fontSize: 8 }}>
                            {addon}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </Card>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Add / Edit Item sub-modal Overlay Sheet */}
      <Modal
        visible={modalOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.backdrop} onPress={() => setModalOpen(false)} />
          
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
              {/* Header */}
              <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md }}>
                <View>
                  <Text variant="body" weight="bold">
                    {editingItem ? "Edit Catalog Item" : "Create Catalog Record"}
                  </Text>
                  <Text variant="caption" color="textSecondary">
                    Configure item retail price and profit margin parameters
                  </Text>
                </View>
                <TouchableOpacity 
                  activeOpacity={0.7}
                  onPress={() => setModalOpen(false)}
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
                <Input
                  label="Catalogue Item Name"
                  placeholder="e.g. Spaza Bread or Hair Wash"
                  value={name}
                  onChangeText={(val) => {
                    setName(val);
                    if (errors.name) setErrors(prev => ({ ...prev, name: "" }));
                  }}
                  error={errors.name}
                  autoFocus={true}
                />

                <Input
                  label="Description / Category Details"
                  placeholder="e.g. Fresh daily white bread loaf"
                  value={description}
                  onChangeText={setDescription}
                />

                {/* Price and Cost input block */}
                <View row gap="sm" style={{ width: "100%" }}>
                  <Input
                    label="Supply Cost (Supplier)"
                    placeholder="80"
                    value={cost}
                    onChangeText={(val) => {
                      setCost(val);
                      if (errors.cost) setErrors(prev => ({ ...prev, cost: "" }));
                    }}
                    error={errors.cost}
                    keyboardType="numeric"
                    iconLeft={<Text variant="caption" weight="bold" color="textSecondary">R</Text>}
                    containerStyle={{ flex: 1 }}
                  />
                  <Input
                    label="Selling Price (POS)"
                    placeholder="100"
                    value={price}
                    onChangeText={(val) => {
                      setPrice(val);
                      if (errors.price) setErrors(prev => ({ ...prev, price: "" }));
                    }}
                    error={errors.price}
                    keyboardType="numeric"
                    iconLeft={<Text variant="caption" weight="bold" color="textSecondary">R</Text>}
                    containerStyle={{ flex: 1 }}
                  />
                </View>

                {/* Conditionally rendered Product inventory fields */}
                {activeTab === "products" && (
                  <View row gap="sm" style={{ width: "100%" }}>
                    <Input
                      label="Active Stock Available"
                      placeholder="e.g. 24"
                      value={qtyAvailable}
                      onChangeText={(val) => {
                        setQtyAvailable(val);
                        if (errors.qtyAvailable) setErrors(prev => ({ ...prev, qtyAvailable: "" }));
                      }}
                      error={errors.qtyAvailable}
                      keyboardType="numeric"
                      containerStyle={{ flex: 1 }}
                    />
                    <Input
                      label="Low Stock Warning Limit"
                      placeholder="5"
                      defaultValue="5"
                      keyboardType="numeric"
                      containerStyle={{ flex: 1 }}
                      helperText="Pill tag flashes red if below limit"
                    />
                  </View>
                )}

                {/* Addon Modifier items */}
                <Input
                  label="Addon Modifier Items (comma-separated)"
                  placeholder="e.g. Tire Shine (+R20), Wax Extra (+R50)"
                  value={addonsText}
                  onChangeText={setAddonsText}
                  helperText="Extra services attached to customer checkouts"
                  iconLeft={<Layers size={14} color={theme.textMuted} />}
                />

                {/* Real-time Margin Calculator Card */}
                <Card 
                  border
                  style={[
                    styles.calculatorCard,
                    {
                      borderColor: calculatedProfit >= 0 ? theme.success : theme.error,
                      backgroundColor: calculatedProfit >= 0 
                        ? (isDark ? "#0A2F1D" : "#ECFDF5") // Emerald Green bg
                        : (isDark ? "#3F1D1D" : "#FEF2F2") // Crimson Red bg
                    }
                  ]}
                >
                  <View row align="center" gap="sm">
                    <Percent size={18} color={calculatedProfit >= 0 ? theme.successText : theme.error} />
                    <Text variant="bodySm" weight="bold" color="text">Real-Time Profit Margin</Text>
                  </View>
                  <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs, opacity: 0.3 }} />
                  <View row align="center" justify="space-between">
                    <Text variant="caption" color="textSecondary" weight="medium">Profit Return:</Text>
                    <Text 
                      variant="body" 
                      weight="bold" 
                      style={{ color: calculatedProfit >= 0 ? theme.successText : theme.error }}
                    >
                      R {calculatedProfit.toFixed(2)}
                    </Text>
                  </View>
                  <View row align="center" justify="space-between" style={{ marginTop: 2 }}>
                    <Text variant="caption" color="textSecondary" weight="medium">Margin Yield Percentage:</Text>
                    <Text 
                      variant="bodySm" 
                      weight="bold" 
                      style={{ color: calculatedProfit >= 0 ? theme.successText : theme.error }}
                    >
                      {calculatedMargin.toFixed(1)}% Margin
                    </Text>
                  </View>
                </Card>

                {/* Action button blocks */}
                <View gap="sm" style={{ marginTop: Spacing.md }}>
                  <Button
                    size="lg"
                    variant="solid"
                    color="primary"
                    loading={isSubmitting}
                    iconLeft={<Save size={18} color="white" />}
                    label={editingItem ? "Save Catalogue Item" : "Create Catalogue Record"}
                    onPress={handleSaveItem}
                    style={{ borderRadius: Radius.xl, height: 48 }}
                  />

                  {editingItem && (
                    <Button
                      size="lg"
                      variant="soft"
                      color="error"
                      loading={isSubmitting}
                      iconLeft={<Trash2 size={18} color={theme.error} />}
                      label="Delete Item from Catalogue"
                      onPress={handleRemoveItem}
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
  calculatorCard: {
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1.5,
    gap: Spacing.sm,
  },
});
