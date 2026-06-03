import React, { useState, useMemo } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Modal, KeyboardAvoidingView, Platform } from "react-native";
import { Users, Plus, Play, X, Coffee, Sparkles, ShoppingBag, CheckCircle2, ShoppingCart } from "lucide-react-native";
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { formatCurrency } from "@/lib/formatters";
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
import { setCachedData } from "@/lib/storage";
import { ProductCatalogSelector } from "@/components/ProductCatalogSelector";
import { CheckoutWizard } from "@/components/CheckoutWizard";
import { getChannelConfig, getOrderAge } from "./opsHelpers";

export function RestaurantOps() {
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { activeOrg, activeOrgId } = useOrganization();
  const { isOnline } = useConnection();
  const { addOfflineOpToQueue, addOfflineOrderToQueue } = useSync();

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
        return { ...t, status: "occupied", activeOrder: { _id: t.activeOrder?._id || `offline_order_${Date.now()}`, organisationId: activeOrgId, tableId: t._id, items: nextItems, subtotal: nextSubtotal, discount: t.activeOrder?.discount || 0, total: nextSubtotal, customerId: args.customerId || undefined, customerName: customers?.find((c: any) => c._id === args.customerId)?.name || undefined } };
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
  const { mutate: createOnlineOrder } = useOfflineMutation(api.orders.createOnlineOrder);

  const [takeawayTab, setTakeawayTab] = useState<"dinein" | "takeaway">("dinein");
  const [isTableDrawerOpen, setIsTableDrawerOpen] = useState(false);
  const [isAddItemsOpen, setIsAddItemsOpen] = useState(false);
  const [isStatusSheetOpen, setIsStatusSheetOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [selectedTable, setSelectedTable] = useState<any>(null);
  const [restaurantDraftItems, setRestaurantDraftItems] = useState<any[]>([]);
  const [draftCustomerId, setDraftCustomerId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Takeaway
  const [isTakeawayOrderModalOpen, setIsTakeawayOrderModalOpen] = useState(false);
  const [takeawayCustomerId, setTakeawayCustomerId] = useState<string | null>(null);
  const [takeawayGuestName, setTakeawayGuestName] = useState("");
  const [takeawayItems, setTakeawayItems] = useState<Record<string, number>>({});
  const [takeawayNotes, setTakeawayNotes] = useState("");

  // Order detail for takeaway
  const [isOrderDetailModalOpen, setIsOrderDetailModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<any>(null);

  // Auto-seed tables
  React.useEffect(() => {
    if (activeOrgId && restaurantTables && restaurantTables.length === 0) {
      const triggerSeed = async () => {
        try {
          if (!isOnline) {
            const defaultTables = Array.from({ length: 8 }, (_, i) => ({ _id: `local_table_${i + 1}_${activeOrgId}`, organisationId: activeOrgId, name: `Table ${i + 1}`, status: "free", capacity: 4 }));
            await setCachedData(`cache:restaurant_tables:${activeOrgId}`, defaultTables);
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

  const takeawayOrders = useMemo(() => (ordersList || []).filter((o: any) => o.orderType === "takeaway" && o.status !== "completed" && o.status !== "cancelled"), [ordersList]);

  const resolvedOrders = useMemo(() => {
    if (!ordersList) return [];
    return ordersList.map((order: any) => {
      const cust = customers?.find(c => c._id === order.customerId);
      return { ...order, customerName: cust?.name || order.guestName, customerPhone: cust?.phone };
    });
  }, [ordersList, customers]);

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
            <Text variant="caption" weight="bold" color={takeawayTab === "dinein" ? "white" : "textSecondary"}>Dine In</Text>
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.8} onPress={() => setTakeawayTab("takeaway")}
            style={{ flex: 1, paddingVertical: Spacing.sm, borderRadius: Radius.xl, backgroundColor: takeawayTab === "takeaway" ? theme.primary : theme.panel, alignItems: "center", borderWidth: 1, borderColor: takeawayTab === "takeaway" ? theme.primary : theme.border }}>
            <Text variant="caption" weight="bold" color={takeawayTab === "takeaway" ? "white" : "textSecondary"}>Takeaway ({takeawayOrders.length})</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xl }} style={{ flex: 1 }}>
        {takeawayTab === "dinein" ? (
          <>
            <View row gap="md" style={{ flexWrap: "wrap", justifyContent: "space-between" }}>
              {restaurantTables.map((table: any) => {
                const isFree = table.status === "free";
                const isOccupied = table.status === "occupied";
                const isBilling = table.status === "billing";
                const isDirty = table.status === "dirty";
                let borderColor = theme.border;
                let bgColor = theme.surface;
                let statusLabel = "FREE";
                let statusColor = "white";
                let statusBg = "#22C55E";
                if (isOccupied) { statusLabel = "DINING"; statusBg = "#F97316"; }
                else if (isBilling) { statusLabel = "BILLING"; statusBg = "#000000"; }
                else if (isDirty) { statusLabel = "DIRTY"; statusBg = "#6B7280"; }
                const itemsCount = table.activeOrder?.items?.reduce((sum: number, item: any) => sum + item.qty, 0) || 0;
                const totalAmount = table.activeOrder?.total || 0;
                return (
                  <TouchableOpacity key={table._id} activeOpacity={0.8} onPress={() => { setSelectedTable(table); setIsTableDrawerOpen(true); }} style={{ width: "47%", marginBottom: Spacing.md }}>
                    <Card shadow="sm" border style={{ height: 124, padding: Spacing.md, borderRadius: Radius.xl, justifyContent: "space-between", borderColor: borderColor, borderWidth: 1, backgroundColor: bgColor }}>
                      <View row justify="space-between" align="center">
                        <Text variant="bodySm" weight="bold">{table.name}</Text>
                        <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: statusBg }}>
                          <Text variant="caption" weight="bold" style={{ fontSize: 8, color: statusColor, textTransform: "uppercase" }}>{statusLabel}</Text>
                        </View>
                      </View>
                      <View style={{ gap: 2 }}>
                        {isFree && <><Text variant="bodySm" weight="bold" color="text">Available</Text><Text variant="caption" color="textMuted" style={{ fontSize: 10 }}>Tap to seat guest</Text></>}
                        {isOccupied && <><Text variant="body" weight="bold" color="primaryText">{formatCurrency(totalAmount)}</Text><Text variant="caption" color="textSecondary" style={{ fontSize: 10 }}>{itemsCount} items ordered</Text></>}
                        {isBilling && <><Text variant="body" weight="bold" color="warningText">{formatCurrency(totalAmount)}</Text><Text variant="caption" color="warningText" weight="bold" style={{ fontSize: 10 }}>Pending cashout</Text></>}
                        {isDirty && <><Text variant="bodySm" weight="bold" color="textMuted">Needs cleaning</Text><Text variant="caption" color="textMuted" style={{ fontSize: 10 }}>Tap to make free</Text></>}
                      </View>
                    </Card>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Button variant="soft" color="primary" size="lg" iconLeft={<ShoppingBag size={18} color={theme.primary} />} label="New Takeaway Order"
              onPress={() => { setTakeawayCustomerId(null); setTakeawayGuestName(""); setTakeawayItems({}); setTakeawayNotes(""); setIsTakeawayOrderModalOpen(true); }}
              style={{ borderRadius: Radius.xl, marginTop: Spacing.sm }} />
          </>
        ) : (
          <View gap="md">
            <View row justify="space-between" align="center">
              <Text variant="body" weight="bold">Takeaway Queue</Text>
              <Button variant="solid" color="primary" size="sm" iconLeft={<Plus size={14} color="white" />} label="New Order"
                onPress={() => { setTakeawayCustomerId(null); setTakeawayGuestName(""); setTakeawayItems({}); setTakeawayNotes(""); setIsTakeawayOrderModalOpen(true); }}
                style={{ borderRadius: Radius.full, height: 32 }} />
            </View>
            {takeawayOrders.length === 0 ? (
              <View centered style={{ paddingVertical: Spacing.xl }}><ShoppingBag size={32} color={theme.textMuted} /><Text variant="bodySm" color="textMuted" style={{ marginTop: Spacing.sm }}>No active takeaway orders</Text><Text variant="caption" color="textMuted">Tap "New Order" to create one</Text></View>
            ) : takeawayOrders.map((order: any) => (
              <TouchableOpacity key={order._id} activeOpacity={0.8} onPress={() => { setSelectedOrder(order); setIsOrderDetailModalOpen(true); }}>
                <Card border style={{ padding: Spacing.md, borderRadius: Radius.xl, borderColor: theme.border, backgroundColor: theme.surface }}>
                  <View row justify="space-between" align="center">
                    <Text variant="bodySm" weight="bold">{order.customerName || "Guest"}</Text>
                    <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: order.status === "paid" ? theme.successLight : theme.warningLight }}>
                      <Text variant="caption" weight="bold" style={{ fontSize: 8, color: order.status === "paid" ? theme.successText : theme.warningText }}>{order.status === "paid" ? "PAID" : "OPEN"}</Text>
                    </View>
                  </View>
                  <Text variant="caption" color="textSecondary" style={{ marginTop: 2 }}>{order.items?.length || 0} items - {formatCurrency(order.total || 0)}</Text>
                  <Text variant="caption" color="textMuted" style={{ fontSize: 9, marginTop: 2 }}>{new Date(order._creationTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text>
                </Card>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>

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
                <Button variant="solid" color="primary" size="md" label="Open Dining Tab & Add Items" onPress={() => { setRestaurantDraftItems([]); setDraftCustomerId(null); setIsAddItemsOpen(true); }} style={{ borderRadius: Radius.xl, marginTop: Spacing.md, width: "100%" }} />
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
                  <Button variant="solid" color="primary" size="lg" iconLeft={<Plus size={18} color="white" />} label="Add Items to Tab" onPress={() => { setRestaurantDraftItems([]); setDraftCustomerId(selectedTable.activeOrder?.customerId || null); setIsAddItemsOpen(true); }} style={{ borderRadius: Radius.xl }} />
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
            <View flex style={{ padding: Spacing.lg, paddingBottom: Spacing.xl }}>
              {selectedTable && (
                <View gap="md" style={{ flex: 1 }}>
                  <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
                    <Text variant="body" weight="bold">Add Items to {selectedTable.name}</Text>
                    <TouchableOpacity activeOpacity={0.7} onPress={() => setIsAddItemsOpen(false)} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                      <X size={16} color={theme.text} />
                    </TouchableOpacity>
                  </View>
                  <View gap="xs">
                    <Text variant="bodySm" weight="bold">Attach Customer CRM (Optional)</Text>
                    {customers && customers.length > 0 ? (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingVertical: Spacing.xs }}>
                        <TouchableOpacity activeOpacity={0.8} onPress={() => setDraftCustomerId(null)}
                          style={{ paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: draftCustomerId === null ? theme.primary : theme.border, backgroundColor: draftCustomerId === null ? theme.primaryLight : theme.panel }}>
                          <Text variant="caption" weight="bold" color={draftCustomerId === null ? "primaryText" : "textSecondary"}>Anonymous Cash Customer</Text>
                        </TouchableOpacity>
                        {customers.map((cust: any) => {
                          const isSelected = draftCustomerId === cust._id;
                          return (<TouchableOpacity key={cust._id} activeOpacity={0.8} onPress={() => setDraftCustomerId(cust._id)}
                            style={{ paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryLight : theme.panel }}>
                            <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>👤 {cust.name}</Text>
                          </TouchableOpacity>);
                        })}
                      </ScrollView>
                    ) : null}
                  </View>
                  <View style={{ flex: 1, minHeight: 250 }}>
                    <Text variant="bodySm" weight="bold">Menu Catalog</Text>
                    <ProductCatalogSelector onSelectItems={setRestaurantDraftItems} activeItems={restaurantDraftItems} />
                  </View>
                  <Button variant="solid" color="success" size="lg" iconLeft={<Play size={18} color="white" />} label="Send to Kitchen (Confirm Tab)" loading={isSubmitting} onPress={async () => {
                    const itemsToAdd = restaurantDraftItems.filter(item => item.qty > 0).map(item => ({ productId: item.product._id as any, name: item.product.name, qty: item.qty, price: item.pricePaid, cost: item.product.cost }));
                    if (itemsToAdd.length === 0) { showToast("Please select at least one item", "error"); return; }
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
                          return { ...t, status: "occupied", activeOrder: { _id: t.activeOrder?._id || `offline_order_${Date.now()}`, organisationId: activeOrgId, tableId: t._id, items: nextItems, subtotal: nextSubtotal, discount: t.activeOrder?.discount || 0, total: nextSubtotal, customerId: draftCustomerId || undefined, customerName: customers?.find(c => c._id === draftCustomerId)?.name || undefined } };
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
                  }} style={{ borderRadius: Radius.xl, marginTop: Spacing.sm }} />
                </View>
              )}
            </View>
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

      {/* Takeaway Order Sheet */}
      <BottomSheet isOpen={isTakeawayOrderModalOpen} onClose={() => { setIsTakeawayOrderModalOpen(false); setTakeawayCustomerId(null); setTakeawayGuestName(""); setTakeawayItems({}); setTakeawayNotes(""); }} snapPoints={["75%", "95%"]}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}>
          <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
            <Text variant="body" weight="bold">New Takeaway Order</Text>
            <TouchableOpacity activeOpacity={0.7} onPress={() => setIsTakeawayOrderModalOpen(false)} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
              <X size={16} color={theme.text} />
            </TouchableOpacity>
          </View>
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Customer (Optional)</Text>
            {customers && customers.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingVertical: 4 }}>
                <TouchableOpacity activeOpacity={0.8} onPress={() => { setTakeawayCustomerId(null); setTakeawayGuestName(""); }} style={{ paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.xl, borderWidth: takeawayCustomerId === null ? 1.5 : 1, borderColor: takeawayCustomerId === null ? theme.primary : theme.border, backgroundColor: takeawayCustomerId === null ? theme.primaryLight : theme.panel }}>
                  <Text variant="caption" weight="bold" color={takeawayCustomerId === null ? "primaryText" : "textSecondary"}>Guest</Text>
                </TouchableOpacity>
                {customers.map((cust: any) => {
                  const isSelected = takeawayCustomerId === cust._id;
                  return (<TouchableOpacity key={cust._id} activeOpacity={0.8} onPress={() => { setTakeawayCustomerId(cust._id); setTakeawayGuestName(cust.name); }} style={{ paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.xl, borderWidth: isSelected ? 1.5 : 1, borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryLight : theme.panel }}>
                    <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>{cust.name}</Text>
                  </TouchableOpacity>);
                })}
              </ScrollView>
            ) : null}
            {takeawayCustomerId === null && <Input label="Guest Name" placeholder="e.g. Sipho Kumalo" value={takeawayGuestName} onChangeText={setTakeawayGuestName} />}
          </View>
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Menu Items</Text>
            {productsList && productsList.length > 0 ? (
              <View style={{ gap: Spacing.xs }}>
                {productsList.filter((p: any) => !p.archived).map((prod: any) => {
                  const qty = takeawayItems[prod._id] || 0;
                  return (<TouchableOpacity key={prod._id} activeOpacity={0.8} onPress={() => setTakeawayItems(prev => ({ ...prev, [prod._id]: qty + 1 }))}
                    style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderRadius: Radius.lg, borderWidth: qty > 0 ? 1.5 : 1, borderColor: qty > 0 ? theme.primary : theme.border, backgroundColor: qty > 0 ? theme.primaryLight : theme.panel }}>
                    <Text variant="bodySm" weight="bold">{prod.name}</Text>
                    <View row align="center" gap="sm">
                      <Text variant="caption" weight="bold" color="primaryText">{formatCurrency(prod.price)}</Text>
                      {qty > 0 && (
                        <View row align="center" gap="xs">
                          <TouchableOpacity onPress={() => setTakeawayItems(prev => { const copy = { ...prev }; if (copy[prod._id] <= 1) delete copy[prod._id]; else copy[prod._id] -= 1; return copy; })}>
                            <View centered style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: theme.panel, borderWidth: 1, borderColor: theme.border }}><Text variant="caption" weight="bold" color="textSecondary">-</Text></View>
                          </TouchableOpacity>
                          <Text variant="bodySm" weight="bold">{qty}</Text>
                          <TouchableOpacity onPress={() => setTakeawayItems(prev => ({ ...prev, [prod._id]: qty + 1 }))}>
                            <View centered style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: theme.primary }}><Text variant="caption" weight="bold" color="white">+</Text></View>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>);
                })}
              </View>
            ) : <Text variant="caption" color="textMuted">No menu items found. Add products to catalog first.</Text>}
          </View>
          <Input label="Order Notes (Optional)" placeholder="e.g. Extra napkins, no onions" value={takeawayNotes} onChangeText={setTakeawayNotes} />
          <Button variant="solid" color="primary" size="lg" label="Place Takeaway Order" onPress={async () => {
            if (!activeOrgId) return;
            const itemEntries = Object.entries(takeawayItems);
            if (itemEntries.length === 0) { showToast("Please select at least one item", "error"); return; }
            setIsSubmitting(true);
            try {
              const itemsList = itemEntries.map(([id, qty]) => { const prod = productsList?.find(p => p._id === id); return { productId: id as any, name: prod?.name || "Menu Item", qty, price: prod?.price || 0, cost: prod?.cost }; });
              const subtotal = itemsList.reduce((s, i) => s + i.price * i.qty, 0);
              await createOnlineOrder({ organisationId: activeOrgId as any, customerId: takeawayCustomerId as any || undefined, items: itemsList, subtotal, discount: 0, total: subtotal, paymentMethod: "cash", amountPaid: 0, changeGiven: 0, status: "open", orderSource: "pos", orderType: "takeaway", fulfillmentStatus: "pending", notes: takeawayNotes.trim() || undefined });
              showToast("Takeaway order created!", "success");
              setIsTakeawayOrderModalOpen(false); setTakeawayCustomerId(null); setTakeawayGuestName(""); setTakeawayItems({}); setTakeawayNotes("");
            } catch (err: any) { showToast(err.message || "Failed to create takeaway order", "error"); }
            finally { setIsSubmitting(false); }
          }} style={{ borderRadius: Radius.xl, marginTop: Spacing.md }} />
        </ScrollView>
      </BottomSheet>

      {/* Order Detail Sheet for takeaway */}
      <BottomSheet isOpen={isOrderDetailModalOpen} onClose={() => { setIsOrderDetailModalOpen(false); setSelectedOrder(null); }} snapPoints={["65%", "90%"]}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}>
          {selectedOrder && (
            <>
              <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
                <Text variant="body" weight="bold">Order #{selectedOrder._id.substring(0, 6)}</Text>
                <TouchableOpacity activeOpacity={0.7} onPress={() => setIsOrderDetailModalOpen(false)} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                  <X size={16} color={theme.text} />
                </TouchableOpacity>
              </View>
              <View gap="xs">
                <Text variant="caption" weight="bold" color="textMuted">ORDERED ITEMS</Text>
                <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm }}>
                  {selectedOrder.items.map((item: any, idx: number) => (
                    <View key={idx} row justify="space-between" align="center">
                      <View><Text variant="bodySm" weight="bold">{item.qty}x {item.name}</Text><Text variant="caption" color="textSecondary">{formatCurrency(item.price)} each</Text></View>
                      <Text variant="bodySm" weight="bold">{formatCurrency(item.price * item.qty)}</Text>
                    </View>
                  ))}
                  <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
                  <View row justify="space-between"><Text variant="caption" color="textSecondary">Subtotal</Text><Text variant="caption" color="textSecondary" weight="medium">{formatCurrency(selectedOrder.subtotal)}</Text></View>
                  {selectedOrder.discount > 0 && <View row justify="space-between"><Text variant="caption" color="error">Discount</Text><Text variant="caption" color="error" weight="bold">-{formatCurrency(selectedOrder.discount)}</Text></View>}
                  <View row justify="space-between"><Text variant="body" weight="bold">Total Amount</Text><Text variant="body" weight="bold" color="primaryText">{formatCurrency(selectedOrder.total)}</Text></View>
                </Card>
              </View>
            </>
          )}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({

});
