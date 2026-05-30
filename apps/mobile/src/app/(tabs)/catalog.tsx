import React, { useState, useEffect } from "react";
import { StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Modal, KeyboardAvoidingView, Platform, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Search, Plus, Filter, Tag, X, Percent, DollarSign, Sparkles, Save, Trash2, Clock, Layers } from "lucide-react-native";
import { useQuery, useMutation } from "convex/react";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";
import { setCachedData } from "@/lib/storage";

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
import { BottomSheet } from "@/components/ui/BottomSheet";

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

  // Offline context hooks
  const { isOnline } = useConnection();
  const { addOfflineOpToQueue } = useSync();

  // Queries & Mutations with offline AsyncStorage cache fallback
  const { data: productsList, isOfflineData: isProductsOffline } = useOfflineQuery<Product[]>(
    api.products.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:products:${activeOrgId}`
  );

  const { mutate: createProduct } = useOfflineMutation(api.products.create, {
    offlineOp: { type: "product_create", mutationName: "api.products.create" },
    onOfflineQueue: async (args) => {
      const currentProducts = productsList || [];
      const localProduct = {
        _id: args.tempId || `offline_product_${Date.now()}`,
        organisationId: activeOrgId as string,
        name: args.name,
        description: args.description,
        price: args.price,
        cost: args.cost,
        qtyAvailable: args.qtyAvailable,
        type: args.type,
        addons: args.addons,
        _creationTime: Date.now(),
      } as unknown as Product;
      await setCachedData(`cache:products:${activeOrgId}`, [...currentProducts, localProduct]);
    }
  });

  const { mutate: updateProduct } = useOfflineMutation(api.products.update, {
    offlineOp: { type: "product_update", mutationName: "api.products.update" },
    onOfflineQueue: async (args) => {
      const currentProducts = productsList || [];
      const updatedProducts = currentProducts.map(p => {
        if (p._id === args.productId) {
          return {
            ...p,
            name: args.name,
            description: args.description,
            price: args.price,
            cost: args.cost,
            qtyAvailable: args.qtyAvailable,
            type: args.type,
            addons: args.addons,
          };
        }
        return p;
      }) as unknown as Product[];
      await setCachedData(`cache:products:${activeOrgId}`, updatedProducts);
    }
  });

  const { mutate: removeProduct } = useOfflineMutation(api.products.remove, {
    offlineOp: { type: "product_delete", mutationName: "api.products.remove" },
    onOfflineQueue: async (args) => {
      const currentProducts = productsList || [];
      const updatedProducts = currentProducts.filter(p => p._id !== args.productId);
      await setCachedData(`cache:products:${activeOrgId}`, updatedProducts);
    }
  });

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
      const payload = {
        organisationId: activeOrgId as any,
        name: name.trim(),
        description: description.trim() || undefined,
        price: priceNum,
        cost: costNum,
        qtyAvailable: activeTab === "products" ? (qtyNum ?? 0) : undefined,
        type: (activeTab === "products" ? "product" : "service") as "product" | "service",
        addons: addonsArray,
      };

      if (editingItem) {
        // Edit flow
        if (!isOnline) {
          const editPayload = { ...payload, productId: editingItem._id as any };
          await addOfflineOpToQueue("product_update", "api.products.update", editPayload);
          
          const currentProducts = productsList || [];
          const updatedProducts = currentProducts.map(p => {
            if (p._id === editingItem._id) {
              return {
                ...p,
                name: name.trim(),
                description: description.trim() || undefined,
                price: priceNum,
                cost: costNum,
                qtyAvailable: activeTab === "products" ? (qtyNum ?? 0) : undefined,
                type: activeTab === "products" ? "product" : "service",
                addons: addonsArray,
              };
            }
            return p;
          });
          await setCachedData(`cache:products:${activeOrgId}`, updatedProducts);
          showToast(`${name} updated locally (operating offline) 📦`, "success");
          setModalOpen(false);
          resetForm();
          return;
        }

        const res = await updateProduct({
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
        if (res !== "queued_offline") {
          showToast(`${name} updated successfully`, "success");
        }
      } else {
        // Create flow
        const tempId = `offline_product_${Date.now()}`;
        const createPayload = { ...payload, tempId };

        if (!isOnline) {
          await addOfflineOpToQueue("product_create", "api.products.create", createPayload);
          
          const currentProducts = productsList || [];
          const localProduct = {
            _id: tempId,
            organisationId: activeOrgId,
            name: name.trim(),
            description: description.trim() || undefined,
            price: priceNum,
            cost: costNum,
            qtyAvailable: activeTab === "products" ? (qtyNum ?? 0) : undefined,
            type: activeTab === "products" ? "product" : "service",
            addons: addonsArray,
            _creationTime: Date.now(),
          };
          await setCachedData(`cache:products:${activeOrgId}`, [...currentProducts, localProduct]);
          showToast(`${name} added to catalogue locally (operating offline) 📦`, "success");
          setModalOpen(false);
          resetForm();
          return;
        }

        const res = await createProduct(createPayload);
        if (res !== "queued_offline") {
          showToast(`${name} added to catalogue`, "success");
        }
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
      if (!isOnline) {
        const payload = {
          organisationId: activeOrgId as any,
          productId: editingItem._id as any,
        };
        await addOfflineOpToQueue("product_delete", "api.products.remove", payload);
        
        const currentProducts = productsList || [];
        const updatedProducts = currentProducts.filter(p => p._id !== editingItem._id);
        await setCachedData(`cache:products:${activeOrgId}`, updatedProducts);
        
        showToast(`${name} deleted from catalogue locally (operating offline) 📦`, "success");
        setModalOpen(false);
        resetForm();
        return;
      }

      const res = await removeProduct({
        organisationId: activeOrgId as any,
        productId: editingItem._id as any,
      });
      if (res !== "queued_offline") {
        showToast(`${name} deleted from catalogue`, "success");
      }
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
        <Text variant="h3" weight="bold">Catalogue & Stock{isProductsOffline ? " (Offline)" : ""}</Text>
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
                      backgroundColor: theme.surface,
                      borderRadius: Radius.xl,
                      padding: Spacing.md
                    }
                  ]}
                >
                  <View row justify="space-between" align="center">
                    <View gap="xs" style={{ flex: 1, paddingRight: Spacing.sm }}>
                      <Text variant="body" weight="bold">{item.name}</Text>
                      {item.description ? (
                        <Text variant="caption" color="textSecondary" numberOfLines={1}>
                          {item.description}
                        </Text>
                      ) : null}
                    </View>
                    
                    <Text variant="body" weight="bold" color="primaryText">
                      R {price.toFixed(2)}
                    </Text>
                  </View>
                  
                  <View row justify="space-between" align="center" style={{ marginTop: Spacing.sm }}>
                    {activeTab === "products" ? (
                      <View 
                        row 
                        align="center" 
                        paddingX="md" 
                        paddingY="xs" 
                        rounded="full" 
                        style={{ backgroundColor: isLowStock ? theme.errorLight : theme.successLight }}
                      >
                        <Text 
                          variant="caption" 
                          weight="bold" 
                          style={{ 
                            color: isLowStock ? theme.error : theme.successText, 
                            fontSize: 10, 
                          }}
                        >
                          {isLowStock ? "Few stock left" : "In Stock"}: {item.qtyAvailable || 0}
                        </Text>
                      </View>
                    ) : (
                      <View bg="panel" rounded="full" paddingX="md" paddingY="xs">
                        <Text variant="caption" color="textSecondary" weight="bold" style={{ fontSize: 9 }}>
                          SERVICE
                        </Text>
                      </View>
                    )}

                    {item.addons && item.addons.length > 0 && (
                      <View bg="panel" rounded="full" paddingX="sm" paddingY="xs">
                        <Text variant="caption" color="textMuted" style={{ fontSize: 8 }}>
                          {item.addons.length} extras configured
                        </Text>
                      </View>
                    )}
                  </View>
                </Card>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Add / Edit Item sub-modal Overlay Sheet using native Gorhom BottomSheet */}
      <BottomSheet
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        snapPoints={["65%", "95%"]}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ width: "100%", flex: 1 }}
        >
          {/* Header */}
          <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">
                {editingItem ? "Edit Catalog Item" : "Create Catalog Record"}
              </Text>
              <Text variant="caption" color="textSecondary">
                Configure price and margin details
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
            contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl + 40 }}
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
              border={false}
              style={{
                padding: Spacing.md,
                borderRadius: Radius.xl,
                backgroundColor: calculatedProfit >= 0 
                  ? (isDark ? "#0A2F1D" : "#ECFDF5") 
                  : (isDark ? "#3F1D1D" : "#FEF2F2"),
                gap: Spacing.xs
              }}
            >
              <View row align="center" gap="sm">
                <Text style={{ fontSize: 18 }}>💰</Text>
                <Text variant="bodySm" weight="bold" color={calculatedProfit >= 0 ? "successText" : "error"}>
                  {calculatedProfit >= 0 
                    ? `You make R ${calculatedProfit.toFixed(2)} profit! (${calculatedMargin.toFixed(0)}% profit margin)`
                    : `Selling at a loss of R ${Math.abs(calculatedProfit).toFixed(2)}`}
                </Text>
              </View>
              <Text variant="caption" color="textSecondary" style={{ marginLeft: 26, fontSize: 11 }}>
                Based on supply cost of R {parseFloat(cost) || 0} and retail price of R {parseFloat(price) || 0}.
              </Text>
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
        </KeyboardAvoidingView>
      </BottomSheet>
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
