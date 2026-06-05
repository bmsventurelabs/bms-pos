import React, { useState, useMemo, forwardRef, useImperativeHandle } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, KeyboardAvoidingView, Platform, TextInput, Modal } from "react-native";
import { Users, User, Phone, Layers, MapPin, MessageSquare, ShoppingCart, Package, Hash, ShoppingBag, Clock, CheckCircle2, Truck, Plus, Play, CheckCircle, X, FileText, Sparkles, PackageCheck, Search, Settings, Check } from "lucide-react-native";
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
import { ProductCatalogSelector } from "@/components/ProductCatalogSelector";
import { CheckoutWizard } from "@/components/CheckoutWizard";
import { RegisterCustomerModal } from "@/components/RegisterCustomerModal";
import { getChannelConfig, getOrderAge, isSameDay } from "./opsHelpers";
import { getCachedData, setCachedData } from "@/lib/storage";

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

export interface RetailOpsHandle {
  openNewOrder: () => void;
}

const RetailOps = forwardRef<RetailOpsHandle, {}>((props, ref) => {
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { activeOrg, activeOrgId } = useOrganization();
  const { isOnline } = useConnection();
  const { addOfflineOpToQueue } = useSync();

  const { data: ordersList } = useOfflineQuery<any[]>(api.orders.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:orders:${activeOrgId}`);
  const { data: productsList } = useOfflineQuery<any[]>(api.products.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:products:${activeOrgId}`);
  const { data: customers } = useOfflineQuery<any[]>(api.customers.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:customers:${activeOrgId}`);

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

  // Resolve default channel based on configured channels
  const defaultChannel = useMemo(() => {
    const channels = (activeOrg as any)?.orderChannels;
    if (channels && channels.length > 0) {
      const firstCh = channels[0];
      return typeof firstCh === "object" && firstCh !== null && firstCh.name ? firstCh.name : String(firstCh);
    }
    return "whatsapp";
  }, [activeOrg]);

  const [retailFilter, setRetailFilter] = useState<string>("all");
  const [isExternalOrderModalOpen, setIsExternalOrderModalOpen] = useState(false);
  const [isOrderDetailModalOpen, setIsOrderDetailModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // External order form multi-step states
  const [orderStep, setOrderStep] = useState<1 | 2 | 3 | 4>(1);
  const [orderSource, setOrderSource] = useState<string>(defaultChannel);
  const [orderCustomerId, setOrderCustomerId] = useState<string | null>(null);
  const [orderGuestName, setOrderGuestName] = useState("");
  const [retailOrderItems, setRetailOrderItems] = useState<any[]>([]);
  const [orderNotes, setOrderNotes] = useState("");
  const [orderAddress, setOrderAddress] = useState("");
  const [orderCustomerSearchQuery, setOrderCustomerSearchQuery] = useState("");
  const [isRegisteringCustomer, setIsRegisteringCustomer] = useState(false);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);

  // Generic checkout states
  const [genericCheckoutOpen, setGenericCheckoutOpen] = useState(false);
  const [genericCheckoutCart, setGenericCheckoutCart] = useState<any[]>([]);
  const [genericCheckoutTotal, setGenericCheckoutTotal] = useState(0);
  const [genericCheckoutCustomerId, setGenericCheckoutCustomerId] = useState<string | undefined>(undefined);
  const [genericCheckoutOrderId, setGenericCheckoutOrderId] = useState<string | undefined>(undefined);
  const [genericCheckoutStep, setGenericCheckoutStep] = useState<0 | 1 | 2 | 3>(0);
  const [genericOnCompleteCallback, setGenericOnCompleteCallback] = useState<(() => void) | null>(null);

  const resetOrderForm = () => {
    setOrderStep(1);
    setOrderSource(defaultChannel);
    setOrderCustomerId(null);
    setOrderGuestName("");
    setRetailOrderItems([]);
    setOrderNotes("");
    setOrderAddress("");
    setOrderCustomerSearchQuery("");
  };

  useImperativeHandle(ref, () => ({ openNewOrder: () => { resetOrderForm(); setIsExternalOrderModalOpen(true); } }));

  const resolvedOrders = useMemo(() => {
    if (!ordersList) return [];
    return ordersList.map((order: any) => {
      const cust = customers?.find(c => c._id === order.customerId);
      return { ...order, customerName: cust?.name || order.guestName, customerPhone: cust?.phone };
    });
  }, [ordersList, customers]);

  const onlineOrders = useMemo(() => {
    return resolvedOrders.filter((order: any) => {
      const isOnline = order.orderSource && order.orderSource !== "pos" && order.fulfillmentStatus;
      return isOnline && (retailFilter === "all" || order.orderSource === retailFilter) && order.fulfillmentStatus !== "cancelled";
    });
  }, [resolvedOrders, retailFilter]);

  const pCount = resolvedOrders.filter(o => o.orderSource && o.orderSource !== "pos" && o.fulfillmentStatus === "pending").length;
  const prCount = resolvedOrders.filter(o => o.orderSource && o.orderSource !== "pos" && o.fulfillmentStatus === "preparing").length;
  const rCount = resolvedOrders.filter(o => o.orderSource && o.orderSource !== "pos" && (o.fulfillmentStatus === "ready" || o.fulfillmentStatus === "shipped")).length;
  const cCount = resolvedOrders.filter(o => o.orderSource && o.orderSource !== "pos" && o.fulfillmentStatus === "completed" && isSameDay(o._creationTime, new Date())).length;

  const pendingOrders = onlineOrders.filter(o => o.fulfillmentStatus === "pending");
  const preparingOrders = onlineOrders.filter(o => o.fulfillmentStatus === "preparing");
  const readyOrders = onlineOrders.filter(o => o.fulfillmentStatus === "ready" || o.fulfillmentStatus === "shipped");
  const completedOrders = resolvedOrders.filter(o => o.orderSource && o.orderSource !== "pos" && o.fulfillmentStatus === "completed" && (retailFilter === "all" || o.orderSource === retailFilter));

  const handleCreateExternalOrder = async () => {
    if (!activeOrgId) return;
    const itemsList = retailOrderItems.filter(item => item.qty > 0).map(item => ({
      productId: item.product._id as any,
      name: item.product.name,
      qty: item.qty,
      price: item.pricePaid,
      cost: item.product.cost
    }));
    if (itemsList.length === 0) { showToast("Please select at least one product", "error"); return; }
    setIsSubmitting(true);
    try {
      const subtotal = itemsList.reduce((sum, item) => sum + item.price * item.qty, 0);
      const resolvedCustomerId = orderCustomerId === "anonymous" ? undefined : (orderCustomerId as any || undefined);
      const tempId = `offline_order_${Date.now()}`;
      await createOnlineOrder({
        organisationId: activeOrgId as any,
        customerId: resolvedCustomerId,
        items: itemsList,
        subtotal,
        discount: 0,
        total: subtotal,
        paymentMethod: "cash",
        amountPaid: 0,
        changeGiven: 0,
        status: "open",
        orderSource: orderSource as any,
        orderType: "online",
        fulfillmentStatus: "pending",
        deliveryAddress: orderAddress.trim() || undefined,
        notes: orderNotes.trim() || undefined,
        tempId: tempId as any
      });
      showToast("External order logged successfully!", "success");
      setIsExternalOrderModalOpen(false);
      resetOrderForm();
    } catch (err: any) {
      showToast(err.message || "Failed to log external order", "error");
    } finally {
      setIsSubmitting(false);
    }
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

  const handleSendWhatsAppAlert = async () => {
    if (!selectedOrder) return;
    const phone = selectedOrder.customerPhone || "";
    if (!phone) { showToast("Customer has no registered phone number", "error"); return; }
    const cleanPhone = phone.replace(/[^0-9+]/g, "");
    const shopName = activeOrg?.name || "BMS Retail";
    const orderNum = selectedOrder._id.substring(0, 6);
    const total = formatCurrency(selectedOrder.total);
    let statusText = "", msgDetail = "";
    switch (selectedOrder.fulfillmentStatus) {
      case "pending": statusText = "PENDING 🕒"; msgDetail = "We have received your order and our staff will begin preparing it shortly."; break;
      case "preparing": statusText = "PREPARING / PACKING 📦"; msgDetail = "We are currently packing your ordered items with care."; break;
      case "ready": statusText = "READY FOR PICKUP 🛍️"; msgDetail = "Your package is ready! Please visit our store to collect your items."; break;
      case "shipped": statusText = "OUT FOR DELIVERY 🚚"; msgDetail = "Your package has been handed to our courier and is on its way to your address."; break;
      case "completed": statusText = "DELIVERED & COMPLETED ✅"; msgDetail = "Your order has been successfully delivered and completed."; break;
      default: statusText = "CONFIRMED"; msgDetail = "Thank you for shopping with us.";
    }
    const messageText = `Hi *${selectedOrder.customerName || "Customer"}*!\n\nThis is *${shopName}* notifying you that your Order *#${orderNum}* (Total: *${total}*) is now *${statusText}*.\n\n${msgDetail}\n\nThank you for choosing *${shopName}*!`;
    try {
      const { Linking } = require("react-native");
      const supported = await Linking.canOpenURL(`whatsapp://send?phone=${cleanPhone}&text=${encodeURIComponent(messageText)}`);
      if (supported) await Linking.openURL(`whatsapp://send?phone=${cleanPhone}&text=${encodeURIComponent(messageText)}`);
      else await Linking.openURL(`https://wa.me/${cleanPhone.replace("+", "")}?text=${encodeURIComponent(messageText)}`);
      showToast("WhatsApp deep-link opened!", "success");
    } catch (err) { showToast("Failed to open WhatsApp native app", "error"); }
  };

  const renderOrderCard = (order: any) => {
    const channel = getChannelConfig(order.orderSource, isDark, (activeOrg as any)?.orderChannels);
    const isPaid = order.status === "paid";
    return (
      <TouchableOpacity key={order._id} activeOpacity={0.85} onPress={() => { setSelectedOrder(order); setIsOrderDetailModalOpen(true); }} style={{ marginBottom: Spacing.sm }}>
        <Card border shadow="sm" style={{ padding: Spacing.md, borderRadius: Radius.xl, borderColor: theme.border, backgroundColor: theme.surface, gap: Spacing.xs }}>
          <View row align="center" justify="space-between">
            <View row align="center" gap="xs" rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: channel.bgColor }}>
              {channel.icon}
              <Text variant="caption" weight="bold" style={{ fontSize: 9, color: channel.textColor }}>{channel.label}</Text>
            </View>
            <View row align="center" gap="xs"><Clock size={10} color={theme.textMuted} /><Text variant="caption" color="textMuted" style={{ fontSize: 9 }}>{getOrderAge(order.localCreatedAt)}</Text></View>
          </View>
          <View style={{ marginVertical: 2 }}>
            <View row align="center" gap="xs" style={{ marginBottom: 4 }}><User size={12} color={theme.textSecondary} /><Text variant="bodySm" weight="bold">{order.customerName || "Anonymous Customer"}</Text></View>
            <View style={{ marginTop: 2, gap: 1 }}>{order.items.map((item: any, idx: number) => <Text key={idx} variant="caption" color="textSecondary" numberOfLines={1}>{item.qty}x {item.name}</Text>)}</View>
          </View>
          <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 2 }} />
          <View row align="center" justify="space-between">
            <Text variant="bodySm" weight="bold" color="primaryText">{formatCurrency(order.total)}</Text>
            <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: isPaid ? theme.successLight : theme.warningLight }}>
              <Text variant="caption" weight="bold" style={{ fontSize: 8, color: isPaid ? theme.successText : theme.warningText }}>{isPaid ? "PAID" : "UNPAID"}</Text>
            </View>
          </View>
        </Card>
      </TouchableOpacity>
    );
  };

  const renderRetailKanbanColumn = (title: string, list: any[], icon: React.ReactNode) => {
    let columnBg: string;
    if (title === "New / Pending") columnBg = isDark ? "#1E293B" : "#64748B";
    else if (title === "Preparing") columnBg = isDark ? "#1E1B4B" : "#6366F1";
    else if (title === "Ready / Dispatched") columnBg = isDark ? "#451A03" : "#D97706";
    else columnBg = isDark ? "#064E3B" : "#059669";
    return (
      <View style={[styles.kanbanColumn, { marginRight: Spacing.xs }]}>
        <Card border style={{ flex: 1, backgroundColor: columnBg, borderColor: theme.border, borderRadius: Radius.xl, padding: Spacing.sm }}>
          <View row align="center" justify="space-between" style={{ paddingHorizontal: Spacing.xs, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: Spacing.md }}>
            <View row align="center" gap="xs">{icon}<Text variant="bodySm" weight="bold" style={{ color: "white" }}>{title}</Text></View>
            <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: "#000000" }}><Text variant="caption" weight="bold" style={{ fontSize: 9, color: "white" }}>{list.length}</Text></View>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Spacing.md }}>
            {list.length > 0 ? list.map(order => renderOrderCard(order)) : <View centered style={{ paddingVertical: Spacing.xl, opacity: 0.5 }}><Text variant="caption" style={{ color: "white" }}>No orders in this stage</Text></View>}
          </ScrollView>
        </Card>
      </View>
    );
  };

  if (ordersList === undefined || productsList === undefined) {
    return <View centered flex style={{ padding: Spacing.xl }}><ActivityIndicator size="large" color={theme.primary} /><Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>Loading online orders...</Text></View>;
  }

  return (
    <View flex style={{ height: "100%" }}>
      {/* Stats bar */}
      <View paddingX="md" paddingY="sm" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, paddingVertical: 2 }}>
          <Card border={false} style={{ width: 135, padding: Spacing.sm, borderRadius: Radius.lg, backgroundColor: isDark ? "#1E293B" : "#F1F5F9", flexDirection: "row", alignItems: "center", gap: Spacing.xs }}>
            <View centered rounded="full" style={{ width: 24, height: 24, backgroundColor: isDark ? "#384252" : "#E2E8F0" }}><Clock size={12} color={theme.textSecondary} /></View>
            <View><Text variant="caption" style={{ fontSize: 8 }} color="textSecondary" weight="medium">PENDING</Text><Text variant="bodySm" weight="bold">{pCount}</Text></View>
          </Card>
          <Card border={false} style={{ width: 135, padding: Spacing.sm, borderRadius: Radius.lg, backgroundColor: isDark ? "#312E81" : "#EEF2FF", flexDirection: "row", alignItems: "center", gap: Spacing.xs }}>
            <View centered rounded="full" style={{ width: 24, height: 24, backgroundColor: isDark ? "#3730A3" : "#E0E7FF" }}><Layers size={12} color="#6366F1" /></View>
            <View><Text variant="caption" style={{ fontSize: 8 }} color="textSecondary" weight="medium">PACKING</Text><Text variant="bodySm" weight="bold">{prCount}</Text></View>
          </Card>
          <Card border={false} style={{ width: 135, padding: Spacing.sm, borderRadius: Radius.lg, backgroundColor: isDark ? "#78350F" : "#FEF3C7", flexDirection: "row", alignItems: "center", gap: Spacing.xs }}>
            <View centered rounded="full" style={{ width: 24, height: 24, backgroundColor: isDark ? "#92400E" : "#FDE68A" }}><Truck size={12} color="#F59E0B" /></View>
            <View><Text variant="caption" style={{ fontSize: 8 }} color="textSecondary" weight="medium">READY/SHIPPED</Text><Text variant="bodySm" weight="bold">{rCount}</Text></View>
          </Card>
          <Card border={false} style={{ width: 135, padding: Spacing.sm, borderRadius: Radius.lg, backgroundColor: isDark ? "#064E3B" : "#ECFDF5", flexDirection: "row", alignItems: "center", gap: Spacing.xs }}>
            <View centered rounded="full" style={{ width: 24, height: 24, backgroundColor: isDark ? "#065F46" : "#D1FAE5" }}><CheckCircle2 size={12} color="#10B981" /></View>
            <View><Text variant="caption" style={{ fontSize: 8 }} color="textSecondary" weight="medium">DELIVERED TODAY</Text><Text variant="bodySm" weight="bold">{cCount}</Text></View>
          </Card>
        </ScrollView>
      </View>

      {/* Channel filters */}
      <View paddingX="md" paddingY="sm" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingVertical: 2 }}>
          <TouchableOpacity activeOpacity={0.8} onPress={() => setRetailFilter("all")}
            style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.full, borderWidth: retailFilter === "all" ? 1.5 : 0, borderColor: theme.primary, backgroundColor: retailFilter === "all" ? theme.primaryLight : theme.panel, gap: Spacing.xs }}>
            <ShoppingBag size={14} color={retailFilter === "all" ? theme.primary : theme.textSecondary} />
            <Text variant="caption" weight="bold" color={retailFilter === "all" ? "primaryText" : "textSecondary"}>All</Text>
          </TouchableOpacity>
          {((activeOrg as any)?.orderChannels || ["whatsapp", "ecommerce", "marketplace"]).map((chItem: any) => {
            const src = typeof chItem === "object" && chItem !== null && chItem.name ? chItem.name : String(chItem);
            const config = getChannelConfig(src, isDark, (activeOrg as any)?.orderChannels, 14);
            const isSelected = retailFilter === src;
            return (
              <TouchableOpacity 
                key={src} 
                activeOpacity={0.8} 
                onPress={() => setRetailFilter(src)}
                style={{ 
                  flexDirection: "row", 
                  alignItems: "center", 
                  paddingHorizontal: Spacing.lg, 
                  paddingVertical: Spacing.sm, 
                  borderRadius: Radius.full, 
                  borderWidth: isSelected ? 1.5 : 0, 
                  borderColor: theme.primary, 
                  backgroundColor: isSelected ? config.bgColor : theme.panel, 
                  gap: Spacing.xs 
                }}
              >
                {React.cloneElement(config.icon, {
                  color: isSelected ? config.textColor : theme.textSecondary
                })}
                <Text variant="caption" weight="bold" style={{ color: isSelected ? config.textColor : theme.textSecondary }}>
                  {config.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Kanban lanes */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }} style={{ flex: 1 }}>
        {renderRetailKanbanColumn("New / Pending", pendingOrders, <Clock size={14} color="white" />)}
        {renderRetailKanbanColumn("Preparing", preparingOrders, <Layers size={14} color="white" />)}
        {renderRetailKanbanColumn("Ready / Dispatched", readyOrders, <Truck size={14} color="white" />)}
        {renderRetailKanbanColumn("Completed", completedOrders, <CheckCircle2 size={14} color="white" />)}
      </ScrollView>

      {/* External Order Modal */}
      <Modal
        visible={isExternalOrderModalOpen}
        animationType="slide"
        transparent={false}
        presentationStyle="pageSheet"
        onRequestClose={() => { setIsExternalOrderModalOpen(false); resetOrderForm(); }}
      >
        <View flex style={{ backgroundColor: theme.background }}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
            <View flex style={{ minHeight: 400 }}>
              {/* Progress Bar at the top alone inside a grey div with top roundness */}
              <View style={{ backgroundColor: theme.panel, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: theme.border }}>
                <StepProgress
                  steps={["Channel", "Customer", "Products", "Delivery"]}
                  currentStep={orderStep - 1}
                />
              </View>

              {/* Modal content body padded */}
              <View flex style={{ padding: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.xl }}>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingTop: Spacing.sm }} style={{ flex: 1 }}>
                  {orderStep === 1 && (
                    <View gap="md">
                      <Text variant="bodySm" weight="bold">Order Channel</Text>
                      <View row gap="sm" style={{ flexWrap: "wrap" }}>
                        {((activeOrg as any)?.orderChannels || ["whatsapp", "ecommerce", "marketplace"]).map((chItem: any) => {
                          const src = typeof chItem === "object" && chItem !== null && chItem.name ? chItem.name : String(chItem);
                          const config = getChannelConfig(src, isDark, (activeOrg as any)?.orderChannels, 20);
                          const isSelected = orderSource === src;
                          return (
                            <TouchableOpacity 
                              key={src} 
                              activeOpacity={0.8} 
                              onPress={() => setOrderSource(src)}
                              style={{ 
                                flex: 1, 
                                minWidth: 80, 
                                paddingVertical: Spacing.md, 
                                borderRadius: Radius.xl, 
                                borderWidth: isSelected ? 2 : 1, 
                                borderColor: isSelected ? config.color : theme.border, 
                                backgroundColor: isSelected ? config.bgColor : theme.panel, 
                                alignItems: "center", 
                                justifyContent: "center" 
                              }}
                            >
                              <View style={{ marginBottom: 4 }}>
                                {React.cloneElement(config.icon, {
                                  color: isSelected ? config.textColor : theme.textSecondary
                                })}
                              </View>
                              <Text variant="caption" weight="bold" style={{ color: isSelected ? config.textColor : theme.textSecondary }}>{config.label}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {orderStep === 2 && (
                    <View gap="md">
                      <View row align="center" gap="sm">
                        <View row align="center" bg="panel" rounded="2xl" paddingX="md" style={{ flex: 1, height: 48, borderWidth: 1, borderColor: theme.border }}>
                          <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
                          <TextInput placeholder="Search customer by name/phone..." placeholderTextColor={theme.textMuted} value={orderCustomerSearchQuery} onChangeText={setOrderCustomerSearchQuery} style={{ flex: 1, color: theme.text, fontSize: 14 }} />
                          {orderCustomerSearchQuery ? <TouchableOpacity onPress={() => setOrderCustomerSearchQuery("")}><X size={16} color={theme.textMuted} /></TouchableOpacity> : null}
                        </View>
                        <TouchableOpacity activeOpacity={0.7} onPress={() => setIsRegisteringCustomer(true)} style={{ width: 48, height: 48, borderRadius: Radius.xl, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" }}>
                          <Plus size={20} color="white" />
                        </TouchableOpacity>
                      </View>

                      <TouchableOpacity activeOpacity={0.8} onPress={() => { setOrderCustomerId("anonymous"); setOrderGuestName(""); showToast("Guest Customer selected", "info"); }}
                        style={{ padding: Spacing.md, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: orderCustomerId === "anonymous" || orderCustomerId === null ? theme.primary : theme.border, backgroundColor: orderCustomerId === "anonymous" || orderCustomerId === null ? theme.primaryLight : theme.panel, flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
                        <Users size={16} color={orderCustomerId === "anonymous" || orderCustomerId === null ? theme.primary : theme.textSecondary} />
                        <Text variant="bodySm" weight="bold" color={orderCustomerId === "anonymous" || orderCustomerId === null ? "primaryText" : "textSecondary"}>Guest Customer</Text>
                      </TouchableOpacity>

                      {(orderCustomerId === "anonymous" || orderCustomerId === null) && (
                        <Input label="Customer Name (Optional)" placeholder="e.g. Sipho Kumalo" value={orderGuestName} onChangeText={setOrderGuestName} />
                      )}

                      <View gap="xs">
                        <Text variant="caption" weight="bold" color="textSecondary">Registered Customers:</Text>
                        {customers === undefined ? (
                          <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: Spacing.lg }} />
                        ) : (() => {
                          const filtered = customers?.filter(c => c.name.toLowerCase().includes(orderCustomerSearchQuery.toLowerCase()) || matchesPhoneQuery(c.phone, orderCustomerSearchQuery)) || [];
                          if (filtered.length === 0) return <View padding="md" bg="panel" rounded="xl" style={{ alignItems: "center" }}><Text variant="caption" color="textMuted">No customers registered yet</Text></View>;
                          return (
                            <View gap="xs">
                              {filtered.slice(0, 5).map((cust: any) => {
                                const isSelected = orderCustomerId === cust._id;
                                return (
                                  <TouchableOpacity key={cust._id} activeOpacity={0.8} onPress={() => { setOrderCustomerId(cust._id); setOrderGuestName(cust.name); }}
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

                  {orderStep === 3 && (
                    <View gap="md" style={{ flex: 1, minHeight: 300 }}>
                      <ProductCatalogSelector onSelectItems={setRetailOrderItems} activeItems={retailOrderItems} />
                    </View>
                  )}

                  {orderStep === 4 && (
                    <View gap="md">
                      <Textarea label="Delivery Address (Optional)" placeholder="e.g. 142 Gwigwi Mrwebi St, Newtown" value={orderAddress} onChangeText={setOrderAddress} />
                      <Textarea label="Order Notes (Optional)" placeholder="e.g. Leave with security guard at front gate" value={orderNotes} onChangeText={setOrderNotes} />
                    </View>
                  )}
                </ScrollView>

                {/* Step Navigation Footer */}
                {orderStep === 1 && (
                  <View row gap="sm" style={{ marginTop: Spacing.md }}>
                    <Button variant="soft" color="neutral" size="lg" label="Close" onPress={() => setIsExternalOrderModalOpen(false)} style={{ flex: 1, borderRadius: Radius.xl }} />
                    <Button variant="solid" color="primary" size="lg" label="Next" onPress={() => setOrderStep(2)} style={{ flex: 2, borderRadius: Radius.xl }} />
                  </View>
                )}
                {orderStep === 2 && (
                  <View row gap="sm" style={{ marginTop: Spacing.md }}>
                    <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setOrderStep(1)} style={{ flex: 1, borderRadius: Radius.xl }} />
                    <Button variant="solid" color="primary" size="lg" label="Next" onPress={() => setOrderStep(3)} style={{ flex: 2, borderRadius: Radius.xl }} />
                  </View>
                )}
                {orderStep === 3 && (
                  <View row gap="sm" style={{ marginTop: Spacing.md }}>
                    <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setOrderStep(2)} style={{ flex: 1, borderRadius: Radius.xl }} />
                    <Button variant="solid" color="primary" size="lg" label="Next" disabled={retailOrderItems.length === 0} onPress={() => setOrderStep(4)} style={{ flex: 2, borderRadius: Radius.xl }} />
                  </View>
                )}
                {orderStep === 4 && (
                  <View row gap="sm" style={{ marginTop: Spacing.md }}>
                    <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setOrderStep(3)} style={{ flex: 1, borderRadius: Radius.xl }} />
                    <Button variant="solid" color="success" size="lg" label="Create External Order" loading={isSubmitting} onPress={handleCreateExternalOrder} style={{ flex: 2, borderRadius: Radius.xl }} />
                  </View>
                )}
              </View>

              {/* Register Customer inline modal nested to prevent display blocking */}
              <RegisterCustomerModal isOpen={isRegisteringCustomer} onClose={() => setIsRegisteringCustomer(false)} onSubmit={async (name, phone) => {
                setIsSavingCustomer(true);
                try {
                  const tempCustomerId = `offline_cust_${Date.now()}`;
                  const payload = { organisationId: activeOrgId as any, name, phone, tempCustomerId };
                  if (!isOnline) {
                    await createCustomer(payload);
                    setOrderCustomerId(tempCustomerId);
                    setOrderGuestName(name);
                    setIsRegisteringCustomer(false);
                    showToast(`Customer ${name} registered locally 👥`, "success");
                  } else {
                    const res = await createCustomer(payload);
                    if (res) {
                      setOrderCustomerId(res);
                      setOrderGuestName(name);
                      setIsRegisteringCustomer(false);
                      showToast(`Customer ${name} registered successfully`, "success");
                    }
                  }
                } catch (err: any) {
                  showToast(err.message || "Failed to register customer", "error");
                } finally {
                  setIsSavingCustomer(false);
                }
              }} isSubmitting={isSavingCustomer} />
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Order Detail Sheet */}
      <BottomSheet isOpen={isOrderDetailModalOpen} onClose={() => { setIsOrderDetailModalOpen(false); setSelectedOrder(null); }} snapPoints={["65%", "90%"]}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}>
          {selectedOrder && (
            <>
              <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
                <View><View row align="center" gap="xs"><Text variant="body" weight="bold">Order #{selectedOrder._id.substring(0, 6)}</Text>{(() => { const ch = getChannelConfig(selectedOrder.orderSource, isDark, (activeOrg as any)?.orderChannels); return <View row align="center" gap="xs" rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: ch.bgColor }}>{ch.icon}<Text variant="caption" weight="bold" style={{ fontSize: 9, color: ch.textColor }}>{ch.label}</Text></View>; })()}</View></View>
                <TouchableOpacity activeOpacity={0.7} onPress={() => setIsOrderDetailModalOpen(false)} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                  <X size={16} color={theme.text} />
                </TouchableOpacity>
              </View>
              <View style={{ paddingVertical: Spacing.sm }}>
                <Text variant="caption" weight="bold" color="textMuted" style={{ marginBottom: Spacing.sm }}>FULFILLMENT STATUS</Text>
                <View row align="center" justify="space-between" style={{ paddingHorizontal: Spacing.lg, position: "relative" }}>
                  <View style={{ position: "absolute", left: "10%", right: "10%", top: 10, height: 3, backgroundColor: theme.border, zIndex: 1 }} />
                  <View style={{ position: "absolute", left: "10%", width: selectedOrder.fulfillmentStatus === "pending" ? "0%" : selectedOrder.fulfillmentStatus === "preparing" ? "33%" : selectedOrder.fulfillmentStatus === "ready" || selectedOrder.fulfillmentStatus === "shipped" ? "66%" : "80%", top: 10, height: 3, backgroundColor: theme.primary, zIndex: 2 }} />
                  {([{ key: "pending", label: "Pending" }, { key: "preparing", label: "Packing" }, { key: "ready", label: "Ready" }, { key: "completed", label: "Delivered" }] as const).map((step, idx) => {
                    const states = ["pending", "preparing", "ready", "completed"];
                    const currentIdx = states.indexOf(selectedOrder.fulfillmentStatus || "pending");
                    const stepIdx = states.indexOf(step.key);
                    const isPassed = stepIdx <= currentIdx;
                    const isCurrent = selectedOrder.fulfillmentStatus === step.key || (step.key === "ready" && selectedOrder.fulfillmentStatus === "shipped");
                    return (<View key={step.key} align="center" style={{ zIndex: 3, width: 60 }}><View centered style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: isPassed ? theme.primary : theme.panel, borderWidth: 2, borderColor: isCurrent ? theme.primary : (isPassed ? theme.primary : theme.border) }}>{isPassed && !isCurrent ? <CheckCircle2 size={12} color="white" /> : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: isCurrent ? "white" : theme.textMuted }} />}</View><Text variant="caption" weight="bold" style={{ fontSize: 9, marginTop: 4, color: isCurrent ? theme.primary : (isPassed ? theme.text : theme.textMuted) }}>{step.label}</Text></View>);
                  })}
                </View>
              </View>
              <Card border bg="panel" style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.xs }}>
                <View row justify="space-between" align="center">
                  <Text variant="caption" weight="bold" color="textSecondary">CUSTOMER DETAILS</Text>
                  <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: selectedOrder.status === "paid" ? theme.successLight : theme.warningLight }}>
                    <Text variant="caption" weight="bold" style={{ fontSize: 8, color: selectedOrder.status === "paid" ? theme.successText : theme.warningText }}>{selectedOrder.status === "paid" ? "PAID" : "UNPAID (COD)"}</Text>
                  </View>
                </View>
                <View row align="center" gap="xs"><User size={14} color={theme.text} /><Text variant="bodySm" weight="bold">{selectedOrder.customerName || selectedOrder.guestName || "Anonymous Customer"}</Text></View>
                {selectedOrder.customerPhone && <View row align="center" gap="xs"><Phone size={10} color={theme.textSecondary} /><Text variant="caption" color="textSecondary">{formatPhoneNumber(selectedOrder.customerPhone)}</Text></View>}
                {selectedOrder.deliveryAddress && <View row align="center" gap="xs"><MapPin size={10} color={theme.textSecondary} /><Text variant="caption" color="textSecondary">Address: {selectedOrder.deliveryAddress}</Text></View>}
                {selectedOrder.notes && <View row align="center" gap="xs"><FileText size={10} color={theme.warning} /><Text variant="caption" color="warningText" weight="medium">Note: {selectedOrder.notes}</Text></View>}
              </Card>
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
              <View gap="sm" style={{ marginTop: Spacing.md }}>
                {selectedOrder.fulfillmentStatus === "pending" && <Button variant="solid" color="primary" size="lg" iconLeft={<Play size={18} color="white" />} label="Accept & Start Packing" loading={isSubmitting} onPress={() => handleFulfillmentTransition("preparing")} style={{ borderRadius: Radius.xl }} />}
                {selectedOrder.fulfillmentStatus === "preparing" && <Button variant="solid" color="primary" size="lg" iconLeft={<CheckCircle2 size={18} color="white" />} label="Mark as Ready for Pickup / Courier" loading={isSubmitting} onPress={() => handleFulfillmentTransition("ready")} style={{ borderRadius: Radius.xl }} />}
                {(selectedOrder.fulfillmentStatus === "ready" || selectedOrder.fulfillmentStatus === "shipped") && (
                  <>
                    {selectedOrder.status !== "paid" ? (
                      <>
                        <Button variant="solid" color="success" size="lg" iconLeft={<ShoppingCart size={18} color="white" />} label="Mark as Paid & Complete" loading={isSubmitting} onPress={async () => {
                          setIsSubmitting(true);
                          try {
                            if (!isOnline) { showToast("Cannot check out retail orders offline yet", "error"); return; }
                            await updateFulfillmentStatus({ organisationId: activeOrgId as any, orderId: selectedOrder._id, fulfillmentStatus: "completed" });
                            setGenericCheckoutCart(selectedOrder.items.map((item: any) => ({ product: { _id: item.productId || "", name: item.name, price: item.price }, qty: item.qty, selectedAddons: item.selectedAddons || [], pricePaid: item.price })));
                            setGenericCheckoutTotal(selectedOrder.total);
                            setGenericCheckoutCustomerId(selectedOrder.customerId || undefined);
                            setGenericCheckoutOrderId(selectedOrder._id); setGenericCheckoutStep(3);
                            setGenericOnCompleteCallback(() => { showToast("Order paid & completed successfully! 📦", "success"); });
                            setIsOrderDetailModalOpen(false); setSelectedOrder(null); setGenericCheckoutOpen(true);
                          } catch (e: any) { showToast(e.message || "Failed to update order", "error"); }
                          finally { setIsSubmitting(false); }
                        }} style={{ borderRadius: Radius.xl }} />
                        <Button variant="soft" color="success" size="lg" iconLeft={<PackageCheck size={18} color={theme.successText} />} label="Complete without Payment" loading={isSubmitting} onPress={() => handleFulfillmentTransition("completed")} style={{ borderRadius: Radius.xl }} />
                      </>
                    ) : <Button variant="solid" color="success" size="lg" iconLeft={<PackageCheck size={18} color="white" />} label="Mark Delivered & Complete Order" loading={isSubmitting} onPress={() => handleFulfillmentTransition("completed")} style={{ borderRadius: Radius.xl }} />}
                  </>
                )}
                {selectedOrder.customerPhone && <Button variant="soft" color="success" size="lg" iconLeft={<MessageSquare size={18} color={theme.successText} />} label="Send WhatsApp Status Alert" onPress={handleSendWhatsAppAlert} style={{ borderRadius: Radius.xl }} />}
                {selectedOrder.fulfillmentStatus !== "completed" && selectedOrder.fulfillmentStatus !== "cancelled" && <Button variant="soft" color="error" size="lg" label="Cancel Order" loading={isSubmitting} onPress={() => handleFulfillmentTransition("cancelled")} style={{ borderRadius: Radius.xl }} />}
              </View>
            </>
          )}
        </ScrollView>
      </BottomSheet>

      {/* Generic Checkout for retail */}
      {genericCheckoutOpen && (
        <CheckoutWizard isOpen={genericCheckoutOpen} onClose={() => setGenericCheckoutOpen(false)}
          cart={genericCheckoutCart} total={genericCheckoutTotal}
          initialCustomerId={genericCheckoutCustomerId} initialStep={genericCheckoutStep} initialOrderId={genericCheckoutOrderId}
          onComplete={() => { setGenericCheckoutOpen(false); if (genericOnCompleteCallback) genericOnCompleteCallback(); }} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  kanbanColumn: { width: 290 },

});

export { RetailOps };
