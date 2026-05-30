import React, { useState, useEffect } from "react";
import { StyleSheet, TouchableOpacity, ScrollView, Platform, Vibration, TextInput, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery } from "convex/react";
import { TrendingUp, Users, Settings, Plus, Search, X, Check, ShoppingCart, Trash2, ChevronUp, Sparkles, Layers, Info } from "lucide-react-native";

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

  const [cartSheetOpen, setCartSheetOpen] = useState(false);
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
      // Gentle vibration feedback on native platforms
      Vibration.vibrate(Platform.OS === "ios" ? 10 : 25);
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

    showToast(`${product.name} added to cart`, "success");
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

  // Complete Order Checkout Flow (Build 13)
  const handleProceedToPayment = () => {
    triggerHaptic();
    setCartSheetOpen(false);
    setCheckoutWizardOpen(true);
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

  // Filter listings based on active register tab and search query
  const filteredCatalogItems = productsList?.filter(item => {
    const typeMatch = (item.type || "product") === (activeTab === "products" ? "product" : "service");
    const searchMatch = item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (item.description && item.description.toLowerCase().includes(searchQuery.toLowerCase()));
    return typeMatch && searchMatch;
  });

  return (
    <View flex bg="background" style={{ paddingTop: insets.top }}>
      {/* 1. Sticky Navigation Header */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        paddingY="md"
        border="bottom"
        style={{ height: 60, borderBottomColor: theme.border }}
      >
        <View row align="center" gap="md">
          <View>
            <Text variant="body" weight="bold" color="text">
              {activeOrg?.name || "BMS POS"}
            </Text>
            <Text variant="caption" color="textSecondary" weight="medium">
              {activeOrg?.businessType ? activeOrg.businessType.toUpperCase() : "SPAZA"} REGISTER
            </Text>
          </View>
        </View>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => router.push("/settings" as any)}
          style={{ 
            backgroundColor: theme.panel, 
            width: 38, 
            height: 38, 
            borderRadius: Radius.full, 
            alignItems: "center", 
            justifyContent: "center",
            borderWidth: 1,
            borderColor: theme.border
          }}
        >
          <Settings size={20} color={theme.text} />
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
        {/* 2. Welcome Banner Card */}
        <Card shadow="md" rounded="2xl" style={{ padding: Spacing.lg, borderWidth: 0, backgroundColor: isDark ? theme.surface : "#EFFBFF" }}>
          <View gap="md">
            <View row justify="space-between" align="center">
              <View>
                <Text variant="h3" weight="bold">
                  Howit, {firstName || "Cashier"}! 👋
                </Text>
                <Text variant="bodySm" color="textSecondary" style={{ marginTop: 2 }}>
                  Let's make some customers happy today! ✨
                </Text>
              </View>
              <View 
                row 
                align="center" 
                paddingX="md" 
                paddingY="xs" 
                rounded="full" 
                bg={roleStyle.bg as any}
              >
                <Text variant="caption" weight="bold" color={roleStyle.text as any} style={{ textTransform: "uppercase", fontSize: 9 }}>
                  {roleStyle.label}
                </Text>
              </View>
            </View>

            {/* Quick stats panel */}
            <View row gap="md" style={{ marginTop: Spacing.xs }}>
              <View flex bg={isDark ? "panel" : "primaryLight"} rounded="xl" padding="md" style={{ borderLeftWidth: 4, borderLeftColor: theme.primary }}>
                <Text variant="caption" color="textSecondary" weight="bold">Today's sales</Text>
                <Text variant="h2" weight="bold" color="primaryText" style={{ marginTop: 4 }}>R0.00</Text>
              </View>
              <View flex bg={isDark ? "panel" : "successLight"} rounded="xl" padding="md" style={{ borderLeftWidth: 4, borderLeftColor: theme.success }}>
                <Text variant="caption" color="textSecondary" weight="bold">Orders completed</Text>
                <Text variant="h2" weight="bold" color="successText" style={{ marginTop: 4 }}>0</Text>
              </View>
            </View>
          </View>
        </Card>

        {/* 3. Register Sales Catalog Section Title */}
        <View row align="center" justify="space-between" style={{ marginTop: Spacing.xs }}>
          <View>
            <Text variant="body" weight="bold" color="text">
              Shop Catalogue{isProductsOffline ? " • Offline Mode" : ""}
            </Text>
            <Text variant="caption" color="textSecondary">
              Tap items to add to cart. Long-press services for extras!
            </Text>
          </View>
          
          {cartCount > 0 && (
            <TouchableOpacity 
              activeOpacity={0.7} 
              onPress={clearCart}
              style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingHorizontal: 12, backgroundColor: theme.errorLight, borderRadius: Radius.full }}
            >
              <Text variant="caption" weight="bold" color="errorText" style={{ fontSize: 10 }}>Clear Cart</Text>
            </TouchableOpacity>
          )}
        </View>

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
            <Text variant="body" weight="bold" color="textSecondary">No register records</Text>
            <Text variant="caption" color="textMuted">
              Add products or services in the Catalog tab to begin.
            </Text>
          </View>
        ) : (
          <View gap="md">
            {filteredCatalogItems?.map((item) => {
              // Calculate how many of this item is currently in the cart
              const qtyInCart = cart
                .filter(cartItem => cartItem.product._id === item._id)
                .reduce((sum, cartItem) => sum + cartItem.qty, 0);

              const isLowStock = activeTab === "products" && (item.qtyAvailable || 0) < 5;
              const hasSelectedItems = qtyInCart > 0;

              return (
                <TouchableOpacity
                  key={item._id}
                  activeOpacity={0.85}
                  onPress={() => addToCart(item)}
                  onLongPress={activeTab === "services" ? () => handleLongPressService(item) : undefined}
                >
                  <Card 
                    border={!hasSelectedItems}
                    style={[
                      styles.productCard,
                      { 
                        borderColor: theme.border,
                        backgroundColor: hasSelectedItems ? (isDark ? "#0A2E45" : "#EFFBFF") : theme.surface,
                        borderWidth: hasSelectedItems ? 0 : 1,
                        paddingVertical: Spacing.md,
                      }
                    ]}
                  >
                    <View row justify="space-between" align="center">
                      <View gap="xs" style={{ flex: 1, paddingRight: Spacing.sm }}>
                        <Text variant="body" weight="bold" color="text">
                          {item.name}
                        </Text>
                        {item.description ? (
                          <Text variant="caption" color="textSecondary" numberOfLines={1}>
                            {item.description}
                          </Text>
                        ) : null}
                      </View>

                      {/* Price & Cart Status Pill */}
                      <View row align="center" gap="sm">
                        {hasSelectedItems && (
                          <View 
                            bg="primary" 
                            centered 
                            rounded="full" 
                            style={{ paddingHorizontal: Spacing.sm, height: 24, flexDirection: "row", gap: 4 }}
                          >
                            <Text variant="caption" weight="bold" color="white" style={{ fontSize: 11 }}>
                              {qtyInCart} in cart
                            </Text>
                          </View>
                        )}
                        <Text variant="body" weight="bold" color={hasSelectedItems ? "primaryText" : "text"}>
                          R {item.price.toFixed(2)}
                        </Text>
                      </View>
                    </View>

                    {/* Bottom Details (Decluttered, no inner borders, simple tags) */}
                    <View row justify="space-between" align="center" style={{ marginTop: Spacing.sm, opacity: 0.9 }}>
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
                            {isLowStock ? "Only few left" : "In Stock"}: {item.qtyAvailable || 0}
                          </Text>
                        </View>
                      ) : (
                        <View row align="center" gap="xs">
                          {item.addons && item.addons.length > 0 ? (
                            <View bg="panel" rounded="full" paddingX="md" paddingY="xs" row align="center" gap="xs">
                              <Sparkles size={10} color={theme.textSecondary} />
                              <Text variant="caption" color="textSecondary" weight="semibold" style={{ fontSize: 10 }}>
                                {item.addons.length} extras available (long-press)
                              </Text>
                            </View>
                          ) : (
                            <Text variant="caption" color="textMuted">Standard Service</Text>
                          )}
                        </View>
                      )}
                    </View>
                  </Card>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* 7. Active Shift Tracker Card */}
        <Card border style={{ padding: Spacing.md, borderColor: theme.border, marginTop: Spacing.sm }}>
          <View row align="center" justify="space-between">
            <View row align="center" gap="sm">
              <View bg="success" rounded="full" style={{ width: 8, height: 8 }} />
              <Text variant="bodySm" weight="medium">Shift Active: 08:00 AM</Text>
            </View>
            <Text variant="caption" color="textSecondary">Cash Drawer: R500.00 float</Text>
          </View>
        </Card>
      </ScrollView>

      {/* ========================================================
          8. PREMIUM STICKY FLOATING CHECKOUT SUMMARY FOOTER
          ======================================================== */}
      {cartCount > 0 && (
        <View 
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
            onPress={() => setCartSheetOpen(true)}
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
                  View Cart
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
        </View>
      )}

      {/* ========================================================
          9. SERVICE MODIFIERS ADDONS BOTTOM SHEET
          ======================================================== */}
      <BottomSheet
        isOpen={addonSheetOpen}
        onClose={() => setAddonSheetOpen(false)}
        snapPoints={["35%", "70%"]}
      >
        {selectedService && (
          <View flex style={{ paddingBottom: Spacing.lg }}>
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
              style={{ maxHeight: 220 }}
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

            <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.md }} />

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
        )}
      </BottomSheet>

      {/* ========================================================
          10. DETAILED CART REVIEW BOTTOM SHEET
          ======================================================== */}
      <BottomSheet
        isOpen={cartSheetOpen}
        onClose={() => setCartSheetOpen(false)}
        snapPoints={["50%", "85%"]}
      >
        <View flex style={{ paddingBottom: Spacing.lg }}>
          <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">Cart Review</Text>
              <Text variant="caption" color="textSecondary">Review items before checkout</Text>
            </View>
            <View row align="center" gap="sm">
              {cart.length > 0 && (
                <TouchableOpacity 
                  activeOpacity={0.7} 
                  onPress={clearCart}
                  style={{ 
                    paddingHorizontal: Spacing.md, 
                    paddingVertical: Spacing.xs, 
                    borderRadius: Radius.full, 
                    backgroundColor: theme.errorLight,
                    borderWidth: 1,
                    borderColor: theme.border
                  }}
                >
                  <Text variant="caption" weight="bold" color="errorText" style={{ fontSize: 10 }}>CLEAR</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => setCartSheetOpen(false)}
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
          </View>

          {/* Cart Item list */}
          {cart.length === 0 ? (
            <View flex centered gap="sm" style={{ paddingVertical: Spacing.xl * 2 }}>
              <ShoppingCart size={40} color={theme.textMuted} />
              <Text variant="body" weight="bold" color="textSecondary">Active Cart is Empty</Text>
              <Text variant="caption" color="textMuted">Tap catalogue products/services on the index page to add them.</Text>
            </View>
          ) : (
            <>
              <ScrollView 
                showsVerticalScrollIndicator={false}
                style={{ flex: 1, maxHeight: 300 }}
                contentContainerStyle={{ gap: Spacing.md }}
              >
                {cart.map((item, index) => (
                  <Card key={index} border style={{ padding: Spacing.md, borderColor: theme.border, backgroundColor: theme.surface }}>
                    <View row justify="space-between" align="flex-start">
                      {/* Left: Product & details */}
                      <View gap="xs" style={{ flex: 1, paddingRight: Spacing.sm }}>
                        <Text variant="body" weight="bold" color="text">
                          {item.product.name}
                        </Text>
                        
                        {/* Selected Modifiers tags */}
                        {item.selectedAddons.length > 0 && (
                          <View row gap="xs" style={{ flexWrap: "wrap", marginTop: 4 }}>
                            {item.selectedAddons.map((addon, aIdx) => (
                              <View 
                                key={aIdx} 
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
                        
                        <Text variant="caption" color="textSecondary" style={{ marginTop: 2 }}>
                          Unit Price: R {item.pricePaid.toFixed(2)}
                        </Text>
                      </View>

                      {/* Right: Quantity increment and trash */}
                      <View row align="center" gap="md">
                        <View row align="center" bg="panel" rounded="full" padding="xs" style={{ height: 32 }}>
                          <TouchableOpacity 
                            onPress={() => removeFromCart(item.product._id, item.selectedAddons)}
                            style={[styles.qtyButton, { backgroundColor: theme.surface }]}
                          >
                            <Text variant="bodySm" weight="bold" color="text">-</Text>
                          </TouchableOpacity>
                          
                          <Text variant="bodySm" weight="bold" style={{ marginHorizontal: Spacing.sm, minWidth: 16, textAlign: "center" }}>
                            {item.qty}
                          </Text>
                          
                          <TouchableOpacity 
                            onPress={() => addToCart(item.product, item.selectedAddons, item.pricePaid)}
                            style={[styles.qtyButton, { backgroundColor: theme.surface }]}
                          >
                            <Text variant="bodySm" weight="bold" color="text">+</Text>
                          </TouchableOpacity>
                        </View>

                        {/* Total price & delete */}
                        <View align="flex-end">
                          <Text variant="bodySm" weight="bold" color="primaryText">
                            R {(item.pricePaid * item.qty).toFixed(2)}
                          </Text>
                          
                          <TouchableOpacity 
                            onPress={() => deleteFromCart(item.product._id, item.selectedAddons)}
                            style={{ marginTop: 4 }}
                          >
                            <Trash2 size={14} color={theme.error} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  </Card>
                ))}
              </ScrollView>

              <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.md }} />

              {/* Order total & CTA */}
              <View gap="xs" style={{ marginBottom: Spacing.lg }}>
                <View row justify="space-between" align="center">
                  <Text variant="body" color="textSecondary">Cart Subtotal:</Text>
                  <Text variant="body" weight="semibold">R {cartTotal.toFixed(2)}</Text>
                </View>
                <View row justify="space-between" align="center">
                  <Text variant="body" color="textSecondary">Standard Discount:</Text>
                  <Text variant="body" weight="semibold" color="successText">- R 0.00</Text>
                </View>
                <View row justify="space-between" align="center" style={{ marginTop: Spacing.xs }}>
                  <Text variant="h3" weight="bold">Total Amount due:</Text>
                  <Text variant="h2" weight="bold" color="successText">R {cartTotal.toFixed(2)}</Text>
                </View>
              </View>

              <Button
                size="lg"
                variant="solid"
                color="success"
                loading={false}
                iconLeft={<Check size={18} color="white" />}
                label={`Proceed to Payment (R ${cartTotal.toFixed(2)})`}
                onPress={handleProceedToPayment}
                style={{ borderRadius: Radius.xl, height: 48 }}
              />
            </>
          )}
        </View>
      </BottomSheet>

      <CheckoutWizard
        isOpen={checkoutWizardOpen}
        onClose={() => setCheckoutWizardOpen(false)}
        cart={cart}
        total={cartTotal}
        onComplete={handleCheckoutComplete}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  productCard: {
    padding: Spacing.md,
    borderRadius: Radius["2xl"],
    shadowColor: "#000000",
    shadowOpacity: 0.02,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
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
