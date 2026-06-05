import React, { useState, useMemo, forwardRef, useImperativeHandle } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Modal, KeyboardAvoidingView, Platform, TextInput } from "react-native";
import { Users, Plus, Play, X, Coffee, Sparkles, ShoppingBag, CheckCircle2, ShoppingCart, Clock, User, Truck, MessageSquare, Search, Check, FileText, Layers, MapPin, Phone } from "lucide-react-native";
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Avatar } from "@/components/ui/Avatar";
import { StepProgress } from "@/components/ui/StepProgress";
import { formatCurrency, formatPhoneNumber } from "@/lib/formatters";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useToast } from "@/components/ui/Toast";
import { useOrganization } from "@/context/OrganizationContext";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useMutation } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import { getCachedData, setCachedData } from "@/lib/storage";
import { ProductCatalogSelector } from "@/components/ProductCatalogSelector";
import { CheckoutWizard } from "@/components/CheckoutWizard";
import { RegisterCustomerModal } from "@/components/RegisterCustomerModal";
import { getChannelConfig, getOrderAge, isSameDay } from "./opsHelpers";
import { useIsTablet } from "@/hooks/useIsTablet";

const normalizeDigits = (s: string) => s.replace(/\D/g, "");

const matchesPhoneQuery = (storedPhone: string | undefined, rawQuery: string): boolean => {
  if (!storedPhone || !rawQuery.trim()) return true;
  const queryDigits = normalizeDigits(rawQuery);
  if (!queryDigits) return true;
  const storedDigits = normalizeDigits(storedPhone);
  if (storedDigits.includes(queryDigits)) return true;
  if (queryDigits.startsWith("0")) {
    const noPrefix = queryDigits.slice(1);
    if (storedDigits.endsWith(noPrefix)) return true;
  }
  return false;
};


export interface RestaurantOpsHandle {
  openTakeawayOrder: () => void;
}

export const RestaurantOps = forwardRef<RestaurantOpsHandle, {}>((_, ref) => {
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { activeOrg, activeOrgId } = useOrganization();
  const { isOnline } = useConnection();
  const { addOfflineOpToQueue, addOfflineOrderToQueue } = useSync();
  const isTablet = useIsTablet();

  const { data: restaurantTables } = useOfflineQuery<any[]>(api.restaurant.listTables, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:restaurant_tables:${activeOrgId}`);
  const { data: ordersList } = useOfflineQuery<any[]>(api.orders.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:orders:${activeOrgId}`);
  const { data: customers } = useOfflineQuery<any[]>(api.customers.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:customers:${activeOrgId}`);
  const { data: productsList } = useOfflineQuery<any[]>(api.products.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:products:${activeOrgId}`);

  const { mutate: seedTables } = useOfflineMutation(api.restaurant.seedTables);
  const { mutate: startTab } = useOfflineMutation(api.restaurant.startTab);
  const { mutate: addItemsToTab } = useOfflineMutation(api.restaurant.addItemsToTab, {
    offlineOp: { type: "restaurant_add_items", mutationName: "api.restaurant.addItemsToTab" },
    onOfflineQueue: async (args) => {
      const currentTables = restaurantTables || [];
      const updatedTables = currentTables.map((t: any) => {
        if (t._id !== args.tableId) return t;
        const existingItems = t.activeOrder?.items || [];
        const nextItems = [...existingItems];
        args.items.forEach((item: any) => {
          const match = nextItems.find((x: any) => x.productId === item.productId);
          if (match) { match.qty += item.qty; } else { nextItems.push({ productId: item.productId, name: item.name, qty: item.qty, price: item.price, cost: item.cost }); }
        });
        const nextSubtotal = nextItems.reduce((sum, x) => sum + x.price * x.qty, 0);
        return { ...t, status: "occupied", activeOrder: { ...t.activeOrder, _id: t.activeOrder?._id || `offline_order_${Date.now()}`, organisationId: activeOrgId, tableId: t._id, items: nextItems, subtotal: nextSubtotal, discount: t.activeOrder?.discount || 0, total: nextSubtotal, customerId: args.customerId || undefined, customerName: customers?.find((c: any) => c._id === args.customerId)?.name || undefined } };
      });
      await setCachedData(`cache:restaurant_tables:${activeOrgId}`, updatedTables);
    }
  });
  const { mutate: updateTableStatus } = useOfflineMutation(api.restaurant.updateTableStatus, {
    offlineOp: { type: "restaurant_table_status", mutationName: "api.restaurant.updateTableStatus" },
    onOfflineQueue: async (args) => {
      const currentTables = restaurantTables || [];
      await setCachedData(`cache:restaurant_tables:${activeOrgId}`, currentTables.map((t: any) => t._id === args.tableId ? { ...t, status: args.status, activeOrder: args.status === "free" ? undefined : t.activeOrder } : t));
    }
  });
  const { mutate: createOnlineOrder } = useOfflineMutation(api.orders.createOnlineOrder, {
    offlineOp: { type: "online_order_create", mutationName: "api.orders.createOnlineOrder" },
    onOfflineQueue: async (args) => {
      const tempId = args.tempId || `offline_order_${Date.now()}`;
      args.tempId = tempId;

      const currentOrders = ordersList || [];
      const localOrder = {
        _id: tempId,
        organisationId: activeOrgId as string,
        customerId: args.customerId,
        items: args.items,
        subtotal: args.subtotal,
        discount: args.discount,
        total: args.total,
        paymentMethod: args.paymentMethod,
        amountPaid: args.amountPaid,
        changeGiven: args.changeGiven,
        status: args.status,
        orderSource: args.orderSource,
        orderType: args.orderType,
        fulfillmentStatus: args.fulfillmentStatus,
        deliveryAddress: args.deliveryAddress,
        notes: args.notes,
        localCreatedAt: Date.now(),
        isPendingSync: true
      };
      await setCachedData(`cache:orders:${activeOrgId}`, [localOrder, ...currentOrders]);
    }
  });

  const { mutate: updateFulfillmentStatus } = useOfflineMutation(api.orders.updateFulfillmentStatus, {
    offlineOp: { type: "order_fulfillment_update", mutationName: "api.orders.updateFulfillmentStatus" },
    onOfflineQueue: async (args) => {
      const currentOrders = ordersList || [];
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
  const { mutate: createCustomer } = useOfflineMutation(api.customers.create, {
    offlineOp: { type: "customer_create", mutationName: "api.customers.create" },
    onOfflineQueue: async (args) => {
      const currentCustomers = customers || [];
      const localCustomer = {
        _id: args.tempCustomerId || `offline_cust_${Date.now()}`,
        _creationTime: Date.now(),
        organisationId: activeOrgId as string,
        name: args.name,
        phone: args.phone,
        loyaltyPoints: 0,
        loyaltyStamps: 0,
        cashbackBalance: 0,
        creditLimit: 0,
        creditBalance: 0,
      };
      await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);
    }
  });

  const [takeawayTab, setTakeawayTab] = useState<"dinein" | "takeaway">("dinein");
  const [isTableDrawerOpen, setIsTableDrawerOpen] = useState(false);
  const [isAddItemsOpen, setIsAddItemsOpen] = useState(false);
  const [isStatusSheetOpen, setIsStatusSheetOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [selectedTable, setSelectedTable] = useState<any>(null);
  const [restaurantDraftItems, setRestaurantDraftItems] = useState<any[]>([]);
  const [draftCustomerId, setDraftCustomerId] = useState<string | null>(null);
  const [dineInStep, setDineInStep] = useState<1 | 2>(1);
  const [dineInCustomerSearchQuery, setDineInCustomerSearchQuery] = useState("");
  const [dineInGuestName, setDineInGuestName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Takeaway order wizard states
  const [isTakeawayOrderModalOpen, setIsTakeawayOrderModalOpen] = useState(false);
  const [takeawayStep, setTakeawayStep] = useState<1 | 2 | 3>(1);
  const [takeawayCustomerId, setTakeawayCustomerId] = useState<string | null>(null);
  const [takeawayGuestName, setTakeawayGuestName] = useState("");
  const [takeawayItems, setTakeawayItems] = useState<any[]>([]);
  const [takeawayNotes, setTakeawayNotes] = useState("");
  const [takeawayAddress, setTakeawayAddress] = useState("");
  const [takeawayFulfillmentType, setTakeawayFulfillmentType] = useState<"pickup" | "delivery">("pickup");
  const [takeawayCustomerSearchQuery, setTakeawayCustomerSearchQuery] = useState("");
  const [isRegisteringCustomer, setIsRegisteringCustomer] = useState(false);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);

  // Takeaway payment checkout wizard states
  const [takeawayCheckoutOpen, setTakeawayCheckoutOpen] = useState(false);
  const [takeawayCheckoutCart, setTakeawayCheckoutCart] = useState<any[]>([]);
  const [takeawayCheckoutTotal, setTakeawayCheckoutTotal] = useState(0);
  const [takeawayCheckoutCustomerId, setTakeawayCheckoutCustomerId] = useState<string | undefined>(undefined);
  const [takeawayCheckoutOrderId, setTakeawayCheckoutOrderId] = useState<string | undefined>(undefined);

  // Order detail for takeaway
  const [isOrderDetailModalOpen, setIsOrderDetailModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<any>(null);


  // Auto-seed tables
  React.useEffect(() => {
    if (activeOrgId && restaurantTables && restaurantTables.length < 10) {
      const triggerSeed = async () => {
        try {
          if (!isOnline) {
            const currentTables = restaurantTables || [];
            const needed = 10 - currentTables.length;
            const extraTables = Array.from({ length: needed }, (_, i) => {
              const idx = currentTables.length + i + 1;
              return {
                _id: `local_table_${idx}_${activeOrgId}`,
                organisationId: activeOrgId,
                name: `Table ${idx}`,
                status: "free",
                capacity: 4
              };
            });
            await setCachedData(`cache:restaurant_tables:${activeOrgId}`, [...currentTables, ...extraTables]);
            showToast("Initialized standard dining tables locally (operating offline) 🍽️", "success");
            return;
          }
          await seedTables({ organisationId: activeOrgId as any });
          showToast("Initialized standard dining tables", "success");
        } catch (err: any) { console.warn("Failed to auto-seed restaurant tables:", err); }
      };
      triggerSeed();
    }
  }, [activeOrgId, restaurantTables, isOnline]);

  const resolvedOrders = useMemo(() => {
    if (!ordersList) return [];
    return ordersList.map((order: any) => {
      const cust = customers?.find(c => c._id === order.customerId);
      return { ...order, customerName: cust?.name || order.guestName, customerPhone: cust?.phone };
    });
  }, [ordersList, customers]);

  const takeawayOrders = useMemo(() => {
    return resolvedOrders.filter((o: any) => o.orderType === "takeaway" && o.fulfillmentStatus !== "completed" && o.fulfillmentStatus !== "cancelled");
  }, [resolvedOrders]);

  const pendingOrders = useMemo(() => {
    return resolvedOrders.filter((o: any) => o.orderType === "takeaway" && (o.fulfillmentStatus === "pending" || !o.fulfillmentStatus));
  }, [resolvedOrders]);

  const preparingOrders = useMemo(() => {
    return resolvedOrders.filter((o: any) => o.orderType === "takeaway" && o.fulfillmentStatus === "preparing");
  }, [resolvedOrders]);

  const readyOrders = useMemo(() => {
    return resolvedOrders.filter((o: any) => o.orderType === "takeaway" && (o.fulfillmentStatus === "ready" || o.fulfillmentStatus === "shipped"));
  }, [resolvedOrders]);

  const completedOrders = useMemo(() => {
    return resolvedOrders.filter((o: any) => o.orderType === "takeaway" && o.fulfillmentStatus === "completed" && isSameDay(o._creationTime, new Date()));
  }, [resolvedOrders]);

  const resetTakeawayForm = () => {
    setTakeawayStep(1);
    setTakeawayCustomerId(null);
    setTakeawayGuestName("");
    setTakeawayItems([]);
    setTakeawayNotes("");
    setTakeawayAddress("");
    setTakeawayFulfillmentType("pickup");
    setTakeawayCustomerSearchQuery("");
    setIsRegisteringCustomer(false);
    setIsSavingCustomer(false);
    setIsTakeawayOrderModalOpen(true);
  };

  const handleFulfillmentTransition = async (nextStatus: "pending" | "preparing" | "ready" | "shipped" | "completed" | "cancelled", markAsPaid?: boolean) => {
    if (!activeOrgId || !selectedOrder) return;
    setIsSubmitting(true);
    try {
      await updateFulfillmentStatus({ organisationId: activeOrgId as any, orderId: selectedOrder._id, fulfillmentStatus: nextStatus, markAsPaid });
      showToast(`Order status updated to ${nextStatus}`, "success");
      setSelectedOrder((prev: any) => prev ? { ...prev, fulfillmentStatus: nextStatus, status: (nextStatus === "completed" && markAsPaid !== false) ? "paid" : prev.status } : null);
      if (nextStatus === "completed" || nextStatus === "cancelled") { setIsOrderDetailModalOpen(false); setSelectedOrder(null); }
    } catch (err: any) { showToast(err.message || "Failed to update fulfillment status", "error"); }
    finally { setIsSubmitting(false); }
  };

  useImperativeHandle(ref, () => ({ openTakeawayOrder: resetTakeawayForm }));



  const renderTakeawayOrderCard = (order: any) => {
    const isPaid = order.status === "paid";
    const isDelivery = !!order.deliveryAddress;
    return (
      <TouchableOpacity key={order._id} activeOpacity={0.85} onPress={() => { setSelectedOrder(order); setIsOrderDetailModalOpen(true); }} style={{ marginBottom: Spacing.sm }}>
        <Card border shadow="sm" style={{ padding: Spacing.md, borderRadius: Radius.xl, borderColor: theme.border, backgroundColor: theme.surface, gap: Spacing.xs }}>
          <View row align="center" justify="space-between">
            <View rounded="md" paddingX="sm" paddingY="xs" style={{ backgroundColor: isDelivery ? theme.secondaryLight : theme.primaryLight, borderWidth: 1, borderColor: isDelivery ? theme.secondary : theme.primary }}>
              <Text variant="caption" weight="bold" style={{ fontSize: 8, color: isDelivery ? theme.secondaryText : theme.primaryText }}>
                {isDelivery ? "DELIVERY" : "PICKUP"}
              </Text>
            </View>
            <Text variant="caption" color="textMuted" style={{ fontSize: 9, fontWeight: "600" }}>
              AGE: {getOrderAge(order.localCreatedAt || order._creationTime).toUpperCase()}
            </Text>
          </View>
          <View style={{ marginVertical: 2 }}>
            <Text variant="bodySm" weight="bold" style={{ marginBottom: 4 }}>
              {order.customerName || "Anonymous Guest"}
            </Text>
            <Text variant="caption" color="textSecondary" numberOfLines={2} style={{ marginTop: 2 }}>
              {order.items.map((item: any) => {
                const addonStr = item.selectedAddons && item.selectedAddons.length > 0
                  ? `(${item.selectedAddons.join(", ")}) `
                  : "";
                return `${item.qty}x ${addonStr}${item.name}`;
              }).join(", ")}
            </Text>
          </View>
          <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 2 }} />
          <View row align="center" justify="space-between">
            <Text variant="bodySm" weight="bold" color="primaryText">{formatCurrency(order.total)}</Text>
            <View rounded="md" paddingX="sm" paddingY="xs" style={{ backgroundColor: isPaid ? theme.successLight : theme.warningLight, borderWidth: 1, borderColor: isPaid ? theme.success : theme.warning }}>
              <Text variant="caption" weight="bold" style={{ fontSize: 8, color: isPaid ? theme.successText : theme.warningText }}>{isPaid ? "PAID" : "UNPAID"}</Text>
            </View>
          </View>
        </Card>
      </TouchableOpacity>
    );
  };

  const renderTakeawayKanbanColumn = (title: string, list: any[], icon: React.ReactNode, statusKey: string) => {
    let columnBg: string;
    if (statusKey === "pending") columnBg = isDark ? "#1E293B" : "#64748B";
    else if (statusKey === "preparing") columnBg = isDark ? "#1E1B4B" : "#6366F1";
    else if (statusKey === "ready") columnBg = isDark ? "#451A03" : "#D97706";
    else columnBg = isDark ? "#064E3B" : "#059669";
    return (
      <View key={statusKey} style={[styles.kanbanColumn, isTablet && { width: undefined, flex: 1, marginRight: 0 }]}>
        <Card border style={{ flex: 1, backgroundColor: columnBg, borderColor: theme.border, borderRadius: Radius.xl, padding: Spacing.sm }}>
          <View row align="center" justify="space-between" style={{ paddingHorizontal: Spacing.xs, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: Spacing.md }}>
            <View row align="center" gap="xs">{icon}<Text variant="bodySm" weight="bold" style={{ color: "white" }}>{title}</Text></View>
            <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: "#000000" }}><Text variant="caption" weight="bold" style={{ fontSize: 9, color: "white" }}>{list.length}</Text></View>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Spacing.md }}>
            {list.length > 0 ? list.map(order => renderTakeawayOrderCard(order)) : <View centered style={{ paddingVertical: Spacing.xl, opacity: 0.5 }}><Text variant="caption" style={{ color: "white" }}>No orders in this stage</Text></View>}
          </ScrollView>
        </Card>
      </View>
    );
  };

  const displayedTables = useMemo(() => {
    if (!restaurantTables) return [];
    const maxTables = (activeOrg as any)?.numTables || 10;
    return restaurantTables.slice(0, maxTables);
  }, [restaurantTables, activeOrg]);

  const activeDineInCount = useMemo(() => {
    return displayedTables.filter((t: any) => t.status === "occupied" || t.status === "billing").length;
  }, [displayedTables]);

  if (restaurantTables === undefined) {
    return <View centered flex style={{ padding: Spacing.xl }}><ActivityIndicator size="large" color={theme.primary} /><Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>Loading dining floor plan...</Text></View>;
  }

  return (
    <View flex style={{ height: "100%" }}>
      {/* Dine In / Takeaway toggle */}
      <View paddingX="md" paddingY="sm" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
        <View row gap="sm">
          <TouchableOpacity activeOpacity={0.8} onPress={() => setTakeawayTab("dinein")}
            style={{ flex: 1, paddingVertical: Spacing.sm, borderRadius: Radius.xl, backgroundColor: takeawayTab === "dinein" ? theme.primary : theme.panel, alignItems: "center", borderWidth: 1, borderColor: takeawayTab === "dinein" ? theme.primary : theme.border }}>
            <Text variant="caption" weight="bold" color={takeawayTab === "dinein" ? "white" : "textSecondary"}>Dine In ({activeDineInCount})</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.8} onPress={() => setTakeawayTab("takeaway")}
            style={{ flex: 1, paddingVertical: Spacing.sm, borderRadius: Radius.xl, backgroundColor: takeawayTab === "takeaway" ? theme.primary : theme.panel, alignItems: "center", borderWidth: 1, borderColor: takeawayTab === "takeaway" ? theme.primary : theme.border }}>
            <Text variant="caption" weight="bold" color={takeawayTab === "takeaway" ? "white" : "textSecondary"}>Takeaway ({takeawayOrders.length})</Text>
          </TouchableOpacity>
        </View>
      </View>

      {takeawayTab === "dinein" ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: Spacing.md, paddingBottom: Spacing.xl }} style={{ flex: 1 }}>
          <View row style={{ flexWrap: "wrap", justifyContent: "space-between" }}>
            {displayedTables.map((table: any) => {
              const isFree = table.status === "free";
              const isOccupied = table.status === "occupied";
              const isBilling = table.status === "billing";
              const isDirty = table.status === "dirty";

              let statusLabel = "VACANT";
              let statusBg: string = theme.successLight;
              let statusBorderColor: string = theme.success;
              let statusTextColor: string = theme.successText;

              if (isOccupied) {
                statusLabel = "DINING";
                statusBg = theme.primaryLight;
                statusBorderColor = theme.primary;
                statusTextColor = theme.primaryText;
              } else if (isBilling) {
                statusLabel = "BILLING";
                statusBg = theme.warningLight;
                statusBorderColor = theme.warning;
                statusTextColor = theme.warningText;
              } else if (isDirty) {
                statusLabel = "DIRTY";
                statusBg = theme.panel;
                statusBorderColor = theme.border;
                statusTextColor = theme.textSecondary;
              }

              const itemsCount = table.activeOrder?.items?.reduce((sum: number, item: any) => sum + item.qty, 0) || 0;
              const totalAmount = table.activeOrder?.total || 0;

              return (
                <TouchableOpacity key={table._id} activeOpacity={0.85} onPress={() => { setSelectedTable(table); setIsTableDrawerOpen(true); }} style={{ width: isTablet ? "23.5%" : "48.5%", marginBottom: Spacing.sm }}>
                  <Card border shadow="sm" style={{ padding: Spacing.md, borderRadius: Radius.xl, borderColor: theme.border, backgroundColor: theme.surface, gap: Spacing.xs, minHeight: 112, justifyContent: "space-between" }}>
                    <View row justify="space-between" align="center">
                      <Text variant="bodySm" weight="bold">{table.name}</Text>
                      <View rounded="md" paddingX="sm" paddingY="xs" style={{ backgroundColor: statusBg, borderWidth: 1, borderColor: statusBorderColor }}>
                        <Text variant="caption" weight="bold" style={{ fontSize: 8, color: statusTextColor, textTransform: "uppercase" }}>{statusLabel}</Text>
                      </View>
                    </View>
                    <View style={{ gap: 2, marginVertical: 2 }}>
                      {isFree && (
                        <Text variant="caption" color="textMuted" style={{ fontSize: 9 }}>Tap to seat guest</Text>
                      )}
                      {isOccupied && (
                        <>
                          <Text variant="bodySm" weight="bold" color="text" numberOfLines={1}>
                            {table.activeOrder?.customerName || "Dining Guest"}
                          </Text>
                          <Text variant="caption" color="textSecondary" style={{ fontSize: 9 }}>
                            {itemsCount} {itemsCount === 1 ? "item" : "items"} ordered
                          </Text>
                        </>
                      )}
                      {isBilling && (
                        <>
                          <Text variant="bodySm" weight="bold" color="warningText" numberOfLines={1}>
                            {table.activeOrder?.customerName || "Dining Guest"}
                          </Text>
                          <Text variant="caption" color="warningText" style={{ fontSize: 9, fontWeight: "600" }}>
                            Bill Requested
                          </Text>
                        </>
                      )}
                      {isDirty && (
                        <>
                          <Text variant="bodySm" weight="bold" color="textMuted">Needs cleaning</Text>
                          <Text variant="caption" color="textMuted" style={{ fontSize: 9 }}>Tap to clear table</Text>
                        </>
                      )}
                    </View>
                    {!isFree && !isDirty && (
                      <>
                        <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 2 }} />
                        <View row align="center" justify="space-between">
                          <Text variant="bodySm" weight="bold" color="primaryText">{formatCurrency(totalAmount)}</Text>
                          <View rounded="md" paddingX="xs" paddingY="xs" style={{ backgroundColor: isBilling ? theme.warningLight : theme.primaryLight, borderWidth: 1, borderColor: isBilling ? theme.warning : theme.primary }}>
                            <Text variant="caption" weight="bold" style={{ fontSize: 7, color: isBilling ? theme.warningText : theme.primaryText }}>{isBilling ? "BILLING" : "ACTIVE"}</Text>
                          </View>
                        </View>
                      </>
                    )}
                  </Card>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      ) : isTablet ? (
        <View row style={{ flex: 1, padding: Spacing.md, gap: Spacing.md }}>
          {renderTakeawayKanbanColumn("New / Pending", pendingOrders, <Clock size={14} color="white" />, "pending")}
          {renderTakeawayKanbanColumn("Kitchen / Preparing", preparingOrders, <Layers size={14} color="white" />, "preparing")}
          {renderTakeawayKanbanColumn("Ready for collection", readyOrders, <Truck size={14} color="white" />, "ready")}
          {renderTakeawayKanbanColumn("Completed Today", completedOrders, <CheckCircle2 size={14} color="white" />, "completed")}
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }} style={{ flex: 1 }}>
          {renderTakeawayKanbanColumn("New / Pending", pendingOrders, <Clock size={14} color="white" />, "pending")}
          {renderTakeawayKanbanColumn("Kitchen / Preparing", preparingOrders, <Layers size={14} color="white" />, "preparing")}
          {renderTakeawayKanbanColumn("Ready for collection", readyOrders, <Truck size={14} color="white" />, "ready")}
          {renderTakeawayKanbanColumn("Completed Today", completedOrders, <CheckCircle2 size={14} color="white" />, "completed")}
        </ScrollView>
      )}


      {/* Table Drawer */}
      <BottomSheet isOpen={isTableDrawerOpen} onClose={() => { setIsTableDrawerOpen(false); setSelectedTable(null); }} snapPoints={["60%", "85%"]}>
        {selectedTable && (
          <View gap="md">
            <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
              <Text variant="body" weight="bold">{selectedTable.name} Tab Details</Text>
              <TouchableOpacity activeOpacity={0.7} onPress={() => { setIsTableDrawerOpen(false); setSelectedTable(null); }} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                <X size={16} color={theme.text} />
              </TouchableOpacity>
            </View>
            {selectedTable.status === "free" ? (
              <View centered padding="xl" gap="sm">
                <Coffee size={36} color={theme.textMuted} />
                <Text variant="body" weight="bold" color="textSecondary">Table is Vacant</Text>
                <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>Start a new dining tab for this table by adding items from the menu.</Text>
                <Button variant="solid" color="primary" size="md" label="Open Dining Tab & Add Items" onPress={() => {
                  setRestaurantDraftItems([]);
                  setDraftCustomerId(null);
                  setDineInGuestName("");
                  setDineInStep(1);
                  setDineInCustomerSearchQuery("");
                  setIsAddItemsOpen(true);
                }} style={{ borderRadius: Radius.xl, marginTop: Spacing.md, width: "100%" }} />
              </View>
            ) : selectedTable.status === "dirty" ? (
              <View centered padding="xl" gap="sm">
                <Sparkles size={36} color={theme.textMuted} />
                <Text variant="body" weight="bold" color="textSecondary">Table is Dirty</Text>
                <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>Clear and sanitize it to make it available for new guests.</Text>
                <Button variant="solid" color="success" size="md" label="Mark as Clean & Vacant" loading={isSubmitting} onPress={async () => {
                  setIsSubmitting(true);
                  try {
                    await updateTableStatus({ organisationId: activeOrgId as any, tableId: selectedTable._id as any, status: "free" });
                    showToast("Table cleared and marked as Vacant!", "success");
                    setIsTableDrawerOpen(false); setSelectedTable(null);
                  } catch (e: any) { showToast(e.message || "Failed to update table status", "error"); }
                  finally { setIsSubmitting(false); }
                }} style={{ borderRadius: Radius.xl, marginTop: Spacing.md, width: "100%" }} />
              </View>
            ) : (
              <View gap="md">
                <Text variant="bodySm" weight="bold">Tab Items</Text>
                {(!selectedTable.activeOrder?.items || selectedTable.activeOrder.items.length === 0) ? (
                  <View padding="md" bg="panel" rounded="xl" centered><Text variant="caption" color="textMuted">No items added to this tab yet.</Text></View>
                ) : (
                  <ScrollView style={{ maxHeight: 200 }} showsVerticalScrollIndicator={false}>
                    <View gap="xs">
                      {selectedTable.activeOrder.items.map((item: any, idx: number) => (
                        <View key={idx} row justify="space-between" align="center" paddingY="xs" style={{ borderBottomWidth: 1, borderBottomColor: theme.border }}>
                          <View><Text variant="bodySm" weight="semibold">{item.name}</Text>{item.selectedAddons?.length > 0 ? <Text variant="caption" color="textMuted">+ {item.selectedAddons.join(", ")}</Text> : null}</View>
                          <Text variant="bodySm" weight="bold">{item.qty} x {formatCurrency(item.price)}</Text>
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                )}
                {selectedTable.activeOrder && (
                  <Card bg="panel" style={{ padding: Spacing.md, gap: 4 }}>
                    <View row justify="space-between"><Text variant="caption" color="textSecondary">SUBTOTAL</Text><Text variant="bodySm" weight="bold">{formatCurrency(selectedTable.activeOrder.subtotal)}</Text></View>
                    <View row justify="space-between"><Text variant="caption" color="textSecondary">DISCOUNT</Text><Text variant="bodySm" weight="bold">{formatCurrency(selectedTable.activeOrder.discount)}</Text></View>
                    <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 2 }} />
                    <View row justify="space-between"><Text variant="bodySm" weight="bold" color="primaryText">TOTAL DUE</Text><Text variant="body" weight="bold" color="primaryText">{formatCurrency(selectedTable.activeOrder.total)}</Text></View>
                    {selectedTable.activeOrder.customerName && <View row align="center" gap="xs" style={{ marginTop: 4 }}><Users size={12} color={theme.primary} /><Text variant="caption" color="textSecondary" weight="medium">Linked Customer: {selectedTable.activeOrder.customerName}</Text></View>}
                  </Card>
                )}
                <View gap="sm" style={{ marginTop: Spacing.sm }}>
                  <Button variant="solid" color="primary" size="lg" iconLeft={<Plus size={18} color="white" />} label="Add Items to Tab" onPress={() => {
                    setRestaurantDraftItems([]);
                    setDraftCustomerId(selectedTable.activeOrder?.customerId || null);
                    setDineInGuestName(selectedTable.activeOrder?.customerName || "");
                    setDineInStep(1);
                    setDineInCustomerSearchQuery("");
                    setIsAddItemsOpen(true);
                  }} style={{ borderRadius: Radius.xl }} />
                  <View row gap="sm">
                    <Button variant="soft" color="secondary" size="lg" label={selectedTable.status === "billing" ? "Set Occupied" : "Print Bill / Set Billing"} onPress={async () => {
                      const newStatus = (selectedTable.status === "billing" ? "occupied" : "billing") as "free" | "occupied" | "dirty" | "billing";
                      const payload = { organisationId: activeOrgId as any, tableId: selectedTable._id as any, status: newStatus };
                      try {
                        if (!isOnline) {
                          await addOfflineOpToQueue("restaurant_table_status", "api.restaurant.updateTableStatus", payload);
                          const currentTables = restaurantTables || [];
                          await setCachedData(`cache:restaurant_tables:${activeOrgId}`, currentTables.map(t => t._id === selectedTable._id ? { ...t, status: newStatus } : t));
                          showToast(`Table status changed to ${newStatus.toUpperCase()} locally 🍽️`, "success");
                          setIsTableDrawerOpen(false); setSelectedTable(null); return;
                        }
                        await updateTableStatus(payload);
                        showToast(`Table status changed to ${newStatus.toUpperCase()}`, "success");
                        setIsTableDrawerOpen(false); setSelectedTable(null);
                      } catch (e: any) { showToast(e.message || "Failed to update table status", "error"); }
                    }} style={{ flex: 1, borderRadius: Radius.xl }} />
                    <Button variant="solid" color="success" size="lg" disabled={!selectedTable.activeOrder || selectedTable.activeOrder.items.length === 0} label="Final Checkout" onPress={() => { setIsCheckoutOpen(true); }} style={{ flex: 1, borderRadius: Radius.xl }} />
                  </View>
                  <View row gap="sm">
                    <Button variant="soft" color="error" size="lg" label="Release Unpaid" onPress={async () => {
                      setIsSubmitting(true);
                      const payload = { organisationId: activeOrgId as any, tableId: selectedTable._id as any, status: "dirty" as const };
                      try {
                        if (!isOnline) {
                          await addOfflineOpToQueue("restaurant_table_status", "api.restaurant.updateTableStatus", payload);
                          const currentTables = restaurantTables || [];
                          await setCachedData(`cache:restaurant_tables:${activeOrgId}`, currentTables.map(t => t._id === selectedTable._id ? { ...t, status: "dirty", activeOrder: null } : t));
                          showToast("Table released without payment locally 🍽️", "success");
                          setIsTableDrawerOpen(false); setSelectedTable(null); return;
                        }
                        await updateTableStatus(payload);
                        showToast("Table released! Unpaid order preserved in history log.", "success");
                        setIsTableDrawerOpen(false); setSelectedTable(null);
                      } catch (e: any) { showToast(e.message || "Failed to release table", "error"); }
                      finally { setIsSubmitting(false); }
                    }} style={{ flex: 1, borderRadius: Radius.xl }} />
                    <Button variant="soft" color="neutral" size="lg" label="Clear / Overrides" onPress={() => { setIsStatusSheetOpen(true); }} style={{ flex: 1, borderRadius: Radius.xl }} />
                  </View>
                </View>
              </View>
            )}
          </View>
        )}
      </BottomSheet>

      {/* Add Items to Tab Modal */}
      <Modal
        visible={isAddItemsOpen}
        animationType="slide"
        transparent={false}
        presentationStyle="pageSheet"
        onRequestClose={() => { setIsAddItemsOpen(false); setRestaurantDraftItems([]); setDraftCustomerId(null); }}
      >
        <View flex style={{ backgroundColor: theme.background }}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
            {selectedTable && (
              <View flex style={{ minHeight: 400 }}>
                {/* Progress Bar Header */}
                <View style={{ backgroundColor: theme.panel, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: theme.border }}>
                  <StepProgress
                    steps={["Select Menu Items", "Customer Details"]}
                    currentStep={dineInStep - 1}
                  />
                </View>

                {/* Modal Body */}
                <View flex style={{ padding: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.xl }}>
                  <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingTop: Spacing.sm }} style={{ flex: 1 }}>
                    {dineInStep === 1 && (
                      <View flex style={{ minHeight: 350 }}>
                        <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm, marginBottom: Spacing.sm }}>
                          <Text variant="body" weight="bold">Add Menu Items to {selectedTable.name}</Text>
                          <TouchableOpacity activeOpacity={0.7} onPress={() => { setIsAddItemsOpen(false); setRestaurantDraftItems([]); setDraftCustomerId(null); }} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                            <X size={16} color={theme.text} />
                          </TouchableOpacity>
                        </View>
                        <Text variant="caption" weight="bold" color="textSecondary" style={{ marginBottom: Spacing.xs }}>Menu Catalog</Text>
                        <ProductCatalogSelector onSelectItems={setRestaurantDraftItems} activeItems={restaurantDraftItems} />
                      </View>
                    )}

                    {dineInStep === 2 && (
                      <View gap="md">
                        <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm, marginBottom: Spacing.sm }}>
                          <Text variant="body" weight="bold">Customer Details for {selectedTable.name}</Text>
                          <TouchableOpacity activeOpacity={0.7} onPress={() => { setIsAddItemsOpen(false); setRestaurantDraftItems([]); setDraftCustomerId(null); }} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                            <X size={16} color={theme.text} />
                          </TouchableOpacity>
                        </View>

                        {/* Customer CRM section */}
                        <Text variant="bodySm" weight="bold">Customer Details</Text>
                        <View row align="center" gap="sm">
                          <View row align="center" bg="panel" rounded="2xl" paddingX="md" style={{ flex: 1, height: 48, borderWidth: 1, borderColor: theme.border }}>
                            <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
                            <TextInput placeholder="Search customer by name/phone..." placeholderTextColor={theme.textMuted} value={dineInCustomerSearchQuery} onChangeText={setDineInCustomerSearchQuery} style={{ flex: 1, color: theme.text, fontSize: 14 }} />
                            {dineInCustomerSearchQuery ? <TouchableOpacity onPress={() => setDineInCustomerSearchQuery("")}><X size={16} color={theme.textMuted} /></TouchableOpacity> : null}
                          </View>
                          <TouchableOpacity activeOpacity={0.7} onPress={() => setIsRegisteringCustomer(true)} style={{ width: 48, height: 48, borderRadius: Radius.xl, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" }}>
                            <Plus size={20} color="white" />
                          </TouchableOpacity>
                        </View>

                        <TouchableOpacity activeOpacity={0.8} onPress={() => { setDraftCustomerId(null); setDineInGuestName(""); showToast("Guest selected", "info"); }}
                          style={{ padding: Spacing.md, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: draftCustomerId === null ? theme.primary : theme.border, backgroundColor: draftCustomerId === null ? theme.primaryLight : theme.panel, flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
                          <Users size={16} color={draftCustomerId === null ? theme.primary : theme.textSecondary} />
                          <Text variant="bodySm" weight="bold" color={draftCustomerId === null ? "primaryText" : "textSecondary"}>Guest Customer</Text>
                        </TouchableOpacity>

                        {draftCustomerId === null && (
                          <Input label="Customer / Guest Name" placeholder="e.g. Sipho Kumalo" value={dineInGuestName} onChangeText={setDineInGuestName} />
                        )}

                        <View gap="xs">
                          <Text variant="caption" weight="bold" color="textSecondary">Registered Customers:</Text>
                          {customers === undefined ? (
                            <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: Spacing.lg }} />
                          ) : (() => {
                            const filtered = customers?.filter(c => c.name.toLowerCase().includes(dineInCustomerSearchQuery.toLowerCase()) || matchesPhoneQuery(c.phone, dineInCustomerSearchQuery)) || [];
                            if (filtered.length === 0) return <View padding="md" bg="panel" rounded="xl" style={{ alignItems: "center" }}><Text variant="caption" color="textMuted">No customers registered yet</Text></View>;
                            return (
                              <View gap="xs">
                                {filtered.slice(0, 5).map((cust: any) => {
                                  const isSelected = draftCustomerId === cust._id;
                                  return (
                                    <TouchableOpacity key={cust._id} activeOpacity={0.8} onPress={() => { setDraftCustomerId(cust._id); setDineInGuestName(cust.name); }}
                                      style={{ padding: Spacing.md, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryLight : theme.surface, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                      <View row align="center" gap="sm">
                                        <Avatar name={cust.name} size="sm" />
                                        <View>
                                          <Text variant="bodySm" weight="bold">{cust.name}</Text>
                                          {cust.phone ? <Text variant="caption" color="textSecondary">{formatPhoneNumber(cust.phone)}</Text> : null}
                                        </View>
                                      </View>
                                      {isSelected && <Check size={16} color={theme.primary} />}
                                    </TouchableOpacity>
                                  );
                                })}
                              </View>
                            );
                          })()}
                        </View>
                      </View>
                    )}
                  </ScrollView>

                  {/* Footer buttons */}
                  {dineInStep === 1 ? (
                    <View row gap="sm" style={{ marginTop: Spacing.md }}>
                      <Button variant="soft" color="neutral" size="lg" label="Cancel" onPress={() => { setIsAddItemsOpen(false); setRestaurantDraftItems([]); setDraftCustomerId(null); }} style={{ flex: 1, borderRadius: Radius.xl }} />
                      <Button variant="solid" color="primary" size="lg" label="Next" disabled={restaurantDraftItems.filter(item => item.qty > 0).length === 0} onPress={() => setDineInStep(2)} style={{ flex: 2, borderRadius: Radius.xl }} />
                    </View>
                  ) : (
                    <View row gap="sm" style={{ marginTop: Spacing.md }}>
                      <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setDineInStep(1)} style={{ flex: 1, borderRadius: Radius.xl }} />
                      <Button variant="solid" color="success" size="lg" iconLeft={<Play size={18} color="white" />} label="Send to Kitchen" loading={isSubmitting} onPress={async () => {
                        const itemsToAdd = restaurantDraftItems.filter(item => item.qty > 0).map(item => ({ productId: item.product._id as any, name: item.product.name, qty: item.qty, price: item.pricePaid, cost: item.product.cost, selectedAddons: item.selectedAddons.length > 0 ? item.selectedAddons : undefined }));
                        if (itemsToAdd.length === 0) { showToast("Please select at least one menu item", "error"); return; }
                        setIsSubmitting(true);
                        const payload = { organisationId: activeOrgId as any, tableId: selectedTable._id as any, items: itemsToAdd, customerId: draftCustomerId as any || undefined };
                        try {
                          if (!isOnline) {
                            await addOfflineOpToQueue("restaurant_add_items", "api.restaurant.addItemsToTab", payload);
                            const currentTables = restaurantTables || [];
                            const updatedTables = currentTables.map(t => {
                              if (t._id !== selectedTable._id) return t;
                              const existingItems = t.activeOrder?.items || [];
                              const nextItems = [...existingItems];
                              itemsToAdd.forEach(item => { const match = nextItems.find(x => x.productId === item.productId); if (match) match.qty += item.qty; else nextItems.push({ productId: item.productId, name: item.name, qty: item.qty, price: item.price, cost: item.cost }); });
                              const nextSubtotal = nextItems.reduce((sum, x) => sum + x.price * x.qty, 0);
                              return { ...t, status: "occupied", activeOrder: { ...t.activeOrder, _id: t.activeOrder?._id || `offline_order_${Date.now()}`, organisationId: activeOrgId, tableId: t._id, items: nextItems, subtotal: nextSubtotal, discount: t.activeOrder?.discount || 0, total: nextSubtotal, customerId: draftCustomerId || undefined, customerName: customers?.find(c => c._id === draftCustomerId)?.name || dineInGuestName || undefined } };
                            });
                            await setCachedData(`cache:restaurant_tables:${activeOrgId}`, updatedTables);
                            showToast("Dining tab updated locally (operating offline) 🍽️", "success");
                            setIsAddItemsOpen(false); setIsTableDrawerOpen(false); setRestaurantDraftItems([]); setDraftCustomerId(null); setSelectedTable(null); return;
                          }
                          await addItemsToTab(payload);
                          showToast("Dining tab updated! Items sent to kitchen.", "success");
                          setIsAddItemsOpen(false); setIsTableDrawerOpen(false); setRestaurantDraftItems([]); setDraftCustomerId(null); setSelectedTable(null);
                        } catch (err: any) { showToast(err.message || "Failed to update dining tab", "error"); }
                        finally { setIsSubmitting(false); }
                      }} style={{ flex: 2, borderRadius: Radius.xl }} />
                    </View>
                  )}
                </View>
              </View>
            )}
          </KeyboardAvoidingView>
        </View>
      </Modal>


      {/* Table Status Sheet */}
      <BottomSheet isOpen={isStatusSheetOpen} onClose={() => setIsStatusSheetOpen(false)} snapPoints={["45%", "65%"]}>
        {selectedTable && (
          <View gap="md">
            <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
              <Text variant="body" weight="bold">Clear {selectedTable.name}</Text>
              <TouchableOpacity activeOpacity={0.7} onPress={() => setIsStatusSheetOpen(false)} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                <X size={16} color={theme.text} />
              </TouchableOpacity>
            </View>
            <View gap="sm" style={{ marginTop: Spacing.sm }}>
              <Text variant="bodySm" color="textSecondary" style={{ textAlign: "center", marginBottom: Spacing.sm }}>Are you sure you want to manually reset this table status? Warning: Resetting to Vacant (Free) or Dirty will orphan the active dining tab order.</Text>
              <Button variant="solid" color="success" size="md" label="Set table status to Vacant (Free)" loading={isSubmitting} onPress={async () => {
                setIsSubmitting(true);
                const payload = { organisationId: activeOrgId as any, tableId: selectedTable._id as any, status: "free" as const };
                try {
                  if (!isOnline) {
                    await addOfflineOpToQueue("restaurant_table_status", "api.restaurant.updateTableStatus", payload);
                    const currentTables = restaurantTables || [];
                    await setCachedData(`cache:restaurant_tables:${activeOrgId}`, currentTables.map(t => t._id === selectedTable._id ? { ...t, status: "free", activeOrder: null } : t));
                    showToast("Table status manually set to Vacant locally 🍽️", "success");
                    setIsStatusSheetOpen(false); setIsTableDrawerOpen(false); setSelectedTable(null); return;
                  }
                  await updateTableStatus(payload);
                  showToast("Table status manually set to Vacant", "success");
                  setIsStatusSheetOpen(false); setIsTableDrawerOpen(false); setSelectedTable(null);
                } catch (e: any) { showToast(e.message || "Failed to update table status", "error"); }
                finally { setIsSubmitting(false); }
              }} style={{ borderRadius: Radius.xl }} />
              <Button variant="solid" color="secondary" size="md" label="Set table status to Dirty" loading={isSubmitting} onPress={async () => {
                setIsSubmitting(true);
                const payload = { organisationId: activeOrgId as any, tableId: selectedTable._id as any, status: "dirty" as const };
                try {
                  if (!isOnline) {
                    await addOfflineOpToQueue("restaurant_table_status", "api.restaurant.updateTableStatus", payload);
                    const currentTables = restaurantTables || [];
                    await setCachedData(`cache:restaurant_tables:${activeOrgId}`, currentTables.map(t => t._id === selectedTable._id ? { ...t, status: "dirty", activeOrder: null } : t));
                    showToast("Table status manually set to Dirty locally 🍽️", "success");
                    setIsStatusSheetOpen(false); setIsTableDrawerOpen(false); setSelectedTable(null); return;
                  }
                  await updateTableStatus(payload);
                  showToast("Table status manually set to Dirty", "success");
                  setIsStatusSheetOpen(false); setIsTableDrawerOpen(false); setSelectedTable(null);
                } catch (e: any) { showToast(e.message || "Failed to update table status", "error"); }
                finally { setIsSubmitting(false); }
              }} style={{ borderRadius: Radius.xl }} />
              <Button variant="soft" color="primary" size="md" label="Close overrides" onPress={() => setIsStatusSheetOpen(false)} style={{ borderRadius: Radius.xl }} />
            </View>
          </View>
        )}
      </BottomSheet>

      {/* Checkout Wizard for dining */}
      {selectedTable && selectedTable.activeOrder && (
        <CheckoutWizard isOpen={isCheckoutOpen} onClose={() => setIsCheckoutOpen(false)}
          cart={selectedTable.activeOrder.items.map((item: any) => ({ product: { _id: item.productId || "", name: item.name, price: item.price, cost: item.cost }, qty: item.qty, selectedAddons: item.selectedAddons || [], pricePaid: item.price }))}
          total={selectedTable.activeOrder.total} existingOrderId={selectedTable.activeOrderId} tableId={selectedTable._id}
          onComplete={() => { setIsCheckoutOpen(false); setIsTableDrawerOpen(false); setSelectedTable(null); showToast("Dining tab finalized! Table freed.", "success"); }} />
      )}

      {/* Takeaway Order Modal */}
      <Modal
        visible={isTakeawayOrderModalOpen}
        animationType="slide"
        transparent={false}
        presentationStyle="pageSheet"
        onRequestClose={() => { setIsTakeawayOrderModalOpen(false); }}
      >
        <View flex style={{ backgroundColor: theme.background }}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
            <View flex style={{ minHeight: 400 }}>
              {/* Progress Bar Header */}
              <View style={{ backgroundColor: theme.panel, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: theme.border }}>
                <StepProgress
                  steps={["Select Menu Items", "Customer Details", "Fulfillment"]}
                  currentStep={takeawayStep - 1}
                />
              </View>

              {/* Modal Body */}
              <View flex style={{ padding: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.xl }}>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingTop: Spacing.sm }} style={{ flex: 1 }}>
                  {takeawayStep === 1 && (
                    <View flex style={{ minHeight: 350 }}>
                      <Text variant="caption" weight="bold" color="textSecondary" style={{ marginBottom: Spacing.xs }}>Menu Catalog</Text>
                      <ProductCatalogSelector onSelectItems={setTakeawayItems} activeItems={takeawayItems} />
                    </View>
                  )}

                  {takeawayStep === 2 && (
                    <View gap="md">
                      {/* Customer CRM section */}
                      <Text variant="bodySm" weight="bold">Customer Details</Text>
                      <View row align="center" gap="sm">
                        <View row align="center" bg="panel" rounded="2xl" paddingX="md" style={{ flex: 1, height: 48, borderWidth: 1, borderColor: theme.border }}>
                          <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
                          <TextInput placeholder="Search customer by name/phone..." placeholderTextColor={theme.textMuted} value={takeawayCustomerSearchQuery} onChangeText={setTakeawayCustomerSearchQuery} style={{ flex: 1, color: theme.text, fontSize: 14 }} />
                          {takeawayCustomerSearchQuery ? <TouchableOpacity onPress={() => setTakeawayCustomerSearchQuery("")}><X size={16} color={theme.textMuted} /></TouchableOpacity> : null}
                        </View>
                        <TouchableOpacity activeOpacity={0.7} onPress={() => setIsRegisteringCustomer(true)} style={{ width: 48, height: 48, borderRadius: Radius.xl, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" }}>
                          <Plus size={20} color="white" />
                        </TouchableOpacity>
                      </View>

                      <TouchableOpacity activeOpacity={0.8} onPress={() => { setTakeawayCustomerId(null); setTakeawayGuestName(""); showToast("Guest selected", "info"); }}
                        style={{ padding: Spacing.md, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: takeawayCustomerId === null ? theme.primary : theme.border, backgroundColor: takeawayCustomerId === null ? theme.primaryLight : theme.panel, flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
                        <Users size={16} color={takeawayCustomerId === null ? theme.primary : theme.textSecondary} />
                        <Text variant="bodySm" weight="bold" color={takeawayCustomerId === null ? "primaryText" : "textSecondary"}>Guest Customer</Text>
                      </TouchableOpacity>

                      {takeawayCustomerId === null && (
                        <Input label="Customer / Guest Name" placeholder="e.g. Sipho Kumalo" value={takeawayGuestName} onChangeText={setTakeawayGuestName} />
                      )}

                      <View gap="xs">
                        <Text variant="caption" weight="bold" color="textSecondary">Registered Customers:</Text>
                        {customers === undefined ? (
                          <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: Spacing.lg }} />
                        ) : (() => {
                          const filtered = customers?.filter(c => c.name.toLowerCase().includes(takeawayCustomerSearchQuery.toLowerCase()) || matchesPhoneQuery(c.phone, takeawayCustomerSearchQuery)) || [];
                          if (filtered.length === 0) return <View padding="md" bg="panel" rounded="xl" style={{ alignItems: "center" }}><Text variant="caption" color="textMuted">No customers registered yet</Text></View>;
                          return (
                            <View gap="xs">
                              {filtered.slice(0, 5).map((cust: any) => {
                                const isSelected = takeawayCustomerId === cust._id;
                                return (
                                  <TouchableOpacity key={cust._id} activeOpacity={0.8} onPress={() => { setTakeawayCustomerId(cust._id); setTakeawayGuestName(cust.name); }}
                                    style={{ padding: Spacing.md, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryLight : theme.surface, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                    <View row align="center" gap="sm">
                                      <Avatar name={cust.name} size="sm" />
                                      <View>
                                        <Text variant="bodySm" weight="bold">{cust.name}</Text>
                                        {cust.phone ? <Text variant="caption" color="textSecondary">{formatPhoneNumber(cust.phone)}</Text> : null}
                                      </View>
                                    </View>
                                    {isSelected && <Check size={16} color={theme.primary} />}
                                  </TouchableOpacity>
                                );
                              })}
                            </View>
                          );
                        })()}
                      </View>
                    </View>
                  )}

                  {takeawayStep === 3 && (
                    <View gap="md">
                      {/* Fulfillment Details */}
                      <Text variant="bodySm" weight="bold">Fulfillment Method</Text>
                      <View row gap="sm">
                        <TouchableOpacity activeOpacity={0.8} onPress={() => setTakeawayFulfillmentType("pickup")}
                          style={{ flex: 1, paddingVertical: Spacing.md, borderRadius: Radius.xl, borderWidth: takeawayFulfillmentType === "pickup" ? 2 : 1, borderColor: takeawayFulfillmentType === "pickup" ? theme.primary : theme.border, backgroundColor: takeawayFulfillmentType === "pickup" ? theme.primaryLight : theme.panel, alignItems: "center", justifyContent: "center" }}>
                          <ShoppingBag size={20} color={takeawayFulfillmentType === "pickup" ? theme.primary : theme.textSecondary} style={{ marginBottom: 4 }} />
                          <Text variant="caption" weight="bold" color={takeawayFulfillmentType === "pickup" ? "primaryText" : "textSecondary"}>Pickup / Collection</Text>
                        </TouchableOpacity>
                        <TouchableOpacity activeOpacity={0.8} onPress={() => setTakeawayFulfillmentType("delivery")}
                          style={{ flex: 1, paddingVertical: Spacing.md, borderRadius: Radius.xl, borderWidth: takeawayFulfillmentType === "delivery" ? 2 : 1, borderColor: takeawayFulfillmentType === "delivery" ? theme.secondary : theme.border, backgroundColor: takeawayFulfillmentType === "delivery" ? theme.secondaryLight : theme.panel, alignItems: "center", justifyContent: "center" }}>
                          <Truck size={20} color={takeawayFulfillmentType === "delivery" ? theme.secondaryText : theme.textSecondary} style={{ marginBottom: 4 }} />
                          <Text variant="caption" weight="bold" style={{ color: takeawayFulfillmentType === "delivery" ? theme.secondaryText : theme.textSecondary }}>Delivery</Text>
                        </TouchableOpacity>
                      </View>

                      {takeawayFulfillmentType === "delivery" && (
                        <Textarea label="Delivery Address (in text)" placeholder="e.g. 142 Gwigwi Mrwebi St, Newtown" value={takeawayAddress} onChangeText={setTakeawayAddress} />
                      )}

                      <Textarea label="Order Notes / Note" placeholder="e.g. No onions, extra chili sauce" value={takeawayNotes} onChangeText={setTakeawayNotes} />
                    </View>
                  )}
                </ScrollView>

                {/* Footer Buttons */}
                {takeawayStep === 1 && (
                  <View row gap="sm" style={{ marginTop: Spacing.md }}>
                    <Button variant="soft" color="neutral" size="lg" label="Close" onPress={() => setIsTakeawayOrderModalOpen(false)} style={{ flex: 1, borderRadius: Radius.xl }} />
                    <Button variant="solid" color="primary" size="lg" label="Next" disabled={takeawayItems.filter(item => item.qty > 0).length === 0} onPress={() => setTakeawayStep(2)} style={{ flex: 2, borderRadius: Radius.xl }} />
                  </View>
                )}
                {takeawayStep === 2 && (
                  <View row gap="sm" style={{ marginTop: Spacing.md }}>
                    <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setTakeawayStep(1)} style={{ flex: 1, borderRadius: Radius.xl }} />
                    <Button variant="solid" color="primary" size="lg" label="Next" onPress={() => setTakeawayStep(3)} style={{ flex: 2, borderRadius: Radius.xl }} />
                  </View>
                )}
                {takeawayStep === 3 && (
                  <View row gap="sm" style={{ marginTop: Spacing.md }}>
                    <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setTakeawayStep(2)} style={{ flex: 1, borderRadius: Radius.xl }} />
                    <Button variant="solid" color="success" size="lg" label="Create Order" loading={isSubmitting} onPress={async () => {
                      if (!activeOrgId) return;
                      const itemsList = takeawayItems.filter(item => item.qty > 0).map(item => ({
                        productId: item.product._id as any,
                        name: item.product.name,
                        qty: item.qty,
                        price: item.pricePaid,
                        cost: item.product.cost,
                        selectedAddons: item.selectedAddons.length > 0 ? item.selectedAddons : undefined
                      }));
                      if (itemsList.length === 0) { showToast("Please select at least one menu item", "error"); return; }
                      setIsSubmitting(true);
                      try {
                        const subtotal = itemsList.reduce((sum, item) => sum + item.price * item.qty, 0);
                        const resolvedCustomerId = takeawayCustomerId || undefined;
                        const tempId = `offline_order_${Date.now()}`;
                        await createOnlineOrder({
                          organisationId: activeOrgId as any,
                          customerId: resolvedCustomerId as any,
                          items: itemsList,
                          subtotal,
                          discount: 0,
                          total: subtotal,
                          paymentMethod: "cash",
                          amountPaid: 0,
                          changeGiven: 0,
                          status: "open",
                          orderSource: "pos",
                          orderType: "takeaway",
                          fulfillmentStatus: "pending",
                          deliveryAddress: takeawayFulfillmentType === "delivery" ? takeawayAddress.trim() || undefined : undefined,
                          notes: takeawayNotes.trim() || undefined,
                          tempId: tempId as any
                        });
                        showToast("Takeaway order logged successfully!", "success");
                        setIsTakeawayOrderModalOpen(false);
                      } catch (err: any) {
                        showToast(err.message || "Failed to create takeaway order", "error");
                      } finally {
                        setIsSubmitting(false);
                      }
                    }} style={{ flex: 2, borderRadius: Radius.xl }} />
                  </View>
                )}
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Order Detail Sheet for takeaway */}
      <BottomSheet isOpen={isOrderDetailModalOpen} onClose={() => { setIsOrderDetailModalOpen(false); setSelectedOrder(null); }} snapPoints={["65%", "90%"]}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}>
          {selectedOrder && (
            <>
              <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
                <View><Text variant="body" weight="bold">Order #{selectedOrder._id.substring(0, 6)}</Text></View>
                <TouchableOpacity activeOpacity={0.7} onPress={() => setIsOrderDetailModalOpen(false)} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                  <X size={16} color={theme.text} />
                </TouchableOpacity>
              </View>

              {/* Fulfillment Status Progress Tracker */}
              <View style={{ paddingVertical: Spacing.sm }}>
                <Text variant="caption" weight="bold" color="textMuted" style={{ marginBottom: Spacing.sm }}>FULFILLMENT STATUS</Text>
                <View row align="center" justify="space-between" style={{ paddingHorizontal: Spacing.lg, position: "relative" }}>
                  <View style={{ position: "absolute", left: "10%", right: "10%", top: 10, height: 3, backgroundColor: theme.border, zIndex: 1 }} />
                  <View style={{ position: "absolute", left: "10%", width: selectedOrder.fulfillmentStatus === "pending" || !selectedOrder.fulfillmentStatus ? "0%" : selectedOrder.fulfillmentStatus === "preparing" ? "33%" : selectedOrder.fulfillmentStatus === "ready" || selectedOrder.fulfillmentStatus === "shipped" ? "66%" : "80%", top: 10, height: 3, backgroundColor: theme.primary, zIndex: 2 }} />
                  {([{ key: "pending", label: "Pending" }, { key: "preparing", label: "Kitchen" }, { key: "ready", label: "Ready" }, { key: "completed", label: "Completed" }] as const).map((step, idx) => {
                    const states = ["pending", "preparing", "ready", "completed"];
                    const currentStatus = selectedOrder.fulfillmentStatus || "pending";
                    const currentIdx = states.indexOf(currentStatus);
                    const stepIdx = states.indexOf(step.key);
                    const isPassed = stepIdx <= currentIdx;
                    const isCurrent = currentStatus === step.key || (step.key === "ready" && currentStatus === "shipped");
                    return (
                      <View key={step.key} align="center" style={{ zIndex: 3, width: 60 }}>
                        <View centered style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: isPassed ? theme.primary : theme.panel, borderWidth: 2, borderColor: isCurrent ? theme.primary : (isPassed ? theme.primary : theme.border) }}>
                          {isPassed && !isCurrent ? <CheckCircle2 size={12} color="white" /> : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: isCurrent ? "white" : theme.textMuted }} />}
                        </View>
                        <Text variant="caption" weight="bold" style={{ fontSize: 9, marginTop: 4, color: isCurrent ? theme.primary : (isPassed ? theme.text : theme.textMuted) }}>{step.label}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              {/* Customer & Fulfillment Details Card */}
              <Card border bg="panel" style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.xs }}>
                <View row justify="space-between" align="center">
                  <Text variant="caption" weight="bold" color="textSecondary">CRM CUSTOMER & DELIVERY</Text>
                  <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: selectedOrder.status === "paid" ? theme.successLight : theme.warningLight }}>
                    <Text variant="caption" weight="bold" style={{ fontSize: 8, color: selectedOrder.status === "paid" ? theme.successText : theme.warningText }}>{selectedOrder.status === "paid" ? "PAID" : "UNPAID"}</Text>
                  </View>
                </View>
                <View row align="center" gap="xs"><User size={14} color={theme.text} /><Text variant="bodySm" weight="bold">{selectedOrder.customerName || "Anonymous Guest"}</Text></View>
                {selectedOrder.customerPhone && <View row align="center" gap="xs"><Phone size={10} color={theme.textSecondary} /><Text variant="caption" color="textSecondary">{formatPhoneNumber(selectedOrder.customerPhone)}</Text></View>}
                {selectedOrder.deliveryAddress && <View row align="center" gap="xs"><MapPin size={10} color={theme.textSecondary} /><Text variant="caption" color="textSecondary">Address: {selectedOrder.deliveryAddress}</Text></View>}
                {selectedOrder.notes && <View row align="center" gap="xs"><FileText size={10} color={theme.warning} /><Text variant="caption" color="warningText" weight="medium">Note: {selectedOrder.notes}</Text></View>}
              </Card>

              {/* Ordered Items summary */}
              <View gap="xs">
                <Text variant="caption" weight="bold" color="textMuted">ORDERED MENU ITEMS</Text>
                <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm }}>
                  {selectedOrder.items.map((item: any, idx: number) => (
                    <View key={idx} row justify="space-between" align="center">
                      <View>
                        <Text variant="bodySm" weight="bold">{item.qty}x {item.name}</Text>
                        {item.selectedAddons?.length > 0 ? <Text variant="caption" color="textMuted">+ {item.selectedAddons.join(", ")}</Text> : null}
                      </View>
                      <Text variant="bodySm" weight="bold">{formatCurrency(item.price * item.qty)}</Text>
                    </View>
                  ))}
                  <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
                  <View row justify="space-between"><Text variant="caption" color="textSecondary">Subtotal</Text><Text variant="caption" color="textSecondary" weight="medium">{formatCurrency(selectedOrder.subtotal)}</Text></View>
                  {selectedOrder.discount > 0 && <View row justify="space-between"><Text variant="caption" color="error">Discount</Text><Text variant="caption" color="error" weight="bold">-{formatCurrency(selectedOrder.discount)}</Text></View>}
                  <View row justify="space-between"><Text variant="body" weight="bold">Total Amount</Text><Text variant="body" weight="bold" color="primaryText">{formatCurrency(selectedOrder.total)}</Text></View>
                </Card>
              </View>

              {/* Fulfillment Actions */}
              <View gap="sm" style={{ marginTop: Spacing.md }}>
                {(selectedOrder.fulfillmentStatus === "pending" || !selectedOrder.fulfillmentStatus) && (
                  <Button variant="solid" color="primary" size="lg" iconLeft={<Play size={18} color="white" />} label="Accept & Send to Kitchen" loading={isSubmitting} onPress={() => handleFulfillmentTransition("preparing")} style={{ borderRadius: Radius.xl }} />
                )}
                {selectedOrder.fulfillmentStatus === "preparing" && (
                  <Button variant="solid" color="primary" size="lg" iconLeft={<CheckCircle2 size={18} color="white" />} label="Mark as Ready for Pickup" loading={isSubmitting} onPress={() => handleFulfillmentTransition("ready")} style={{ borderRadius: Radius.xl }} />
                )}
                {(selectedOrder.fulfillmentStatus === "ready" || selectedOrder.fulfillmentStatus === "shipped") && (
                  <>
                    {selectedOrder.status !== "paid" ? (
                      <>
                        <Button variant="solid" color="success" size="lg" iconLeft={<ShoppingCart size={18} color="white" />} label="Mark as Paid & Complete" loading={isSubmitting} onPress={async () => {
                          setTakeawayCheckoutCart(selectedOrder.items.map((item: any) => ({ product: { _id: item.productId || "", name: item.name, price: item.price }, qty: item.qty, selectedAddons: item.selectedAddons || [], pricePaid: item.price })));
                          setTakeawayCheckoutTotal(selectedOrder.total);
                          setTakeawayCheckoutCustomerId(selectedOrder.customerId || undefined);
                          setTakeawayCheckoutOrderId(selectedOrder._id);
                          setIsOrderDetailModalOpen(false);
                          setSelectedOrder(null);
                          setTakeawayCheckoutOpen(true);
                        }} style={{ borderRadius: Radius.xl }} />
                        <Button variant="soft" color="success" size="lg" iconLeft={<CheckCircle2 size={18} color={theme.successText} />} label="Complete without Payment" loading={isSubmitting} onPress={() => handleFulfillmentTransition("completed")} style={{ borderRadius: Radius.xl }} />
                      </>
                    ) : (
                      <Button variant="solid" color="success" size="lg" iconLeft={<CheckCircle2 size={18} color="white" />} label="Mark Delivered & Complete Order" loading={isSubmitting} onPress={() => handleFulfillmentTransition("completed")} style={{ borderRadius: Radius.xl }} />
                    )}
                  </>
                )}

                {/* WhatsApp notification Deep Link */}
                {selectedOrder.customerPhone && (
                  <Button variant="soft" color="success" size="lg" iconLeft={<MessageSquare size={18} color={theme.successText} />} label="Send WhatsApp Status Alert" onPress={async () => {
                    const phone = selectedOrder.customerPhone || "";
                    const cleanPhone = phone.replace(/[^0-9+]/g, "");
                    const shopName = activeOrg?.name || "Our Restaurant";
                    const orderNum = selectedOrder._id.substring(0, 6);
                    const total = formatCurrency(selectedOrder.total);
                    let statusText = "", msgDetail = "";
                    switch (selectedOrder.fulfillmentStatus) {
                      case "pending": statusText = "PENDING 🕒"; msgDetail = "We have received your order and our chefs will start cooking shortly."; break;
                      case "preparing": statusText = "PREPARING IN KITCHEN 🍳"; msgDetail = "Our chefs are cooking your fresh meal right now."; break;
                      case "ready": statusText = "READY FOR PICKUP 🛍️"; msgDetail = "Your meal is fresh, packed, and hot! Ready for collection."; break;
                      case "completed": statusText = "COLLECTED & COMPLETED ✅"; msgDetail = "Your food order has been successfully picked up/delivered."; break;
                      default: statusText = "CONFIRMED"; msgDetail = "Thank you for dining with us.";
                    }
                    const messageText = `Hi *${selectedOrder.customerName || "Customer"}*!\n\nThis is *${shopName}* notifying you that your Food Order *#${orderNum}* (Total: *${total}*) is now *${statusText}*.\n\n${msgDetail}\n\nThank you for choosing *${shopName}*!`;
                    try {
                      const { Linking: RNLinking } = require("react-native");
                      const supported = await RNLinking.canOpenURL(`whatsapp://send?phone=${cleanPhone}&text=${encodeURIComponent(messageText)}`);
                      if (supported) await RNLinking.openURL(`whatsapp://send?phone=${cleanPhone}&text=${encodeURIComponent(messageText)}`);
                      else await RNLinking.openURL(`https://wa.me/${cleanPhone.replace("+", "")}?text=${encodeURIComponent(messageText)}`);
                      showToast("WhatsApp deep-link opened!", "success");
                    } catch (err) { showToast("Failed to open WhatsApp native app", "error"); }
                  }} style={{ borderRadius: Radius.xl }} />
                )}

                {selectedOrder.fulfillmentStatus !== "completed" && selectedOrder.fulfillmentStatus !== "cancelled" && (
                  <Button variant="soft" color="error" size="lg" label="Cancel Order" loading={isSubmitting} onPress={() => handleFulfillmentTransition("cancelled")} style={{ borderRadius: Radius.xl }} />
                )}
              </View>
            </>
          )}
        </ScrollView>
      </BottomSheet>

      {/* Checkout Wizard for Takeaway */}
      <CheckoutWizard
        isOpen={takeawayCheckoutOpen}
        onClose={() => setTakeawayCheckoutOpen(false)}
        cart={takeawayCheckoutCart}
        total={takeawayCheckoutTotal}
        existingOrderId={takeawayCheckoutOrderId}
        initialCustomerId={takeawayCheckoutCustomerId}
        initialStep={2}
        onComplete={async (orderId) => {
          setTakeawayCheckoutOpen(false);
          // Update order fulfillment status to completed now that it is paid
          try {
            await updateFulfillmentStatus({ organisationId: activeOrgId as any, orderId: takeawayCheckoutOrderId as any, fulfillmentStatus: "completed" });
            showToast("Takeaway order paid & completed successfully! 🏁", "success");
          } catch (e: any) {
            showToast("Failed to complete order status", "error");
          }
        }}
      />

      {/* CRM Customer Registration inline - shared by Dine-In and Takeaway */}
      <RegisterCustomerModal
        isOpen={isRegisteringCustomer}
        onClose={() => setIsRegisteringCustomer(false)}
        onSubmit={async (name, phone) => {
          setIsSavingCustomer(true);
          try {
            const tempCustomerId = `offline_cust_${Date.now()}`;
            const payload = { organisationId: activeOrgId as any, name, phone, tempCustomerId };
            if (!isOnline) {
              await createCustomer(payload);
              if (isTakeawayOrderModalOpen) {
                setTakeawayCustomerId(tempCustomerId);
                setTakeawayGuestName(name);
              } else if (isAddItemsOpen) {
                setDraftCustomerId(tempCustomerId);
                setDineInGuestName(name);
              }
              setIsRegisteringCustomer(false);
              showToast(`Customer ${name} registered locally 👥`, "success");
            } else {
              const res = await createCustomer(payload);
              const finalId = res || tempCustomerId;
              if (isTakeawayOrderModalOpen) {
                setTakeawayCustomerId(finalId);
                setTakeawayGuestName(name);
              } else if (isAddItemsOpen) {
                setDraftCustomerId(finalId);
                setDineInGuestName(name);
              }
              setIsRegisteringCustomer(false);
              showToast(`Customer ${name} registered successfully`, "success");
            }
          } catch (err: any) {
            showToast(err.message || "Failed to register customer", "error");
          } finally {
            setIsSavingCustomer(false);
          }
        }}
        isSubmitting={isSavingCustomer}
      />
    </View>
  );
});

RestaurantOps.displayName = "RestaurantOps";

const styles = StyleSheet.create({
  kanbanColumn: {
    width: 280,
    marginRight: Spacing.sm,
  },
});

