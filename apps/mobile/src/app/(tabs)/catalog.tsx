import React, { useState, useEffect } from "react";
import { StyleSheet, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Modal, KeyboardAvoidingView, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Search, Plus, Tag, X, Save, Trash2, Clock, Layers, TrendingUp, Archive, RefreshCw } from "lucide-react-native";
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
import { Tabs } from "@/components/ui/Tabs";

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
  archived?: boolean;
  stockHistory?: Array<{
    type: "addition" | "subtraction" | "correction";
    amount: number;
    prevQty: number;
    newQty: number;
    timestamp: number;
    reason?: string;
  }>;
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
        archived: args.archived || false,
        stockHistory: args.stockHistory || [],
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
            archived: args.archived,
            stockHistory: args.stockHistory,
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
      const updatedProducts = currentProducts.map(p => {
        if (p._id === args.productId) {
          return { ...p, archived: true };
        }
        return p;
      });
      await setCachedData(`cache:products:${activeOrgId}`, updatedProducts);
    }
  });

  // Tab State
  const [activeTab, setActiveTab] = useState<"products" | "services">("products");
  const [searchQuery, setSearchQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  // Sub-modal overlay states
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Product | null>(null);
  const [activeModalTab, setActiveModalTab] = useState<"general" | "pricing" | "stock">("general");

  // Form Fields State
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("0");
  const [qtyAvailable, setQtyAvailable] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Modifiers Added One-by-One State
  const [addons, setAddons] = useState<string[]>([]);
  const [newAddon, setNewAddon] = useState("");

  // Stock History popup and log states
  const [stockHistory, setStockHistory] = useState<any[]>([]);
  const [adjustmentPopupOpen, setAdjustmentPopupOpen] = useState(false);
  const [adjustmentType, setAdjustmentType] = useState<"addition" | "subtraction" | "correction">("addition");
  const [adjustmentQty, setAdjustmentQty] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");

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
    setAddons([]);
    setNewAddon("");
    setStockHistory([]);
    setAdjustmentPopupOpen(false);
    setErrors({});
    setEditingItem(null);
    setActiveModalTab("general");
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
    setAddons(item.addons || []);
    setNewAddon("");
    setStockHistory(item.stockHistory || []);
    setAdjustmentPopupOpen(false);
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
        addons: addons.length > 0 ? addons : undefined,
        stockHistory: activeTab === "products" ? stockHistory : undefined,
        archived: editingItem ? editingItem.archived : false,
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
                addons: addons.length > 0 ? addons : undefined,
                stockHistory: activeTab === "products" ? stockHistory : undefined,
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
          addons: addons.length > 0 ? addons : undefined,
          stockHistory: activeTab === "products" ? stockHistory : undefined,
          archived: editingItem.archived,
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
            addons: addons.length > 0 ? addons : undefined,
            stockHistory: activeTab === "products" ? stockHistory : undefined,
            archived: false,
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
        const updatedProducts = currentProducts.map(p => {
          if (p._id === editingItem._id) {
            return { ...p, archived: true };
          }
          return p;
        });
        await setCachedData(`cache:products:${activeOrgId}`, updatedProducts);
        
        showToast(`${name} archived locally (operating offline) 📦`, "success");
        setModalOpen(false);
        resetForm();
        return;
      }

      const res = await removeProduct({
        organisationId: activeOrgId as any,
        productId: editingItem._id as any,
      });
      if (res !== "queued_offline") {
        showToast(`${name} archived successfully`, "success");
      }
      setModalOpen(false);
      resetForm();
    } catch (err: any) {
      showToast(err.message || "Failed to archive item", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnarchiveItem = async () => {
    if (!editingItem || !activeOrgId) return;

    setIsSubmitting(true);
    try {
      if (!isOnline) {
        const payload = {
          organisationId: activeOrgId as any,
          productId: editingItem._id as any,
          name: name.trim(),
          description: description.trim() || undefined,
          price: parseFloat(price) || 0,
          cost: parseFloat(cost) || 0,
          qtyAvailable: activeTab === "products" ? (parseInt(qtyAvailable) || 0) : undefined,
          type: activeTab === "products" ? "product" : "service",
          addons: addons.length > 0 ? addons : undefined,
          stockHistory: activeTab === "products" ? stockHistory : undefined,
          archived: false,
        };
        await addOfflineOpToQueue("product_update", "api.products.update", payload);
        
        const currentProducts = productsList || [];
        const updatedProducts = currentProducts.map(p => {
          if (p._id === editingItem._id) {
            return { ...p, archived: false };
          }
          return p;
        });
        await setCachedData(`cache:products:${activeOrgId}`, updatedProducts);
        
        showToast(`${name} restored locally (operating offline) 📦`, "success");
        setModalOpen(false);
        resetForm();
        return;
      }

      await updateProduct({
        organisationId: activeOrgId as any,
        productId: editingItem._id as any,
        name: name.trim(),
        description: description.trim() || undefined,
        price: parseFloat(price) || 0,
        cost: parseFloat(cost) || 0,
        qtyAvailable: activeTab === "products" ? (parseInt(qtyAvailable) || 0) : undefined,
        type: activeTab === "products" ? "product" : "service",
        addons: addons.length > 0 ? addons : undefined,
        stockHistory: activeTab === "products" ? stockHistory : undefined,
        archived: false,
      });
      showToast(`${name} restored successfully`, "success");
      setModalOpen(false);
      resetForm();
    } catch (err: any) {
      showToast(err.message || "Failed to restore item", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter listings based on active tab, search query, and archive toggle
  const filteredItems = productsList?.filter(item => {
    const typeMatch = (item.type || "product") === (activeTab === "products" ? "product" : "service");
    const searchMatch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));
    const archiveMatch = showArchived ? true : !item.archived;
    return typeMatch && searchMatch && archiveMatch;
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

      {/* 3b. Archived Items Toggle */}
      <View paddingX="lg" style={{ marginTop: Spacing.sm }} row align="center" justify="space-between">
        <Text variant="caption" color="textSecondary" weight="medium">
          Filter: active items only
        </Text>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setShowArchived(!showArchived)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: Spacing.xs,
            paddingHorizontal: Spacing.sm,
            paddingVertical: 6,
            borderRadius: Radius.lg,
            borderWidth: 1,
            borderColor: showArchived ? theme.primary : theme.border,
            backgroundColor: showArchived ? theme.primaryLight : theme.panel,
          }}
        >
          <Archive size={12} color={showArchived ? theme.primaryText : theme.textMuted} />
          <Text 
            variant="caption" 
            weight="bold" 
            style={{ 
              color: showArchived ? theme.primaryText : theme.textSecondary,
              fontSize: 11
            }}
          >
            {showArchived ? "Archived Shown" : "Show Archived"}
          </Text>
        </TouchableOpacity>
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
                      padding: Spacing.md,
                      opacity: item.archived ? 0.6 : 1,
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
                    {item.archived ? (
                      <View bg="panel" rounded="full" paddingX="md" paddingY="xs" style={{ backgroundColor: theme.errorLight }}>
                        <Text variant="caption" color="error" weight="bold" style={{ fontSize: 9 }}>
                          ARCHIVED
                        </Text>
                      </View>
                    ) : activeTab === "products" ? (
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

      {/* Add / Edit Item sub-modal Overlay using React Native Modal with solid Tabs */}
      <Modal
        visible={modalOpen}
        animationType="slide"
        transparent={false}
        presentationStyle="pageSheet"
        onRequestClose={() => setModalOpen(false)}
      >
        <View flex style={{ backgroundColor: theme.background, padding: Spacing.lg }}>
          {/* Header */}
          <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="h3" weight="bold">
                {editingItem ? "Edit Catalog Item" : "Create Catalog Record"}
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

          {/* Form Tabs Navigation (Without signs/icons in tabs) */}
          <View style={{ marginBottom: Spacing.md }}>
            <Tabs
              tabs={[
                { key: "general", label: "General" },
                { key: "pricing", label: "Pricing" },
                ...(activeTab === "products" 
                  ? [{ key: "stock", label: "Inventory" }] 
                  : [])
              ]}
              activeTab={activeModalTab}
              onChange={(key) => setActiveModalTab(key as any)}
              variant="solid"
            />
          </View>

          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={{ flex: 1 }}
          >
            <ScrollView 
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}
              keyboardShouldPersistTaps="handled"
            >
              {activeModalTab === "general" && (
                <View gap="md">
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
                    multiline={true}
                    numberOfLines={3}
                  />

                  {/* Add-on Modifiers (One-by-One Addition Flow) */}
                  <View gap="xs" style={{ marginTop: Spacing.xs }}>
                    <Text variant="bodySm" weight="medium" color="textSecondary">Addon Modifiers</Text>
                    
                    {addons.length > 0 ? (
                      <View row style={{ flexWrap: "wrap", gap: Spacing.xs, marginVertical: Spacing.xs }}>
                        {addons.map((addon, index) => (
                          <View 
                            key={index} 
                            row 
                            align="center" 
                            rounded="full" 
                            paddingX="sm" 
                            paddingY="xs"
                            style={{ 
                              borderWidth: 1, 
                              borderColor: theme.border, 
                              backgroundColor: theme.panel,
                              gap: 6
                            }}
                          >
                            <Text variant="caption" color="text" style={{ fontSize: 11 }}>{addon}</Text>
                            <TouchableOpacity onPress={() => setAddons(addons.filter((_, idx) => idx !== index))}>
                              <X size={12} color={theme.error} />
                            </TouchableOpacity>
                          </View>
                        ))}
                      </View>
                    ) : (
                      <Text variant="caption" color="textMuted" style={{ marginVertical: Spacing.xs }}>
                        No modifiers configured yet. Add them one by one below.
                      </Text>
                    )}

                    <View row gap="sm" align="center" style={{ width: "100%", marginTop: Spacing.xs }}>
                      <Input
                        placeholder="e.g. Tire Shine (+R20)"
                        value={newAddon}
                        onChangeText={setNewAddon}
                        containerStyle={{ flex: 1 }}
                      />
                      <Button
                        variant="soft"
                        color="primary"
                        label="Add"
                        onPress={() => {
                          if (newAddon.trim()) {
                            setAddons([...addons, newAddon.trim()]);
                            setNewAddon("");
                          }
                        }}
                        style={{ height: 48, borderRadius: Radius["2xl"] }}
                      />
                    </View>
                  </View>
                </View>
              )}

              {activeModalTab === "pricing" && (
                <View gap="md">
                  {/* Pricing inputs on their own separate lines */}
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
                  />

                  {/* Real-time Margin Calculator Card (No Emoji, Lucid Icon, No Subtitle) */}
                  <Card 
                    border={false}
                    style={{
                      padding: Spacing.md,
                      borderRadius: Radius.xl,
                      backgroundColor: calculatedProfit >= 0 
                        ? (isDark ? "#0A2F1D" : "#ECFDF5") 
                        : (isDark ? "#3F1D1D" : "#FEF2F2"),
                      gap: Spacing.xs,
                      marginTop: Spacing.md
                    }}
                  >
                    <View row align="center" gap="sm">
                      <TrendingUp size={20} color={calculatedProfit >= 0 ? theme.successText : theme.error} />
                      <Text variant="bodySm" weight="bold" color={calculatedProfit >= 0 ? "successText" : "error"}>
                        {calculatedProfit >= 0 
                          ? `You make R ${calculatedProfit.toFixed(2)} profit! (${calculatedMargin.toFixed(0)}% profit margin)`
                          : `Selling at a loss of R ${Math.abs(calculatedProfit).toFixed(2)}`}
                      </Text>
                    </View>
                  </Card>
                </View>
              )}

              {activeModalTab === "stock" && activeTab === "products" && (
                <View gap="md">
                  <Card border style={{ padding: Spacing.md, borderRadius: Radius.xl, backgroundColor: theme.surface, gap: Spacing.sm }}>
                    <View row align="center" justify="space-between">
                      <Text variant="bodySm" weight="bold">Stock Status</Text>
                      <View 
                        row 
                        align="center" 
                        paddingX="md" 
                        paddingY="xs" 
                        rounded="full" 
                        style={{ backgroundColor: (parseInt(qtyAvailable) || 0) < 5 ? theme.errorLight : theme.successLight }}
                      >
                        <Text 
                          variant="caption" 
                          weight="bold" 
                          style={{ 
                            color: (parseInt(qtyAvailable) || 0) < 5 ? theme.error : theme.successText, 
                            fontSize: 11, 
                          }}
                        >
                          Current Stock Level: {qtyAvailable || "0"}
                        </Text>
                      </View>
                    </View>

                    <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />

                    <Button
                      variant="solid"
                      color="primary"
                      label="Record Stock Adjustment"
                      onPress={() => {
                        setAdjustmentQty("");
                        setAdjustmentReason("");
                        setAdjustmentType("addition");
                        setAdjustmentPopupOpen(true);
                      }}
                      style={{ borderRadius: Radius.xl, height: 44 }}
                    />
                  </Card>

                  {/* Chronological stock adjustment timeline ledger */}
                  <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
                    <Text variant="bodySm" weight="bold">Stock Adjustment History</Text>
                    <View style={{ height: 1, backgroundColor: theme.border }} />
                    {!stockHistory || stockHistory.length === 0 ? (
                      <View centered style={{ paddingVertical: Spacing.md }}>
                        <Clock size={24} color={theme.textMuted} />
                        <Text variant="caption" color="textMuted" style={{ marginTop: Spacing.xs }}>
                          No stock adjustments registered yet.
                        </Text>
                      </View>
                    ) : (
                      stockHistory.slice().reverse().map((log: any, index: number) => {
                        let typeColor: "successText" | "error" | "textMuted" = "successText";
                        let prefix = "";
                        if (log.type === "addition") {
                          typeColor = "successText";
                          prefix = "+";
                        } else if (log.type === "subtraction") {
                          typeColor = "error";
                          prefix = "-";
                        } else {
                          typeColor = "textMuted";
                        }

                        return (
                          <View 
                            key={index} 
                            style={{ 
                              borderBottomWidth: index === stockHistory.length - 1 ? 0 : 1, 
                              borderBottomColor: theme.border, 
                              paddingBottom: index === stockHistory.length - 1 ? 0 : Spacing.sm, 
                              marginBottom: index === stockHistory.length - 1 ? 0 : Spacing.sm 
                            }}
                          >
                            <View row justify="space-between" align="center">
                              <View row align="center" gap="xs">
                                <Text variant="bodySm" weight="bold" style={{ color: typeColor }}>
                                  {log.type === "correction" ? "PHYSICAL CORRECTION" : log.type.toUpperCase()}
                                </Text>
                                {log.reason ? <Text variant="caption" color="textMuted">({log.reason})</Text> : null}
                              </View>
                              <Text variant="bodySm" weight="bold" style={{ color: typeColor }}>
                                {prefix}{log.amount} items
                              </Text>
                            </View>
                            <View row justify="space-between" align="center" style={{ marginTop: 2 }}>
                              <Text variant="caption" color="textSecondary">
                                {new Date(log.timestamp).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}
                              </Text>
                              <Text variant="caption" color="textMuted">
                                Level: {log.prevQty} → {log.newQty}
                              </Text>
                            </View>
                          </View>
                        );
                      })
                    )}
                  </Card>
                </View>
              )}
            </ScrollView>

            {/* Persistent Footer Actions */}
            <View gap="sm" style={{ paddingVertical: Spacing.md, borderTopWidth: 0.5, borderTopColor: theme.border }}>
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
                editingItem.archived ? (
                  <Button
                    size="lg"
                    variant="soft"
                    color="success"
                    loading={isSubmitting}
                    iconLeft={<RefreshCw size={18} color={theme.success} />}
                    label="Unarchive / Restore Item"
                    onPress={handleUnarchiveItem}
                    style={{ borderRadius: Radius.xl, height: 48 }}
                  />
                ) : (
                  <Button
                    size="lg"
                    variant="soft"
                    color="error"
                    loading={isSubmitting}
                    iconLeft={<Archive size={18} color={theme.error} />}
                    label="Archive Item from Catalogue"
                    onPress={handleRemoveItem}
                    style={{ borderRadius: Radius.xl, height: 48 }}
                  />
                )
              )}
            </View>
          </KeyboardAvoidingView>
        </View>

        {/* Stock Adjustment Popup Modal */}
        <Modal
          visible={adjustmentPopupOpen}
          animationType="fade"
          transparent={true}
          onRequestClose={() => setAdjustmentPopupOpen(false)}
        >
          <View 
            flex 
            centered 
            style={{ 
              backgroundColor: "rgba(0,0,0,0.5)", 
              padding: Spacing.lg 
            }}
          >
            <Card 
              border 
              style={{ 
                width: "100%", 
                maxWidth: 380, 
                padding: Spacing.lg, 
                borderColor: theme.border,
                backgroundColor: theme.background,
                gap: Spacing.md
              }}
            >
              {/* PopUp Header */}
              <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
                <Text variant="body" weight="bold">Record Stock Adjustment</Text>
                <TouchableOpacity onPress={() => setAdjustmentPopupOpen(false)}>
                  <X size={16} color={theme.textMuted} />
                </TouchableOpacity>
              </View>

              {/* Selection buttons */}
              <View gap="sm">
                <Text variant="bodySm" weight="medium" color="textSecondary">Adjustment Method</Text>
                <View row gap="xs" style={{ width: "100%" }}>
                  {(["addition", "subtraction", "correction"] as const).map((method) => (
                    <TouchableOpacity
                      key={method}
                      activeOpacity={0.8}
                      onPress={() => setAdjustmentType(method)}
                      style={{
                        flex: 1,
                        paddingVertical: Spacing.sm,
                        alignItems: "center",
                        borderRadius: Radius.lg,
                        borderWidth: 1.5,
                        borderColor: adjustmentType === method ? theme.primary : theme.border,
                        backgroundColor: adjustmentType === method ? theme.primaryLight : theme.panel
                      }}
                    >
                      <Text 
                        variant="caption" 
                        weight="bold" 
                        style={{ 
                          color: adjustmentType === method ? theme.primaryText : theme.textSecondary,
                          fontSize: 11
                        }}
                      >
                        {method === "addition" ? "Restock (+)" 
                          : method === "subtraction" ? "Shrinkage (-)" 
                          : "Correction (=)"}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {/* Input fields */}
              <View gap="md">
                <Input
                  label="Adjustment Quantity"
                  placeholder="e.g. 10"
                  value={adjustmentQty}
                  onChangeText={setAdjustmentQty}
                  keyboardType="numeric"
                  autoFocus={true}
                />
                <Input
                  label="Reason / Reference (Optional)"
                  placeholder="e.g. Supplier delivery or damage"
                  value={adjustmentReason}
                  onChangeText={setAdjustmentReason}
                />
              </View>

              {/* Action Buttons */}
              <View row gap="sm" style={{ width: "100%", marginTop: Spacing.sm }}>
                <Button
                  variant="soft"
                  color="neutral"
                  label="Cancel"
                  style={{ flex: 1, borderRadius: Radius.xl }}
                  onPress={() => setAdjustmentPopupOpen(false)}
                />
                <Button
                  variant="solid"
                  color="primary"
                  label="Apply"
                  style={{ flex: 2, borderRadius: Radius.xl }}
                  onPress={() => {
                    const amount = parseInt(adjustmentQty);
                    if (isNaN(amount) || amount <= 0) {
                      showToast("Please enter a valid quantity", "error");
                      return;
                    }
                    const currentQty = parseInt(qtyAvailable) || 0;
                    let newQty = currentQty;
                    if (adjustmentType === "addition") {
                      newQty = currentQty + amount;
                    } else if (adjustmentType === "subtraction") {
                      newQty = Math.max(0, currentQty - amount);
                    } else {
                      newQty = amount;
                    }

                    const log = {
                      type: adjustmentType,
                      amount: amount,
                      prevQty: currentQty,
                      newQty: newQty,
                      timestamp: Date.now(),
                      reason: adjustmentReason.trim() || undefined,
                    };

                    setQtyAvailable(String(newQty));
                    setStockHistory([...stockHistory, log]);
                    setAdjustmentPopupOpen(false);
                    showToast("Stock adjustment applied", "success");
                  }}
                />
              </View>
            </Card>
          </View>
        </Modal>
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
  calculatorCard: {
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1.5,
    gap: Spacing.sm,
  },
});
