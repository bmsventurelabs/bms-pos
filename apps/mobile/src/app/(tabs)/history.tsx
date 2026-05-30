import React, { useState, useMemo } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Share, Linking, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation } from "convex/react";
import { 
  Receipt as ReceiptIcon, Calendar, UserCheck, ChevronDown, ChevronUp, 
  Share2, Mail, Send, Check, Users, RefreshCw, MessageSquare, ShoppingCart, Package, Store, Clock
} from "lucide-react-native";

// UI System Components & Theme
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../../convex/_generated/api";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { activeOrgId, activeOrg } = useOrganization();
  const { isOnline } = useConnection();
  const { offlineQueue, triggerManualSync } = useSync();

  // Tab State
  const [activeSubTab, setActiveSubTab] = useState<"sales" | "earnings">("sales");
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Date Filter State
  const [dateFilter, setDateFilter] = useState<"today" | "week" | "month">("today");

  // Email receipt input state
  const [emailInputOrderId, setEmailInputOrderId] = useState<string | null>(null);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailSentOrderId, setEmailSentOrderId] = useState<string | null>(null);

  // --- Convex Hooks ---
  const ordersList = useQuery(
    api.orders.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );

  const members = useQuery(
    api.organisations.listMembers,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );

  const orgDetails = useQuery(
    api.organisations.get,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );

  const customers = useQuery(
    api.customers.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );

  // Memoized offline orders with client-resolved customer names
  const resolvedOfflineOrders = useMemo(() => {
    return offlineQueue.map((item: any) => {
      const order = item.payload;
      const cust = customers?.find(c => c._id === order.customerId);
      return {
        ...order,
        _id: item.id, // Set local offline order ID
        status: item.status, // "pending_sync"
        customerName: cust?.name || order.guestName || "Anonymous Customer",
        customerPhone: cust?.phone,
      };
    });
  }, [offlineQueue, customers]);

  // Memoized orders with client-resolved customer names merged with local offline orders
  const resolvedOrders = useMemo(() => {
    const onlineOrders = (ordersList || []).map((order: any) => {
      const cust = customers?.find(c => c._id === order.customerId);
      return {
        ...order,
        customerName: cust?.name || order.guestName || "Anonymous Customer",
        customerPhone: cust?.phone,
      };
    });

    const merged = [...resolvedOfflineOrders, ...onlineOrders];
    return merged.sort((a, b) => b.localCreatedAt - a.localCreatedAt);
  }, [ordersList, resolvedOfflineOrders, customers]);

  // Mutations
  const { mutate: sendEmailReceipt } = useOfflineMutation(api.orders.sendEmailReceipt);

  const handleRefresh = async () => {
    if (offlineQueue.length > 0) {
      if (!isOnline) {
        showToast("Device is offline. Cannot sync ledger right now.", "error");
      } else {
        showToast("Syncing offline ledger with server...", "info");
        await triggerManualSync();
      }
    } else {
      showToast("Sales history is live & synchronized in real-time!", "success");
    }
  };

  const toggleExpandOrder = (id: string) => {
    setExpandedOrderId(expandedOrderId === id ? null : id);
    setEmailInputOrderId(null);
    setRecipientEmail("");
    setEmailSentOrderId(null);
  };

  // --- Sharing Receipt Formatter ---
  const formatReceiptText = (order: any): string => {
    const divider = "-----------------------------";
    const shopName = activeOrg?.name || "BMS POS Terminal";
    const itemsSection = order.items
      .map((item: any) => {
        let addonStr = "";
        if (item.selectedAddons && item.selectedAddons.length > 0) {
          addonStr = "\n  * Extras: " + item.selectedAddons.join(", ");
        }
        return `• ${item.name} x${item.qty}: R ${(item.price * item.qty).toFixed(2)}${addonStr}`;
      })
      .join("\n");

    const changeDetails = order.paymentMethod === "cash" 
      ? `\nCash Paid: R ${order.amountPaid.toFixed(2)}\nChange Given: R ${order.changeGiven.toFixed(2)}`
      : "";

    const customerDetails = order.customerName 
      ? `\nCustomer: ${order.customerName}` 
      : "\nCustomer: Anonymous Cash Customer";

    return `=== ${shopName.toUpperCase()} ===\nSALES RECEIPT\nDate: ${new Date(order.localCreatedAt).toLocaleString()}\n${divider}${customerDetails}\n${divider}\nITEMS:\n${itemsSection}\n${divider}\nTOTAL DUE: R ${order.total.toFixed(2)}\nPayment: ${order.paymentMethod.toUpperCase()}${changeDetails}\n${divider}\nThank you for shopping with us!\n=============================`;
  };

  // Share receipt via WhatsApp
  const handleShareWhatsApp = async (order: any) => {
    const text = formatReceiptText(order);
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        await Share.share({ message: text });
      }
    } catch (e) {
      await Share.share({ message: text });
    }
  };

  // Share receipt native PDF mockup
  const handleSharePDF = async (order: any) => {
    const text = formatReceiptText(order);
    try {
      await Share.share({
        title: `Sales Receipt ${order._id.substring(0, 8)}`,
        message: text,
      });
    } catch (e) {
      showToast("Failed to compile receipt PDF share", "error");
    }
  };

  // Dispatch Email receipt
  const handleSendEmail = async (orderId: string) => {
    if (!activeOrgId) return;
    if (!recipientEmail.trim()) {
      showToast("Please enter a valid email", "error");
      return;
    }

    setSendingEmail(true);
    try {
      await sendEmailReceipt({
        organisationId: activeOrgId as any,
        orderId: orderId as any,
        recipientEmail: recipientEmail.trim(),
      });
      setEmailSentOrderId(orderId);
      showToast("Receipt dispatched successfully", "success");
      setRecipientEmail("");
    } catch (e: any) {
      showToast(e.message || "Failed to dispatch receipt email", "error");
    } finally {
      setSendingEmail(false);
    }
  };

  // --- Date filtering calculations ---
  const startOfDay = (date: Date) => {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };

  const startOfWeek = (date: Date) => {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const nd = new Date(d.setDate(diff));
    nd.setHours(0, 0, 0, 0);
    return nd.getTime();
  };

  const startOfMonth = (date: Date) => {
    const d = new Date(date);
    const nd = new Date(d.getFullYear(), d.getMonth(), 1);
    nd.setHours(0, 0, 0, 0);
    return nd.getTime();
  };

  const filterTimeLimit = useMemo(() => {
    const d = new Date();
    if (dateFilter === "today") {
      return startOfDay(d);
    } else if (dateFilter === "week") {
      return startOfWeek(d);
    } else {
      return startOfMonth(d);
    }
  }, [dateFilter]);

  // Dynamic filter for paid logs
  const filteredOrders = useMemo(() => {
    return resolvedOrders.filter(order => 
      order.status === "paid" && 
      order.localCreatedAt >= filterTimeLimit
    );
  }, [resolvedOrders, filterTimeLimit]);

  // Aggregate commissions split groupings
  const calculations = useMemo(() => {
    let totalStaffPayouts = 0;
    const staffStats: Record<string, { name: string; role?: string; commission: number; jobs: number; rate: number; commissionEnabled: boolean }> = {};
    let globalDefaultCommission = 0;
    let globalDefaultJobs = 0;

    // Initialize roster
    if (members) {
      for (const m of members) {
        staffStats[m.userId] = {
          name: m.name || `${m.firstName || "Team"} ${m.lastName || "Member"}`.trim(),
          role: m.role,
          commission: 0,
          jobs: 0,
          rate: m.commissionRate !== undefined ? m.commissionRate : (orgDetails?.globalCommissionRate || 0),
          commissionEnabled: m.commissionEnabled !== undefined ? m.commissionEnabled : true,
        };
      }
    }

    for (const order of filteredOrders) {
      for (const item of order.items) {
        if (item.commissionEarned) {
          totalStaffPayouts += item.commissionEarned;
          
          if (item.staffId && staffStats[item.staffId]) {
            staffStats[item.staffId].commission += item.commissionEarned;
            staffStats[item.staffId].jobs += 1;
          } else {
            // Unassigned or stylist not matched -> default global commission bucket
            globalDefaultCommission += item.commissionEarned;
            globalDefaultJobs += 1;
          }
        }
      }
    }

    const staffRoster = Object.keys(staffStats).map(id => ({
      userId: id,
      ...staffStats[id],
    })).filter(s => s.commission > 0 || s.jobs > 0);

    return {
      totalStaffPayouts: parseFloat(totalStaffPayouts.toFixed(2)),
      staffRoster,
      globalDefaultCommission: parseFloat(globalDefaultCommission.toFixed(2)),
      globalDefaultJobs,
    };
  }, [filteredOrders, members, activeOrg]);

  // --- Rendering dynamic subtabs ---

  // A. RETAIL/POS ORDERS HISTORY LEDGER RENDERER
  const renderSalesHistory = () => {
    if (ordersList === undefined || customers === undefined) {
      return (
        <View centered flex style={{ padding: Spacing.xl }}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>
            Loading orders history...
          </Text>
        </View>
      );
    }

    const displayOrders = resolvedOrders || [];

    const getOrderSourceIcon = (source?: string, method?: string) => {
      switch (source) {
        case "whatsapp":
          return <MessageSquare size={16} color="#10B981" />;
        case "ecommerce":
          return <ShoppingCart size={16} color="#6366F1" />;
        case "marketplace":
          return <Package size={16} color="#F59E0B" />;
        default:
          return <Store size={16} color={method === "cash" ? theme.success : theme.primary} />;
      }
    };

    const getOrderSourceBg = (source?: string, method?: string) => {
      switch (source) {
        case "whatsapp":
          return isDark ? "#064E3B" : "#D1FAE5";
        case "ecommerce":
          return isDark ? "#312E81" : "#E0E7FF";
        case "marketplace":
          return isDark ? "#78350F" : "#FEF3C7";
        default:
          return method === "cash" ? "successLight" : "primaryLight";
      }
    };

    return (
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xl }}
        style={{ flex: 1 }}
      >
        <View row align="center" justify="space-between" style={{ marginBottom: Spacing.xs }}>
          <View>
            <Text variant="h3" weight="bold">Orders Ledger</Text>
            <Text variant="caption" color="textSecondary">Chronological record of recent checkout and channel transactions</Text>
          </View>
          <Button 
            variant="soft" 
            size="sm" 
            iconLeft={<RefreshCw size={14} color={theme.primary} />}
            label="Sync Ledger" 
            onPress={handleRefresh}
            style={{ borderRadius: Radius.xl }}
          />
        </View>

        <View gap="md">
          {displayOrders.length === 0 ? (
            <Card border style={{ padding: Spacing.xl, alignItems: "center", justifyContent: "center", borderColor: theme.border, gap: Spacing.xs }}>
              <ReceiptIcon size={32} color={theme.textMuted} />
              <Text variant="body" weight="bold" color="textSecondary">No Orders Logged Yet</Text>
              <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                Complete checkouts in the POS screen or simulate online orders to record transactions.
              </Text>
            </Card>
          ) : (
            displayOrders.map((order) => {
              const isExpanded = expandedOrderId === order._id;
              const dateStr = new Date(order.localCreatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
              const dateDay = new Date(order.localCreatedAt).toLocaleDateString([], { month: 'short', day: 'numeric' });
              const itemsCount = order.items.reduce((sum: number, item: any) => sum + item.qty, 0);
              const isPaid = order.status === "paid";
              const isRefunded = order.status === "refunded";

              return (
                <Card key={order._id} shadow="sm" border style={{ padding: Spacing.md, borderColor: isExpanded ? theme.primary : theme.border }}>
                  <TouchableOpacity 
                    activeOpacity={0.7} 
                    onPress={() => toggleExpandOrder(order._id)}
                  >
                    <View row justify="space-between" align="center">
                      <View row align="center" gap="sm">
                        <View centered rounded="lg" style={{ width: 36, height: 36, backgroundColor: getOrderSourceBg(order.orderSource, order.paymentMethod) }}>
                          {getOrderSourceIcon(order.orderSource, order.paymentMethod)}
                        </View>
                        <View>
                          <View row align="center" gap="xs">
                            <Text variant="bodySm" weight="bold">Order #{order._id.substring(order._id.length - 4).toUpperCase()}</Text>
                            {order.orderSource && order.orderSource !== "pos" && (
                              <Text variant="caption" weight="bold" color="textSecondary" style={{ fontSize: 9 }}>
                                ({order.orderSource === "whatsapp" ? "WhatsApp" : order.orderSource === "ecommerce" ? "WooCommerce" : "Takealot"})
                              </Text>
                            )}
                          </View>
                          <Text variant="caption" color="textSecondary">
                            {dateDay}, {dateStr} • {order.paymentMethod.toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <View row align="center" gap="xs">
                        <View style={{ alignItems: "flex-end", marginRight: Spacing.xs }}>
                          <Text variant="body" weight="bold" color={isPaid ? "successText" : isRefunded ? "error" : "warningText"}>
                            R {order.total.toFixed(2)}
                          </Text>
                          {order.status === "pending_sync" ? (
                            <View 
                              rounded="full" 
                              paddingX="sm" 
                              paddingY="xs" 
                              style={{ 
                                backgroundColor: theme.warningLight,
                                borderWidth: 1,
                                borderColor: theme.warning,
                                marginTop: 2
                              }}
                            >
                              <Text 
                                variant="caption" 
                                weight="bold" 
                                style={{ 
                                  fontSize: 8, 
                                  color: theme.warningText
                                }}
                              >
                                Sync Pending ⏳
                              </Text>
                            </View>
                          ) : (
                            order.fulfillmentStatus && (
                              <View 
                                rounded="full" 
                                paddingX="xs" 
                                style={{ 
                                  backgroundColor: order.fulfillmentStatus === "completed" ? theme.successLight 
                                    : order.fulfillmentStatus === "pending" ? (isDark ? "#384252" : "#E2E8F0")
                                    : order.fulfillmentStatus === "preparing" ? (isDark ? "#312E81" : "#EEF2FF")
                                    : (isDark ? "#78350F" : "#FEF3C7"),
                                  marginTop: 2
                                }}
                              >
                                <Text 
                                  variant="caption" 
                                  weight="bold" 
                                  style={{ 
                                    fontSize: 7, 
                                    color: order.fulfillmentStatus === "completed" ? theme.successText
                                      : order.fulfillmentStatus === "pending" ? theme.textSecondary
                                      : order.fulfillmentStatus === "preparing" ? "#6366F1"
                                      : "#F59E0B"
                                  }}
                                >
                                  {order.fulfillmentStatus.toUpperCase()}
                                </Text>
                              </View>
                            )
                          )}
                        </View>
                        {isExpanded ? <ChevronUp size={16} color={theme.textMuted} /> : <ChevronDown size={16} color={theme.textMuted} />}
                      </View>
                    </View>
                  </TouchableOpacity>

                  {isExpanded && (
                    <View style={{ marginTop: Spacing.md, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: Spacing.md }} gap="sm">
                      {/* Customer CRM info card */}
                      <View row align="center" gap="xs" style={{ marginBottom: 2 }}>
                        <Text variant="caption" color="textSecondary" weight="bold">CUSTOMER:</Text>
                        <Text variant="bodySm" weight="bold">{order.customerName || "Anonymous Customer"}</Text>
                      </View>

                      <Text variant="caption" color="textSecondary" weight="bold">ORDER BREAKDOWN ({itemsCount} {itemsCount === 1 ? 'item' : 'items'})</Text>
                      
                      <View gap="xs">
                        {order.items.map((item: any, index: number) => (
                          <View key={index} row justify="space-between" align="center" paddingY="xs" style={{ borderBottomWidth: 1, borderBottomColor: theme.border }}>
                            <View flex style={{ marginRight: Spacing.md }}>
                              <Text variant="bodySm" weight="semibold">{item.name}</Text>
                              {item.selectedAddons && item.selectedAddons.length > 0 && (
                                <Text variant="caption" color="textMuted">+ {item.selectedAddons.join(", ")}</Text>
                              )}
                              {item.commissionEarned && (
                                <Text variant="caption" color="successText">
                                  ✂️ Commission: R {item.commissionEarned.toFixed(2)}
                                </Text>
                              )}
                            </View>
                            <Text variant="bodySm" weight="semibold">
                              {item.qty}x R {item.price.toFixed(2)}
                            </Text>
                          </View>
                        ))}
                      </View>
                      
                      <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />
                      
                      <View row justify="space-between" align="center">
                        <Text variant="bodySm">Subtotal</Text>
                        <Text variant="bodySm" weight="semibold">R {order.subtotal.toFixed(2)}</Text>
                      </View>
                      <View row justify="space-between" align="center">
                        <Text variant="bodySm">Discount</Text>
                        <Text variant="bodySm" weight="semibold">R {order.discount.toFixed(2)}</Text>
                      </View>
                      <View row justify="space-between" align="center">
                        <Text variant="bodySm" weight="bold">Total Paid</Text>
                        <Text variant="body" weight="bold" color="primaryText">R {order.total.toFixed(2)}</Text>
                      </View>

                      {order.paymentMethod === "cash" && (
                        <View row justify="space-between" align="center">
                          <Text variant="caption" color="textMuted">Cash change given</Text>
                          <Text variant="caption" color="successText" weight="bold">R {order.changeGiven.toFixed(2)}</Text>
                        </View>
                      )}

                      {/* Expand Sharing drawer */}
                      <Text variant="caption" color="textSecondary" weight="bold" style={{ marginTop: Spacing.xs }}>Send receipt to customer</Text>

                      <View row gap="sm" style={{ flexWrap: "wrap", marginTop: Spacing.xs }}>
                        <Button 
                          style={{ flex: 1, minWidth: 120, borderRadius: Radius.full }}
                          variant="solid" 
                          color="success" 
                          size="sm" 
                          iconLeft={<Send size={14} color="white" />}
                          label="WhatsApp Receipt" 
                          onPress={() => handleShareWhatsApp(order)}
                        />
                        
                        <Button 
                          style={{ flex: 1, minWidth: 120, borderRadius: Radius.full }}
                          variant="soft" 
                          color="primary"
                          size="sm" 
                          iconLeft={<Share2 size={14} color={theme.primary} />}
                          label="Share PDF" 
                          onPress={() => handleSharePDF(order)}
                        />
                      </View>

                      {/* Email Receipt Row */}
                      <View row gap="xs" align="center" style={{ marginTop: Spacing.xs }}>
                        <Input
                          placeholder="customer@domain.co.za"
                          value={emailInputOrderId === order._id ? recipientEmail : ""}
                          onChangeText={(val) => {
                            setEmailInputOrderId(order._id);
                            setRecipientEmail(val);
                          }}
                          editable={order.status !== "pending_sync" && emailSentOrderId !== order._id && !(sendingEmail && emailInputOrderId === order._id)}
                          containerStyle={{ flex: 1 }}
                        />
                        <Button
                          variant="soft"
                          color={emailSentOrderId === order._id ? "success" : "primary"}
                          size="md"
                          loading={sendingEmail && emailInputOrderId === order._id}
                          disabled={order.status === "pending_sync" || (emailSentOrderId === order._id) || (emailInputOrderId === order._id && !recipientEmail.trim())}
                          iconLeft={emailSentOrderId === order._id ? <Check size={14} color={theme.success} /> : <Mail size={14} color={theme.primary} />}
                          label={order.status === "pending_sync" ? "Offline" : emailSentOrderId === order._id ? "Sent" : "Email"}
                          onPress={() => handleSendEmail(order._id)}
                          style={{ borderRadius: Radius.full, height: 40 }}
                        />
                      </View>

                      {order.status === "pending_sync" && (
                        <Text variant="caption" color="warningText" style={{ marginTop: Spacing.xs, textAlign: "center" }}>
                          ⚠️ Email receipts are disabled for orders pending synchronization.
                        </Text>
                      )}
                    </View>
                  )}
                </Card>
              );
            })
          )}
        </View>
      </ScrollView>
    );
  };

  // B. STAFF COMMISSION PAYOUTS LEDGER RENDERER
  const renderStaffEarnings = () => {
    if (ordersList === undefined || members === undefined) {
      return (
        <View centered flex style={{ padding: Spacing.xl }}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>
            Loading payouts ledger analytics...
          </Text>
        </View>
      );
    }

    return (
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xl }}
        style={{ flex: 1 }}
      >
        <View>
          <Text variant="h3" weight="bold">Payouts Ledger</Text>
          <Text variant="caption" color="textSecondary">Active performance-based staff commission splits</Text>
        </View>

        {/* Date Filter Chips */}
        <View row gap="sm" style={{ width: "100%", marginVertical: Spacing.xs }}>
          <TouchableOpacity 
            activeOpacity={0.8}
            onPress={() => setDateFilter("today")}
            style={{
              paddingHorizontal: Spacing.md,
              paddingVertical: Spacing.xs,
              borderRadius: Radius.full,
              borderWidth: 1.5,
              borderColor: dateFilter === "today" ? theme.primary : theme.border,
              backgroundColor: dateFilter === "today" ? theme.primaryLight : theme.panel,
            }}
          >
            <Text variant="caption" weight="bold" color={dateFilter === "today" ? "primaryText" : "textSecondary"}>TODAY</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            activeOpacity={0.8}
            onPress={() => setDateFilter("week")}
            style={{
              paddingHorizontal: Spacing.md,
              paddingVertical: Spacing.xs,
              borderRadius: Radius.full,
              borderWidth: 1.5,
              borderColor: dateFilter === "week" ? theme.primary : theme.border,
              backgroundColor: dateFilter === "week" ? theme.primaryLight : theme.panel,
            }}
          >
            <Text variant="caption" weight="bold" color={dateFilter === "week" ? "primaryText" : "textSecondary"}>THIS WEEK</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            activeOpacity={0.8}
            onPress={() => setDateFilter("month")}
            style={{
              paddingHorizontal: Spacing.md,
              paddingVertical: Spacing.xs,
              borderRadius: Radius.full,
              borderWidth: 1.5,
              borderColor: dateFilter === "month" ? theme.primary : theme.border,
              backgroundColor: dateFilter === "month" ? theme.primaryLight : theme.panel,
            }}
          >
            <Text variant="caption" weight="bold" color={dateFilter === "month" ? "primaryText" : "textSecondary"}>THIS MONTH</Text>
          </TouchableOpacity>
        </View>

        {/* Gold High-Tier Total Payouts Card */}
        <Card 
          glow 
          rounded="2xl" 
          style={{ 
            padding: Spacing.lg, 
            borderColor: "#F59E0B", 
            borderWidth: 1.5,
            backgroundColor: theme.surface,
          }}
        >
          <View gap="xs">
            <Text variant="caption" color="textSecondary" weight="bold" style={{ letterSpacing: 0.5 }}>
              TOTAL STAFF PAYOUTS ({dateFilter.toUpperCase()})
            </Text>
            <Text variant="h1" weight="bold" style={{ color: "#F59E0B", marginTop: 4, fontSize: 32 }}>
              R {(calculations.totalStaffPayouts).toFixed(2)}
            </Text>
            <Text variant="caption" color="textSecondary" style={{ marginTop: 2 }}>
              Aggregate of default {orgDetails?.globalCommissionRate || 15}% default and employee override rates
            </Text>
          </View>
        </Card>

        {/* Commission Roster listing */}
        <View gap="md" style={{ paddingBottom: Spacing.xl }}>
          <Text variant="body" weight="bold">Commission Roster</Text>
          
          {calculations.staffRoster.length === 0 && calculations.globalDefaultCommission === 0 ? (
            <Card border style={{ padding: Spacing.xl, alignItems: "center", justifyContent: "center", borderColor: theme.border }}>
              <UserCheck size={32} color={theme.textMuted} />
              <Text variant="caption" color="textMuted" style={{ textAlign: "center", marginTop: Spacing.xs }}>
                No performance payouts recorded inside the selected date range.
              </Text>
            </Card>
          ) : (
            <View gap="sm">
              {/* Individual staff splits */}
              {calculations.staffRoster.map((staff) => (
                <Card key={staff.userId} shadow="sm" border style={{ padding: Spacing.md, borderColor: theme.border }}>
                  <View row justify="space-between" align="center">
                    <View row align="center" gap="sm">
                      <View bg="panel" centered rounded="lg" style={{ width: 36, height: 36 }}>
                        <UserCheck size={16} color={theme.primary} />
                      </View>
                      <View>
                        <Text variant="bodySm" weight="bold">{staff.name}</Text>
                        <Text variant="caption" color="textSecondary">
                          {staff.rate}% {staff.rate !== orgDetails?.globalCommissionRate ? 'Staff Override' : 'Global Default'} Rate
                        </Text>
                      </View>
                    </View>
                    <View>
                      <Text variant="bodySm" weight="bold" color="successText">+ R {staff.commission.toFixed(2)}</Text>
                      <Text variant="caption" color="textMuted" align="right">
                        {staff.jobs} {staff.jobs === 1 ? 'Job' : 'Jobs'}
                      </Text>
                    </View>
                  </View>
                </Card>
              ))}

              {/* Global Default Bucket for unassigned items */}
              {(calculations.globalDefaultCommission > 0 || calculations.globalDefaultJobs > 0) && (
                <Card 
                  shadow="sm" 
                  border 
                  style={{ 
                    padding: Spacing.md, 
                    borderColor: theme.border,
                    backgroundColor: theme.panel,
                  }}
                >
                  <View row justify="space-between" align="center">
                    <View row align="center" gap="sm">
                      <View bg="surface" centered rounded="lg" style={{ width: 36, height: 36, borderWidth: 1, borderColor: theme.border }}>
                        <Users size={16} color={theme.textSecondary} />
                      </View>
                      <View>
                        <Text variant="bodySm" weight="bold">Global Default Bucket</Text>
                        <Text variant="caption" color="textSecondary">
                          {orgDetails?.globalCommissionRate || 15}% Default Unassigned Rate
                        </Text>
                      </View>
                    </View>
                    <View>
                      <Text variant="bodySm" weight="bold" color="successText">+ R {calculations.globalDefaultCommission.toFixed(2)}</Text>
                      <Text variant="caption" color="textMuted" align="right">
                        {calculations.globalDefaultJobs} {calculations.globalDefaultJobs === 1 ? 'Job' : 'Jobs'}
                      </Text>
                    </View>
                  </View>
                </Card>
              )}
            </View>
          )}
        </View>
      </ScrollView>
    );
  };

  return (
    <View flex bg="background" style={{ paddingTop: insets.top }}>
      {/* Sub-tab Select Header */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        border="bottom"
        style={{ height: 60, borderBottomColor: theme.border, backgroundColor: theme.surface }}
      >
        <View row gap="lg" style={{ height: "100%" }}>
          <TouchableOpacity 
            activeOpacity={0.8}
            style={{ 
              justifyContent: "center", 
              height: "100%",
              borderBottomWidth: activeSubTab === "sales" ? 2.5 : 0,
              borderBottomColor: theme.primary
            }}
            onPress={() => setActiveSubTab("sales")}
          >
            <Text variant="body" weight="bold" color={activeSubTab === "sales" ? "primaryText" : "textSecondary"}>
              Orders
            </Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            activeOpacity={0.8}
            style={{ 
              justifyContent: "center", 
              height: "100%",
              borderBottomWidth: activeSubTab === "earnings" ? 2.5 : 0,
              borderBottomColor: theme.primary
            }}
            onPress={() => setActiveSubTab("earnings")}
          >
            <Text variant="body" weight="bold" color={activeSubTab === "earnings" ? "primaryText" : "textSecondary"}>
              Staff Earnings
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {activeSubTab === "sales" ? renderSalesHistory() : renderStaffEarnings()}
    </View>
  );
}
