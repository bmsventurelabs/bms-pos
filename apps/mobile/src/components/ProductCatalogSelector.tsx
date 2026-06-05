import React, { useState, useMemo } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Dimensions, ActivityIndicator, Image } from "react-native";
import { Search, Plus, Minus, Check, Tag, ChevronRight, Sparkles, Layers, Package } from "lucide-react-native";
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from "react-native-reanimated";
import { View } from "./ui/View";
import { Text } from "./ui/Text";
import { Input } from "./ui/Input";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOrganization } from "@/context/OrganizationContext";
import { useToast } from "./ui/Toast";
import { api } from "../../../../convex/_generated/api";
import { Spacing, Radius, Shadows } from "./ui/theme";
import { useThemeColors } from "./ui/theme-provider";
import { formatCurrency } from "@/lib/formatters";
import { BottomSheet } from "./ui/BottomSheet";

const normalizeAddon = (a: any): Addon => {
  if (typeof a === "string") {
    const priceRegex = /\(\+?R?(\d+(\.\d{1,2})?)/;
    const match = a.match(priceRegex);
    if (match) {
      return { name: a.slice(0, match.index).trim(), price: parseFloat(match[1]), cost: 0 };
    }
    return { name: a, price: 0, cost: 0 };
  }
  return { name: a.name, price: a.price, cost: a.cost || 0 };
};

export interface Addon {
  name: string;
  price: number;
  cost?: number;
}

export interface Product {
  _id: string;
  name: string;
  description?: string;
  price: number;
  cost?: number;
  type?: "product" | "service";
  addons?: Addon[];
  imageUrl?: string;
  qtyAvailable?: number;
}

export interface SelectedItem {
  product: Product;
  qty: number;
  selectedAddons: string[];
  pricePaid: number;
}

interface ProductCatalogSelectorProps {
  onSelectItems: (items: SelectedItem[]) => void;
  activeItems: SelectedItem[];
}

// Reanimated Animated Button for premium tap micro-animations
const ScaleButton: React.FC<{
  onPress: () => void;
  children: React.ReactNode;
  style?: any;
}> = ({ onPress, children, style }) => {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    scale.value = withSpring(0.92, { damping: 10, stiffness: 200 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 10, stiffness: 200 });
    onPress();
  };

  return (
    <Animated.View style={[animatedStyle, style]}>
      <TouchableOpacity
        activeOpacity={0.9}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={styles.fillTouch}
      >
        {children}
      </TouchableOpacity>
    </Animated.View>
  );
};

export const ProductCatalogSelector: React.FC<ProductCatalogSelectorProps> = ({
  onSelectItems,
  activeItems,
}) => {
  const theme = useThemeColors();
  const { showToast } = useToast();
  const { activeOrgId } = useOrganization();

  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<"all" | "product" | "service">("all");
  const [selectedProductForAddons, setSelectedProductForAddons] = useState<Product | null>(null);
  const [tempSelectedAddons, setTempSelectedAddons] = useState<string[]>([]);

  // Load product catalog offline-first
  const { data: products, isOfflineData } = useOfflineQuery<Product[]>(
    api.products.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:products:${activeOrgId}`
  );

  const filteredProducts = useMemo(() => {
    if (!products) return [];
    return products.filter((p) => {
      // Archive filter (only show non-archived items)
      if ((p as any).archived) return false;

      const matchesSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.description && p.description.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesType =
        filterType === "all" || p.type === filterType;

      return matchesSearch && matchesType;
    });
  }, [products, searchQuery, filterType]);

  const handleAddItem = (product: Product, addons: string[] = []) => {
    const existingIndex = activeItems.findIndex(
      (item) =>
        item.product._id === product._id &&
        JSON.stringify(item.selectedAddons.sort()) === JSON.stringify(addons.sort())
    );

    const productAddons = (product.addons || []).map(normalizeAddon);
    const addonsTotal = addons.reduce((sum, name) => {
      const found = productAddons.find(a => a.name === name);
      return sum + (found?.price || 0);
    }, 0);
    const pricePaid = product.price + addonsTotal;

    let updated = [...activeItems];
    if (existingIndex > -1) {
      updated[existingIndex] = {
        ...updated[existingIndex],
        qty: updated[existingIndex].qty + 1,
      };
    } else {
      updated.push({
        product,
        qty: 1,
        selectedAddons: addons,
        pricePaid,
      });
    }
    onSelectItems(updated);
  };

  const handleRemoveItem = (product: Product, addons: string[] = []) => {
    const existingIndex = activeItems.findIndex(
      (item) =>
        item.product._id === product._id &&
        JSON.stringify(item.selectedAddons.sort()) === JSON.stringify(addons.sort())
    );

    if (existingIndex === -1) return;

    let updated = [...activeItems];
    if (updated[existingIndex].qty > 1) {
      updated[existingIndex] = {
        ...updated[existingIndex],
        qty: updated[existingIndex].qty - 1,
      };
    } else {
      updated.splice(existingIndex, 1);
    }
    onSelectItems(updated);
  };

  const handleOpenAddons = (product: Product) => {
    // Find active addons if already added once
    const activeItem = activeItems.find((item) => item.product._id === product._id);
    setTempSelectedAddons(activeItem ? activeItem.selectedAddons : []);
    setSelectedProductForAddons(product);
  };

  const handleConfirmAddons = () => {
    if (!selectedProductForAddons) return;
    
    // Add the product with the chosen addons
    handleAddItem(selectedProductForAddons, tempSelectedAddons);
    setSelectedProductForAddons(null);
  };

  const toggleTempAddon = (addon: string) => {
    setTempSelectedAddons((prev) =>
      prev.includes(addon) ? prev.filter((a) => a !== addon) : [...prev, addon]
    );
  };

  if (products === undefined) {
    return (
      <View centered padding="xl">
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Search Input Bar */}
      <View row gap="sm" align="center" style={{ marginBottom: Spacing.md }}>
        <View style={{ flex: 1 }}>
          <Input
            placeholder="Search items by name..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            iconLeft={<Search size={16} color={theme.textMuted} />}
          />
        </View>
      </View>

      {/* Filter Chips Bar */}
      <View row gap="xs" style={{ marginBottom: Spacing.md }}>
        {(["all", "product", "service"] as const).map((type) => {
          const isActive = filterType === type;
          return (
            <TouchableOpacity
              key={type}
              activeOpacity={0.7}
              onPress={() => setFilterType(type)}
              style={[
                styles.chip,
                {
                  backgroundColor: isActive ? theme.primary : theme.panel,
                  borderColor: isActive ? theme.primary : theme.border,
                },
              ]}
            >
              <Text
                variant="caption"
                weight="bold"
                color={isActive ? "white" : "textSecondary"}
                style={{ textTransform: "capitalize" }}
              >
                {type === "all" ? "All Items" : `${type}s`}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Dynamic Products Grid List */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: Spacing.sm }}
        style={{ flex: 1 }}
      >
        {filteredProducts.length === 0 ? (
          <View centered padding="xl" gap="sm">
            <Tag size={24} color={theme.textMuted} />
            <Text variant="bodySm" color="textMuted">
              No products or services found.
            </Text>
          </View>
        ) : (
          filteredProducts.map((product) => {
            const hasAddons = product.addons && product.addons.length > 0;
            
            // Sum quantities of this product across all addon configurations
            const quantityAdded = activeItems
              .filter((item) => item.product._id === product._id)
              .reduce((sum, item) => sum + item.qty, 0);

            return (
              <Card
                key={product._id}
                border
                style={[
                  styles.productCard,
                  {
                    backgroundColor: theme.panel,
                    borderColor: quantityAdded > 0 ? theme.primary : theme.border,
                  },
                ]}
              >
                <View row align="center" gap="md" style={{ width: "100%" }}>
                  {/* Product Image or Placeholder */}
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: Radius.md,
                      overflow: "hidden",
                      backgroundColor: theme.surface,
                      alignItems: "center",
                      justifyContent: "center",
                      borderWidth: 0.5,
                      borderColor: theme.border,
                    }}
                  >
                    {product.imageUrl ? (
                      <Image
                        source={{ uri: product.imageUrl }}
                        style={{ width: "100%", height: "100%" }}
                        resizeMode="cover"
                      />
                    ) : (
                      <Package size={20} color={theme.textMuted} />
                    )}
                  </View>

                  {/* Name and Price Details */}
                  <View style={{ flex: 1 }}>
                    <View row align="center" gap="xs">
                      <Text variant="bodySm" weight="bold">
                        {product.name}
                      </Text>
                      {product.type === "service" && (
                        <View
                          bg="secondaryLight"
                          paddingX="xs"
                          rounded="full"
                          style={{ borderWidth: 0.5, borderColor: theme.secondary }}
                        >
                          <Text variant="caption" color="secondaryText" style={{ fontSize: 8 }}>
                            Service
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text variant="caption" color="textSecondary" weight="medium">
                      {formatCurrency(product.price)}
                      {product.cost !== undefined && product.cost > 0 && (
                        <Text variant="caption" color="textMuted" style={{ fontSize: 10 }}>
                          {" • "}Cost: {formatCurrency(product.cost)} (Margin: {product.price > 0 ? Math.round(((product.price - product.cost) / product.price) * 100) : 0}%)
                        </Text>
                      )}
                    </Text>
                  </View>

                  {/* Quantity Actions / Increments */}
                  {quantityAdded > 0 ? (
                    <View row align="center" gap="sm">
                      {hasAddons ? (
                        <TouchableOpacity
                          activeOpacity={0.7}
                          onPress={() => handleOpenAddons(product)}
                          style={[
                            styles.addonsBtn,
                            {
                              backgroundColor: theme.background,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <Layers size={12} color={theme.primary} />
                          <Text variant="caption" color="primary" weight="bold">
                            Extras ({quantityAdded})
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <View row align="center" gap="xs" style={styles.quantityContainer}>
                          <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => handleRemoveItem(product)}
                            style={[styles.qtyBtn, { backgroundColor: theme.background }]}
                          >
                            <Minus size={12} color={theme.text} />
                          </TouchableOpacity>
                          <Text variant="bodySm" weight="bold" style={{ minWidth: 20, textAlign: "center" }}>
                            {quantityAdded}
                          </Text>
                          <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => handleAddItem(product)}
                            style={[styles.qtyBtn, { backgroundColor: theme.background }]}
                          >
                            <Plus size={12} color={theme.text} />
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  ) : (
                    <ScaleButton
                      onPress={() => (hasAddons ? handleOpenAddons(product) : handleAddItem(product))}
                      style={[
                        styles.addBtn,
                        {
                          backgroundColor: theme.primaryLight,
                          borderColor: theme.primary,
                        },
                      ]}
                    >
                      <Plus size={14} color={theme.primaryText} />
                      <Text variant="caption" weight="bold" color="primaryText">
                        Add
                      </Text>
                    </ScaleButton>
                  )}
                </View>

                {/* Sub-list of configured active addons for this product */}
                {quantityAdded > 0 &&
                  activeItems
                    .filter((item) => item.product._id === product._id && item.selectedAddons.length > 0)
                    .map((item, idx) => (
                      <View
                        key={idx}
                        row
                        justify="space-between"
                        align="center"
                        style={[
                          styles.addonsSubcard,
                          {
                            borderTopWidth: 1,
                            borderTopColor: theme.border,
                            paddingTop: Spacing.xs,
                            marginTop: Spacing.xs,
                          },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text variant="caption" color="textMuted" style={{ fontSize: 10 }}>
                            + {item.selectedAddons.join(", ")}
                          </Text>
                        </View>
                        <View row align="center" gap="xs">
                          <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => handleRemoveItem(product, item.selectedAddons)}
                            style={[styles.qtyBtnXs, { backgroundColor: theme.background }]}
                          >
                            <Minus size={10} color={theme.text} />
                          </TouchableOpacity>
                          <Text variant="caption" weight="bold">
                            {item.qty}
                          </Text>
                          <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => handleAddItem(product, item.selectedAddons)}
                            style={[styles.qtyBtnXs, { backgroundColor: theme.background }]}
                          >
                            <Plus size={10} color={theme.text} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
              </Card>
            );
          })
        )}
      </ScrollView>

      {/* AddonSelector Slide-up Glassmorphic Drawer Sheet */}
      <BottomSheet
        isOpen={selectedProductForAddons !== null}
        onClose={() => setSelectedProductForAddons(null)}
        snapPoints={["60%", "85%"]}
        portal
      >
        {selectedProductForAddons && (
          <View flex style={{ gap: Spacing.md }}>
            <View row justify="space-between" align="center" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
              <View>
                <Text variant="body" weight="bold">Customize {selectedProductForAddons.name}</Text>
                <Text variant="caption" color="textMuted">Select extra toppings or addons</Text>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
              {(selectedProductForAddons.addons || []).map(normalizeAddon).map((addon) => {
                const isSelected = tempSelectedAddons.includes(addon.name);

                return (
                  <TouchableOpacity
                    key={addon.name}
                    activeOpacity={0.7}
                    onPress={() => toggleTempAddon(addon.name)}
                    style={[
                      styles.addonOption,
                      {
                        backgroundColor: theme.panel,
                        borderColor: isSelected ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <View row align="center" justify="space-between" style={{ width: "100%" }}>
                      <View row align="center" gap="sm">
                        <View
                          centered
                          style={[
                            styles.checkbox,
                            {
                              borderColor: isSelected ? theme.primary : theme.textMuted,
                              backgroundColor: isSelected ? theme.primary : "transparent",
                            },
                          ]}
                        >
                          {isSelected && <Check size={10} color="white" />}
                        </View>
                        <View>
                          <Text variant="bodySm" weight="medium">
                            {addon.name}
                          </Text>
                          {addon.cost !== undefined && addon.cost > 0 && (
                            <Text variant="caption" color="textMuted" style={{ fontSize: 10, marginTop: 2 }}>
                              Cost: {formatCurrency(addon.cost)} • Margin: {addon.price > 0 ? Math.round(((addon.price - addon.cost) / addon.price) * 100) : 0}%
                            </Text>
                          )}
                        </View>
                      </View>
                      {addon.price > 0 && (
                        <Text variant="caption" color="textSecondary" weight="medium">
                          +{formatCurrency(addon.price, { compact: true })}
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Button
              size="lg"
              variant="solid"
              color="primary"
              label="Add Customization"
              onPress={handleConfirmAddons}
              style={{ borderRadius: Radius.xl, height: 48, marginTop: Spacing.sm }}
            />
          </View>
        )}
      </BottomSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: "100%",
  },
  fillTouch: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    height: "100%",
    paddingHorizontal: Spacing.sm,
  },
  chip: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  productCard: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.xl,
    gap: Spacing.xs,
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.xs,
    height: 32,
    width: 60,
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: "hidden",
  },
  quantityContainer: {
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.05)",
    borderRadius: Radius.lg,
    padding: 2,
  },
  qtyBtn: {
    width: 24,
    height: 24,
    borderRadius: Radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyBtnXs: {
    width: 18,
    height: 18,
    borderRadius: Radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  addonsBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: Spacing.sm,
    height: 28,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  addonsSubcard: {
    width: "100%",
  },
  addonOption: {
    flexDirection: "row",
    alignItems: "center",
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1,
  },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: Radius.xs,
    borderWidth: 1.5,
  },
});
