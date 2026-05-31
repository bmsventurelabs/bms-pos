import React, { useState, useEffect } from "react";
import { StyleSheet, TouchableOpacity, ScrollView, Platform, Vibration, TextInput, ActivityIndicator, Image, Dimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "convex/react";
import { Settings, Search, X, Check, ShoppingCart, Trash2, ChevronUp, Sparkles, Layers, Info, Package } from "lucide-react-native";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius, Shadows } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { useRouter } from "expo-router";
import { api } from "../../../../../convex/_generated/api";
import { CheckoutWizard } from "@/components/CheckoutWizard";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";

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
}

interface CartItem {
  product: Product;
  qty: number;
  selectedAddons: string[];
  pricePaid: number; // base price + selected addons cost
}

export default function PosHome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();

  const SCREEN_HEIGHT = Dimensions.get("window").height;
  const addonSheetHeight = SCREEN_HEIGHT * 0.52;

  // Queries & Context
  const user = useQuery(api.users.viewer);
  const { activeOrg, activeOrgId } = useOrganization();

  // Fetch catalogue list from Convex with offline AsyncStorage cache fallback
  const { data: productsList, isOfflineData: isProductsOffline } = useOfflineQuery<Product[]>(
    api.products.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:products:${activeOrgId}`
  );

  // Search & Segment Tab State
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"products" | "services">("products");

  // Cart State
  const [cart, setCart] = useState<CartItem[]>([]);

  // Modals / Bottom Sheets Control
  const [addonSheetOpen, setAddonSheetOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<Product | null>(null);
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);

  const [checkoutWizardOpen, setCheckoutWizardOpen] = useState(false);

  // User details
  const firstName = user?.firstName || "";
  const lastName = user?.lastName || "";
  const fullName = firstName && lastName ? `${firstName} ${lastName}` : (user?.name || "Cashier");

  const getRoleBadgeStyle = (role: string) => {
    switch (role) {
      case "owner":
        return { bg: "warningLight", text: "warningText", label: "Owner" };
      case "admin":
        return { bg: "primaryLight", text: "primaryText", label: "Admin" };
      case "cashier":
        return { bg: "successLight", text: "successText", label: "Cashier" };
      default:
        return { bg: "neutralLight", text: "textSecondary", label: "Member" };
    }
  };

  const roleStyle = getRoleBadgeStyle(activeOrg?.role || "member");

  // Vibration / Haptic Feedback Helper
  const triggerHaptic = () => {
    try {
      // Vibration completely disabled as requested
      // Vibration.vibrate(Platform.OS === "ios" ? 10 : 25);
    } catch (e) {
      // Safe fallback on Web / non-supported environments
    }
  };

  // Helper to parse addon price from string, e.g., "Tire Shine (+R20)" -> 20
  const parseAddonPrice = (addon: string): number => {
    const match = addon.match(/\+R?\s*(\d+(\.\d+)?)/i);
    return match ? parseFloat(match[1]) : 0;
  };

  // Cart Management Functions
  const addToCart = (product: Product, chosenAddons: string[] = [], customPrice?: number) => {
    triggerHaptic();

    // Determine target price (base price + sum of selected addons)
    const finalPrice = customPrice !== undefined
      ? customPrice
      : (product.price + chosenAddons.reduce((sum, addon) => sum + parseAddonPrice(addon), 0));

    setCart(prev => {
      // Check if exact same item with exact same addons already exists in cart
      const existingIndex = prev.findIndex(item =>
        item.product._id === product._id &&
        JSON.stringify(item.selectedAddons.sort()) === JSON.stringify(chosenAddons.sort())
      );

      if (existingIndex > -1) {
        const nextCart = [...prev];
        nextCart[existingIndex].qty += 1;
        return nextCart;
      } else {
        return [...prev, { product, qty: 1, selectedAddons: chosenAddons, pricePaid: finalPrice }];
      }
    });
  };

  const removeFromCart = (productId: string, chosenAddons: string[] = []) => {
    triggerHaptic();
    setCart(prev => {
      const existingIndex = prev.findIndex(item =>
        item.product._id === productId &&
        JSON.stringify(item.selectedAddons.sort()) === JSON.stringify(chosenAddons.sort())
      );

      if (existingIndex > -1) {
        const nextCart = [...prev];
        if (nextCart[existingIndex].qty > 1) {
          nextCart[existingIndex].qty -= 1;
        } else {
          nextCart.splice(existingIndex, 1);
        }
        return nextCart;
      }
      return prev;
    });
  };

  const deleteFromCart = (productId: string, chosenAddons: string[] = []) => {
    triggerHaptic();
    setCart(prev =>
      prev.filter(item =>
        !(item.product._id === productId &&
          JSON.stringify(item.selectedAddons.sort()) === JSON.stringify(chosenAddons.sort()))
      )
    );
  };

  const clearCart = () => {
    triggerHaptic();
    setCart([]);
    showToast("Cart cleared successfully", "info");
  };



  const handleCheckoutComplete = () => {
    setCart([]);
    setCheckoutWizardOpen(false);
  };

  // Addon sheet selection logic
  const handleLongPressService = (service: Product) => {
    if (service.addons && service.addons.length > 0) {
      triggerHaptic();
      setSelectedService(service);
      setSelectedAddons([]);
      setAddonSheetOpen(true);
    } else {
      // Fallback if no addons configured
      addToCart(service);
    }
  };

  const toggleAddonSelection = (addon: string) => {
    triggerHaptic();
    setSelectedAddons(prev =>
      prev.includes(addon) ? prev.filter(a => a !== addon) : [...prev, addon]
    );
  };

  const handleSaveAddonsSelection = () => {
    if (!selectedService) return;

    const calculatedPrice = selectedService.price + selectedAddons.reduce((sum, a) => sum + parseAddonPrice(a), 0);
    addToCart(selectedService, selectedAddons, calculatedPrice);
    setAddonSheetOpen(false);
    setSelectedService(null);
  };

  // Derive aggregates
  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const cartTotal = cart.reduce((sum, item) => sum + (item.pricePaid * item.qty), 0);

  // Filter listings based on active register tab and search query (and exclude archived items)
  const filteredCatalogItems = productsList?.filter(item => {
    const typeMatch = (item.type || "product") === (activeTab === "products" ? "product" : "service");
    const searchMatch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));
    const activeMatch = !item.archived;
    return typeMatch && searchMatch && activeMatch;
  });

  return (
    <View flex bg="background" style={{ paddingTop: insets.top }}>
      {/* 1. Sticky Navigation Header */}
      <View
        row
        align="center"
        justify="space-between"
        paddingX="lg"
        paddingY="sm"
        border="bottom"
        style={{ height: 56, borderBottomColor: theme.border }}
      >
        <View row align="center" gap="sm">
          {activeOrg?.logoUrl ? (
            <Image
              source={{ uri: activeOrg.logoUrl }}
              style={{ width: 34, height: 34, borderRadius: Radius.lg }}
              resizeMode="cover"
            />
          ) : (
            <View
              centered
              style={{
                width: 34,
                height: 34,
                borderRadius: Radius.lg,
                backgroundColor: theme.primary
              }}
            >
              <Text variant="body" weight="bold" color="white">
                {(activeOrg?.name || "B").charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ gap: 0 }}>
            <Text variant="bodySm" weight="bold" color="text">
              {activeOrg?.name || "BMS POS"}
            </Text>
            <Text variant="caption" color="textSecondary" style={{ fontSize: 11, marginTop: -1 }}>
              {firstName ? `${firstName.charAt(0)}.` : ""} {lastName || "Cashier"}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => router.push("/settings" as any)}
          style={{
            backgroundColor: theme.panel,
            width: 34,
            height: 34,
            borderRadius: Radius.full,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1,
            borderColor: theme.border
          }}
        >
          <Settings size={18} color={theme.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          padding: Spacing.lg,
          gap: Spacing.lg,
          paddingBottom: cartCount > 0 ? 100 : Spacing.xl
        }}
      >

        {/* 4. Search and Filter Bar */}
        <View
          row
          align="center"
          bg="panel"
          rounded="full"
          paddingX="md"
          style={{ height: 48, borderWidth: 1, borderColor: theme.border }}
        >
          <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
          <TextInput
            placeholder={activeTab === "products" ? "Search items to sell..." : "Search services..."}
            placeholderTextColor={theme.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={{ flex: 1, color: theme.text, fontSize: 14 }}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery("")}>
              <X size={16} color={theme.textMuted} style={{ padding: 4 }} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* 5. Segmented Register Tabs */}
        <View row bg="panel" rounded="full" padding="xs" style={{ width: "100%", height: 44 }}>
          <TouchableOpacity
            activeOpacity={0.8}
            style={{
              flex: 1,
              borderRadius: Radius.full,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: activeTab === "products" ? theme.surface : "transparent"
            }}
            onPress={() => setActiveTab("products")}
          >
            <Text variant="bodySm" weight="bold" color={activeTab === "products" ? "primaryText" : "textSecondary"}>
              Products
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.8}
            style={{
              flex: 1,
              borderRadius: Radius.full,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: activeTab === "services" ? theme.surface : "transparent"
            }}
            onPress={() => setActiveTab("services")}
          >
            <Text variant="bodySm" weight="bold" color={activeTab === "services" ? "primaryText" : "textSecondary"}>
              Services
            </Text>
          </TouchableOpacity>
        </View>

        {/* 6. Active Catalogue Grid Listing */}
        {productsList === undefined ? (
          <View centered style={{ paddingVertical: Spacing.xl }}>
            <ActivityIndicator size="large" color={theme.primary} />
          </View>
        ) : filteredCatalogItems && filteredCatalogItems.length === 0 ? (
          <View centered gap="sm" style={{ paddingVertical: Spacing.xl * 1.5 }}>
            <Info size={28} color={theme.textMuted} />
            <Text variant="body" weight="bold" color="textSecondary">No items found</Text>
            <Text variant="caption" color="textMuted">
              Add products or services in the Catalog tab to begin.
            </Text>
          </View>
        ) : (
          <View style={styles.catalogGrid}>
            {filteredCatalogItems?.map((item) => {
              const qtyInCart = cart
                .filter(cartItem => cartItem.product._id === item._id)
                .reduce((sum, cartItem) => sum + cartItem.qty, 0);

              const hasSelectedItems = qtyInCart > 0;

              return (
                <TouchableOpacity
                  key={item._id}
                  activeOpacity={0.85}
                  onPress={() => addToCart(item)}
                  onLongPress={activeTab === "services" ? () => handleLongPressService(item) : undefined}
                  style={styles.gridItemWrapper}
                >
                  <Card
                    border={!hasSelectedItems}
                    style={[
                      styles.gridCard,
                      {
                        padding: 0,
                        borderColor: hasSelectedItems ? theme.primary : theme.border,
                        backgroundColor: hasSelectedItems ? (isDark ? "#0A2E45" : "#EFFBFF") : theme.surface,
                        borderWidth: hasSelectedItems ? 1.5 : 1,
                      }
                    ]}
                  >
                    {/* Product Image or Placeholder */}
                    <View style={styles.gridImageContainer}>
                      {item.imageUrl ? (
                        <Image
                          source={{ uri: item.imageUrl }}
                          style={styles.gridImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <View
                          centered
                          style={[
                            styles.gridImagePlaceholder,
                            { backgroundColor: isDark ? theme.panel : "#F3F4F6" }
                          ]}
                        >
                          <Package size={28} color={theme.textMuted} />
                        </View>
                      )}

                      {/* Cart badge overlay */}
                      {hasSelectedItems && (
                        <View
                          centered
                          style={[
                            styles.gridCartBadge,
                            { backgroundColor: theme.primary }
                          ]}
                        >
                          <Text variant="caption" weight="bold" color="white" style={{ fontSize: 10 }}>
                            {qtyInCart}
                          </Text>
                        </View>
                      )}
                    </View>

                    {/* Item Info */}
                    <View style={{ paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, gap: 4 }}>
                      <Text variant="bodySm" weight="bold" color="text" numberOfLines={1}>
                        {item.name}
                      </Text>
                      <View row align="center" justify="space-between">
                        <Text variant="bodySm" weight="bold" color={hasSelectedItems ? "primaryText" : "text"}>
                          R {item.price.toFixed(2)}
                        </Text>
                        {activeTab === "products" ? (
                          <Text
                            variant="caption"
                            weight="semibold"
                            style={{
                              color: (item.qtyAvailable || 0) < 5 ? theme.error : theme.successText,
                              fontSize: 9
                            }}
                          >
                            {(item.qtyAvailable || 0) < 5 ? "Low" : ""} {item.qtyAvailable || 0} left
                          </Text>
                        ) : item.addons && item.addons.length > 0 ? (
                          <View row align="center" gap="xs">
                            <Sparkles size={8} color={theme.textSecondary} />
                            <Text variant="caption" color="textSecondary" style={{ fontSize: 9 }}>
                              {item.addons.length} extras
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  </Card>
                </TouchableOpacity>
              );
            })}
          </View>
        )}


      </ScrollView>

      {/* ========================================================
          8. PREMIUM STICKY FLOATING CHECKOUT SUMMARY FOOTER
          ======================================================== */}
      {cartCount > 0 && !checkoutWizardOpen && (
        <Animated.View
          entering={FadeInDown.duration(300)}
          exiting={FadeOutDown.duration(250)}
          style={[
            styles.floatingFooterContainer,
            {
              bottom: Platform.OS === "ios" ? 10 : 12,
              paddingHorizontal: Spacing.lg
            }
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => setCheckoutWizardOpen(true)}
            style={[
              styles.floatingButton,
              {
                backgroundColor: theme.success, // Rich tactile success mint green
                shadowColor: theme.success,
                borderRadius: Radius.full,
                ...Shadows.lg
              }
            ]}
          >
            <View row align="center" justify="space-between" style={{ width: "100%", height: 54, paddingHorizontal: Spacing.lg }}>
              <View row align="center" gap="sm">
                <View bg="transparent" centered rounded="full" style={{ backgroundColor: "#FFFFFF", width: 30, height: 30, opacity: 0.9 }}>
                  <ShoppingCart size={15} color={theme.success} />
                </View>
                <Text variant="body" weight="bold" color="white">
                  View Order
                </Text>
              </View>

              <View row align="center" gap="sm">
                <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: "rgba(255, 255, 255, 0.2)" }}>
                  <Text variant="caption" color="white" weight="bold" style={{ fontSize: 10 }}>
                    {cartCount} {cartCount === 1 ? "item" : "items"}
                  </Text>
                </View>
                <Text variant="body" weight="bold" color="white" style={{ fontSize: 16 }}>
                  R {cartTotal.toFixed(2)}
                </Text>
                <ChevronUp size={18} color="white" />
              </View>
            </View>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* ========================================================
          9. SERVICE MODIFIERS ADDONS BOTTOM SHEET
          ======================================================== */}
      <BottomSheet
        isOpen={addonSheetOpen}
        onClose={() => setAddonSheetOpen(false)}
        snapPoints={["60%"]}
      >
        {selectedService && (
          <View flex style={{ height: addonSheetHeight }}>
            <View flex style={{ justifyContent: "space-between", height: "100%" }}>
              <View flex style={{ flex: 1 }}>
                {/* Header */}
                <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
                  <View gap="xs">
                    <Text variant="body" weight="bold">{selectedService.name} Extras</Text>
                    <Text variant="caption" color="textSecondary">
                      Select service extras (Base: R {selectedService.price.toFixed(2)})
                    </Text>
                  </View>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => setAddonSheetOpen(false)}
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
                  style={{ flex: 1 }}
                  contentContainerStyle={{ gap: Spacing.sm, paddingVertical: Spacing.xs }}
                >
                  {selectedService.addons?.map((addon, index) => {
                    const isSelected = selectedAddons.includes(addon);
                    const addonPrice = parseAddonPrice(addon);

                    return (
                      <TouchableOpacity
                        key={index}
                        activeOpacity={0.8}
                        onPress={() => toggleAddonSelection(addon)}
                        style={[
                          styles.addonOptionCard,
                          {
                            borderColor: isSelected ? theme.success : theme.border,
                            backgroundColor: isSelected ? (isDark ? "#064E3B" : "#ECFDF5") : theme.surface,
                          }
                        ]}
                      >
                        <View row justify="space-between" align="center">
                          <View row align="center" gap="sm">
                            <View
                              centered
                              rounded="md"
                              style={{
                                width: 20,
                                height: 20,
                                borderWidth: 1.5,
                                borderColor: isSelected ? theme.success : theme.textMuted,
                                backgroundColor: isSelected ? theme.success : "transparent"
                              }}
                            >
                              {isSelected && <Check size={12} color="white" />}
                            </View>
                            <Text variant="bodySm" weight="semibold" color="text">
                              {addon}
                            </Text>
                          </View>

                          <Text variant="bodySm" weight="bold" color="primaryText">
                            + R {addonPrice.toFixed(2)}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              <View style={{ marginTop: Spacing.md }}>
                <View style={{ height: 1, backgroundColor: theme.border, marginBottom: Spacing.sm }} />

                {/* Calculations and CTA */}
                <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md }}>
                  <Text variant="bodySm" color="textSecondary" weight="medium">
                    Total Price Yield:
                  </Text>
                  <Text variant="h2" weight="bold" color="successText">
                    R {(selectedService.price + selectedAddons.reduce((sum, a) => sum + parseAddonPrice(a), 0)).toFixed(2)}
                  </Text>
                </View>

                <Button
                  size="lg"
                  variant="solid"
                  color="primary"
                  label={`Add Service with Extras (+R ${(selectedService.price + selectedAddons.reduce((sum, a) => sum + parseAddonPrice(a), 0)).toFixed(2)})`}
                  onPress={handleSaveAddonsSelection}
                  style={{ borderRadius: Radius.xl, height: 48 }}
                />
              </View>
            </View>
          </View>
        )}
      </BottomSheet>

      <CheckoutWizard
        isOpen={checkoutWizardOpen}
        onClose={() => setCheckoutWizardOpen(false)}
        cart={cart}
        total={cartTotal}
        onComplete={handleCheckoutComplete}
        addToCart={addToCart as any}
        removeFromCart={removeFromCart as any}
        deleteFromCart={deleteFromCart as any}
        clearCart={clearCart}
      />
    </View>
  );
}

const SCREEN_WIDTH = Dimensions.get("window").width;
const GRID_GAP = Spacing.sm;
const GRID_PADDING = Spacing.lg;
const GRID_ITEM_WIDTH = (SCREEN_WIDTH - (GRID_PADDING * 2) - GRID_GAP) / 2;

const styles = StyleSheet.create({
  catalogGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GRID_GAP,
  },
  gridItemWrapper: {
    width: GRID_ITEM_WIDTH,
  },
  gridCard: {
    borderRadius: Radius.lg,
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  gridImageContainer: {
    width: "100%",
    height: GRID_ITEM_WIDTH * 0.65,
    position: "relative",
  },
  gridImage: {
    width: "100%",
    height: "100%",
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
  },
  gridImagePlaceholder: {
    width: "100%",
    height: "100%",
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
  },
  gridCartBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    minWidth: 20,
    height: 20,
    borderRadius: 11,
    paddingHorizontal: 4,
  },
  floatingFooterContainer: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 99,
  },
  floatingButton: {
    borderRadius: Radius["2xl"],
    overflow: "hidden",
    height: 52,
    justifyContent: "center",
  },
  addonOptionCard: {
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1,
    shadowColor: "#000000",
    shadowOpacity: 0.01,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  qtyButton: {
    width: 24,
    height: 24,
    borderRadius: Radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0.5,
    borderColor: "rgba(0,0,0,0.05)",
  }
});
