import React, { useState, useEffect } from "react";
import { formatCurrency } from "@/lib/formatters";
import { StyleSheet, TouchableOpacity, Platform, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Settings, ShoppingCart, Trash2, ChevronUp, ArrowLeft, Plus, Minus } from "lucide-react-native";
import { useIsTablet } from "@/hooks/useIsTablet";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius, Shadows } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { useRouter, useLocalSearchParams } from "expo-router";
import { api } from "../../../../../convex/_generated/api";
import { CheckoutWizard } from "@/components/CheckoutWizard";
import { ProductCatalogSelector } from "@/components/ProductCatalogSelector";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { getCachedData, setCachedData } from "@/lib/storage";

interface Product {
  _id: string;
  _creationTime?: number;
  organisationId?: string;
  name: string;
  description?: string;
  imageUrl?: string;
  price: number;
  cost?: number;
  qtyAvailable?: number;
  type?: "product" | "service";
  addons?: { name: string; price: number }[];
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
  const isTablet = useIsTablet();

  const renderCartContent = () => {
    if (cart.length === 0) {
      return (
        <View flex centered gap="md" style={{ paddingVertical: Spacing.xl * 2 }}>
          <ShoppingCart size={48} color={theme.textMuted} />
          <Text variant="body" weight="bold" color="textSecondary">
            Cart is Empty
          </Text>
          <Text variant="caption" color="textMuted" align="center">
            Tap products or services from the catalog on the left to add them to the order.
          </Text>
        </View>
      );
    }

    return (
      <View flex style={{ justifyContent: "space-between" }}>
        <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md }}>
          <Text variant="body" weight="bold" color="text">
            Current Order
          </Text>
          <Button
            variant="outline"
            size="sm"
            label="Clear All"
            onPress={clearCart}
            style={{ borderColor: theme.error, paddingHorizontal: Spacing.sm }}
          />
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: Spacing.sm, paddingBottom: Spacing.lg }}
        >
          {cart.map((item, index) => (
            <View
              key={`${item.product._id}-${index}`}
              border
              style={{
                padding: Spacing.md,
                borderRadius: Radius.md,
                borderColor: theme.border,
                backgroundColor: theme.surface,
                gap: Spacing.xs
              }}
            >
              <View row align="center" justify="space-between">
                <View style={{ flex: 1, marginRight: Spacing.sm }}>
                  <Text variant="bodySm" weight="bold" color="text" numberOfLines={1}>
                    {item.product.name}
                  </Text>
                  {item.selectedAddons.length > 0 && (
                    <Text variant="caption" color="textSecondary" style={{ fontSize: 11 }}>
                      + {item.selectedAddons.join(", ")}
                    </Text>
                  )}
                </View>
                <Text variant="bodySm" weight="bold" color="text">
                  {formatCurrency(item.pricePaid * item.qty)}
                </Text>
              </View>

              <View row align="center" justify="space-between" style={{ marginTop: Spacing.xs }}>
                <Text variant="caption" color="textMuted">
                  {formatCurrency(item.pricePaid)} each
                </Text>

                <View row align="center" gap="sm">
                  <TouchableOpacity
                    onPress={() => removeFromCart(item.product._id, item.selectedAddons)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: Radius.sm,
                      borderWidth: 1,
                      borderColor: theme.border,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: theme.panel
                    }}
                  >
                    <Minus size={14} color={theme.text} />
                  </TouchableOpacity>

                  <Text variant="bodySm" weight="bold" color="text" style={{ minWidth: 20, textAlign: "center" }}>
                    {item.qty}
                  </Text>

                  <TouchableOpacity
                    onPress={() => addToCart(item.product, item.selectedAddons)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: Radius.sm,
                      borderWidth: 1,
                      borderColor: theme.border,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: theme.panel
                    }}
                  >
                    <Plus size={14} color={theme.text} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => deleteFromCart(item.product._id, item.selectedAddons)}
                    style={{
                      marginLeft: Spacing.xs,
                      width: 28,
                      height: 28,
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    <Trash2 size={16} color={theme.error} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))}
        </ScrollView>

        <View style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: Spacing.md, gap: Spacing.md }}>
          <View row align="center" justify="space-between">
            <Text variant="body" weight="bold" color="textSecondary">
              Total Due:
            </Text>
            <Text variant="h2" weight="bold" color="primary">
              {formatCurrency(cartTotal)}
            </Text>
          </View>

          <Button
            variant="solid"
            color="success"
            label="Proceed to Payment"
            onPress={() => setCheckoutWizardOpen(true)}
            style={{ height: 48, borderRadius: Radius.md }}
          />
        </View>
      </View>
    );
  };

  const { activeOrg, activeOrgId } = useOrganization();
  const { isOnline } = useConnection();

  // Cart State
  const [cart, setCart] = useState<CartItem[]>([]);

  const params = useLocalSearchParams<{ convertFromOps?: string }>();
  const [initialCustomerId, setInitialCustomerId] = useState<string | undefined>(undefined);
  const [conversionContext, setConversionContext] = useState<{ opsId: string; businessType: string } | null>(null);

  // Mutations for completing converted flows
  const { mutate: updateCarWashStatus } = useOfflineMutation(api.carWash.updateStatus, {
    offlineOp: { type: "car_wash_status", mutationName: "api.carWash.updateStatus" },
    onOfflineQueue: async (args) => {
      const currentQueue = await getCachedData<any[]>(`cache:carwash_queue:${activeOrgId}`) || [];
      const updatedQueue = currentQueue.map((item: any) =>
        item._id === args.queueItemId ? { ...item, status: args.status } : item
      );
      await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);
    }
  });
  const { mutate: updateSalonBookingStatus } = useOfflineMutation(api.salon.updateBookingStatus, {
    offlineOp: { type: "salon_status", mutationName: "api.salon.updateBookingStatus" },
    onOfflineQueue: async (args) => {
      const currentBookings = await getCachedData<any[]>(`cache:salon_bookings:${activeOrgId}`) || [];
      const updated = currentBookings.map((b: any) =>
        b._id === args.bookingId ? { ...b, status: args.status } : b
      );
      await setCachedData(`cache:salon_bookings:${activeOrgId}`, updated);
    }
  });
  const { mutate: updateRestaurantTableStatus } = useOfflineMutation(api.restaurant.updateTableStatus, {
    offlineOp: { type: "restaurant_table_status", mutationName: "api.restaurant.updateTableStatus" },
    onOfflineQueue: async (args) => {
      const currentTables = await getCachedData<any[]>(`cache:restaurant_tables:${activeOrgId}`) || [];
      const updated = currentTables.map((t: any) =>
        t._id === args.tableId ? { ...t, status: args.status } : t
      );
      await setCachedData(`cache:restaurant_tables:${activeOrgId}`, updated);
    }
  });
  const { mutate: updateRetailFulfillmentStatus } = useOfflineMutation(api.orders.updateFulfillmentStatus, {
    offlineOp: { type: "order_fulfillment_update", mutationName: "api.orders.updateFulfillmentStatus" },
    onOfflineQueue: async (args) => {
      const currentOrders = await getCachedData<any[]>(`cache:orders:${activeOrgId}`) || [];
      const updated = currentOrders.map((o: any) => {
        if (o._id === args.orderId) {
          const isCompleted = args.fulfillmentStatus === "completed" && args.markAsPaid !== false;
          return {
            ...o,
            fulfillmentStatus: args.fulfillmentStatus,
            status: isCompleted ? "paid" : o.status,
            amountPaid: isCompleted ? o.total : o.amountPaid,
            changeGiven: isCompleted ? 0 : o.changeGiven
          };
        }
        return o;
      });
      await setCachedData(`cache:orders:${activeOrgId}`, updated);
    }
  });

  const [checkoutWizardOpen, setCheckoutWizardOpen] = useState(false);

  // Sync conversion params from operations flow
  useEffect(() => {
    if (params.convertFromOps) {
      try {
        const data = JSON.parse(params.convertFromOps);
        if (data.items && Array.isArray(data.items)) {
          const newCartItems = data.items.map((it: any) => ({
            product: {
              _id: it.productId,
              name: it.name,
              price: it.price,
              cost: it.cost,
              type: it.type || "service"
            },
            qty: it.qty || 1,
            selectedAddons: it.addons || [],
            pricePaid: it.price
          }));
          setCart(newCartItems);
          
          if (data.customerId) {
            setInitialCustomerId(data.customerId);
          } else {
            setInitialCustomerId(undefined);
          }
          
          setConversionContext({ opsId: data.opsId, businessType: data.businessType });
          setCheckoutWizardOpen(true);
          showToast(`Converted operations flow to POS sale! 🛒`, "success");
          
          router.setParams({ convertFromOps: undefined });
        }
      } catch (e) {
        console.error("Failed to parse convertFromOps param", e);
      }
    }
  }, [params.convertFromOps]);

  // Vibration / Haptic Feedback Helper
  const triggerHaptic = () => {
    // Disabled as requested
  };

  // Cart Management Functions
  const addToCart = (product: Product, chosenAddons: string[] = [], customPrice?: number) => {
    triggerHaptic();

    // Determine target price (base price + sum of selected addons)
    const finalPrice = customPrice !== undefined
      ? customPrice
      : (product.price + chosenAddons.reduce((sum, name) => {
        const found = (product.addons || []).find(a => a.name === name);
        return sum + (found?.price || 0);
      }, 0));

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

  const handleCheckoutComplete = async () => {
    if (conversionContext && activeOrgId) {
      const { opsId, businessType } = conversionContext;
      try {
        if (businessType === "car wash") {
          await updateCarWashStatus({
            organisationId: activeOrgId as any,
            queueItemId: opsId as any,
            status: "collected"
          });
          showToast("Car Wash queue item updated to Completed & Collected!", "success");
        } else if (businessType === "salon") {
          await updateSalonBookingStatus({
            organisationId: activeOrgId as any,
            bookingId: opsId as any,
            status: "completed"
          });
          showToast("Salon appointment updated to Completed!", "success");
        } else if (businessType === "restaurant") {
          await updateRestaurantTableStatus({
            organisationId: activeOrgId as any,
            tableId: opsId as any,
            status: "dirty"
          });
          showToast("Restaurant table released and marked as Dirty!", "success");
        } else if (businessType === "retail") {
          await updateRetailFulfillmentStatus({
            organisationId: activeOrgId as any,
            orderId: opsId as any,
            fulfillmentStatus: "completed"
          });
          showToast("Retail order marked as Delivered & Completed!", "success");
        }
      } catch (e) {
        console.error("Failed to update operations item status after checkout", e);
      }
    }

    setCart([]);
    setConversionContext(null);
    setInitialCustomerId(undefined);
    setCheckoutWizardOpen(false);
  };

  // Derive aggregates
  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);
  const cartTotal = cart.reduce((sum, item) => sum + (item.pricePaid * item.qty), 0);

  return (
    <View flex bg="background" style={{ paddingTop: insets.top }}>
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
        <View row align="center" gap="sm">
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.back()}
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
            <ArrowLeft size={18} color={theme.text} />
          </TouchableOpacity>
          <View style={{ gap: 0 }}>
            <Text variant="bodySm" weight="bold" color="text">
              POS Calculator
            </Text>
            <Text variant="caption" color="textSecondary" style={{ fontSize: 11, marginTop: -1 }}>
              {cartCount > 0 ? `${cartCount} items in cart` : "Cart is empty"}
            </Text>
          </View>
        </View>

        <View row align="center" gap="sm">
          {/* Action: Clear Cart */}
          {cartCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              label="Clear"
              onPress={clearCart}
              style={{ borderRadius: Radius.full, borderColor: theme.error }}
            />
          )}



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

      {isTablet ? (
        <View flex row style={{ backgroundColor: theme.background }}>
          {/* Left Column (60% width) - Product Catalog Selector */}
          <View style={{ flex: 6, borderRightWidth: 1, borderRightColor: theme.border, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md }}>
            <ProductCatalogSelector
              activeItems={cart}
              onSelectItems={(items) => setCart(items)}
            />
          </View>

          {/* Right Column (40% width) - Order Summary / Checkout Wizard */}
          <View style={{ flex: 4, backgroundColor: theme.panel, padding: Spacing.lg, borderLeftWidth: 1, borderLeftColor: theme.border }}>
            {checkoutWizardOpen ? (
              <CheckoutWizard
                inline={true}
                isOpen={true}
                onClose={() => setCheckoutWizardOpen(false)}
                cart={cart}
                total={cartTotal}
                onComplete={handleCheckoutComplete}
                addToCart={addToCart as any}
                removeFromCart={removeFromCart as any}
                deleteFromCart={deleteFromCart as any}
                clearCart={clearCart}
                initialCustomerId={initialCustomerId}
              />
            ) : (
              renderCartContent()
            )}
          </View>
        </View>
      ) : (
        <>
          <View flex style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.md }}>
            <ProductCatalogSelector
              activeItems={cart}
              onSelectItems={(items) => setCart(items)}
            />
          </View>

          {/* FLOATING CHECKOUT SUMMARY FOOTER */}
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
                    backgroundColor: theme.success,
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
                      {formatCurrency(cartTotal)}
                    </Text>
                    <ChevronUp size={18} color="white" />
                  </View>
                </View>
              </TouchableOpacity>
            </Animated.View>
          )}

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
            initialCustomerId={initialCustomerId}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  floatingFooterContainer: {
    position: "absolute",
    left: 0,
    right: 0,
    zIndex: 50,
  },
  floatingButton: {
    height: 54,
    width: "100%",
    elevation: 8,
  },
});
