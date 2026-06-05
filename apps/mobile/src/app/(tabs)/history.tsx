import React, { useState, useMemo } from "react";
import { formatCurrency } from "@/lib/formatters";
import { StyleSheet, ScrollView, TouchableOpacity, Share, Linking, ActivityIndicator, Modal, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
// No longer importing useQuery/useMutation from convex/react as they are not used.
import { useRouter } from "expo-router";
import { 
  Receipt as ReceiptIcon, Calendar, UserCheck, ChevronDown, ChevronUp, ChevronRight, 
  Share2, Mail, Send, Check, Users, RefreshCw, MessageSquare, ShoppingCart, Package, Store, Clock, X, Settings
} from "lucide-react-native";
import { getChannelConfig } from "../../components/ops/opsHelpers";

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
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { CheckoutWizard } from "@/components/CheckoutWizard";
import { useIsTablet } from "@/hooks/useIsTablet";




export default function HistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { activeOrgId, activeOrg } = useOrganization();
  const { isOnline } = useConnection();
  const { offlineQueue } = useSync();


  // Tab State
  const [activeSubTab, setActiveSubTab] = useState<"sales" | "earnings">("sales");
  const [selectedOrderForSheet, setSelectedOrderForSheet] = useState<any | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);

  // Date Filter State
  const [dateFilter, setDateFilter] = useState<"today" | "week" | "month">("today");

  // Email receipt state
  const [emailInput, setEmailInput] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const isTablet = useIsTablet();

  // --- Convex Hooks ---
  const { data: ordersList } = useOfflineQuery<any[]>(
    api.orders.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:orders:${activeOrgId}`
  );

  const { data: members } = useOfflineQuery<any[]>(
    api.organisations.listMembers,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:members:${activeOrgId}`
  );

  const { data: orgDetails } = useOfflineQuery<any>(
    api.organisations.get,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:org_details:${activeOrgId}`
  );

  const { data: customers } = useOfflineQuery<any[]>(
    api.customers.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:customers:${activeOrgId}`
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
        customerEmail: cust?.email,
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
        customerEmail: cust?.email,
      };
    });

    const merged = [...resolvedOfflineOrders, ...onlineOrders];
    return merged.sort((a, b) => b.localCreatedAt - a.localCreatedAt);
  }, [ordersList, resolvedOfflineOrders, customers]);

  // Mutations
  const { mutate: sendEmailReceipt } = useOfflineMutation(api.orders.sendEmailReceipt);

  // Dispatch Email receipt
  const handleSendEmail = async () => {
    if (!activeOrgId || !selectedOrderForSheet) return;
    if (!emailInput.trim()) {
      showToast("Please enter a valid email", "error");
      return;
    }

    setSendingEmail(true);
    try {
      await sendEmailReceipt({
        organisationId: activeOrgId as any,
        orderId: selectedOrderForSheet._id as any,
        recipientEmail: emailInput.trim(),
      });
      setEmailSent(true);
      showToast("Receipt dispatched successfully", "success");
    } catch (e: any) {
      showToast(e.message || "Failed to dispatch receipt email", "error");
    } finally {
      setSendingEmail(false);
    }
  };

  // --- Sharing Receipt Formatter ---
  const formatReceiptText = (order: any): string => {
    const divider = "-----------------------------";
    const shopName = activeOrg?.name || "BMS POS Terminal";
    const orderNum = order._id.substring(order._id.length - 6).toUpperCase();
    
    const itemsSection = order.items
      .map((item: any) => {
        let addonStr = "";
        if (item.selectedAddons && item.selectedAddons.length > 0) {
          addonStr = "\n  * Extras: " + item.selectedAddons.join(", ");
        }
        return `• ${item.name} x${item.qty}: ${formatCurrency(item.price * item.qty)}${addonStr}`;
      })
      .join("\n");

    const changeDetails = order.paymentMethod === "cash" 
      ? `\nCash Paid: ${formatCurrency(order.amountPaid)}\nChange Given: ${formatCurrency(order.changeGiven)}`
      : "";

    const customerDetails = order.customerName 
      ? `\nCustomer: ${order.customerName}` 
      : "\nCustomer: Anonymous Cash Customer";

    return `=== ${shopName.toUpperCase()} ===\nSALES RECEIPT\nOrder #: ${orderNum}\nDate: ${new Date(order.localCreatedAt).toLocaleString()}\n${divider}${customerDetails}\n${divider}\nITEMS:\n${itemsSection}\n${divider}\nTOTAL DUE: ${formatCurrency(order.total)}\nPayment: ${order.paymentMethod.toUpperCase()}${changeDetails}\n${divider}\nThank you for shopping with us!\n=============================`;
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

  const getOrderSourceIcon = (source?: string, method?: string) => {
    if (!source || source === "pos") {
      return <Store size={16} color={method === "cash" ? theme.success : theme.primary} />;
    }
    const config = getChannelConfig(source, isDark, (activeOrg as any)?.orderChannels, 16);
    return config.icon;
  };

  const getOrderSourceBg = (source?: string, method?: string) => {
    if (!source || source === "pos") {
      return method === "cash" ? theme.successLight : theme.primaryLight;
    }
    const config = getChannelConfig(source, isDark, (activeOrg as any)?.orderChannels, 16);
    return config.bgColor;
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
      totalStaffPayouts,
      staffRoster,
      globalDefaultCommission,
      globalDefaultJobs,
    };
  }, [filteredOrders, members, orgDetails]);

  // Memoized staff jobs breakdown
  const staffJobs = useMemo(() => {
    if (!selectedStaffId) return [];
    const jobs: any[] = [];
    for (const order of filteredOrders) {
      for (const item of order.items) {
        if (item.staffId === selectedStaffId && item.commissionEarned) {
          jobs.push({
            orderId: order._id,
            localCreatedAt: order.localCreatedAt,
            itemName: item.name,
            total: item.price * item.qty,
            commission: item.commissionEarned,
          });
        }
      }
    }
    return jobs;
  }, [filteredOrders, selectedStaffId]);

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

    return (
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Spacing.xl }}
        style={{ flex: 1 }}
      >
        <View style={{ width: "100%", marginTop: Spacing.md }}>
          {displayOrders.length === 0 ? (
            <View style={{ paddingHorizontal: Spacing.lg }}>
              <Card border style={{ padding: Spacing.xl, alignItems: "center", justifyContent: "center", borderColor: theme.border, gap: Spacing.xs }}>
                <ReceiptIcon size={32} color={theme.textMuted} />
                <Text variant="body" weight="bold" color="textSecondary">No Orders Logged Yet</Text>
                <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                  Complete checkouts in the POS screen or log external orders to record transactions.
                </Text>
              </Card>
            </View>
          ) : (
            <View style={{ paddingHorizontal: Spacing.lg }}>
              <Card border style={{ padding: 0, overflow: "hidden", backgroundColor: theme.surface }}>
                {displayOrders.map((order, index) => {
                  const dateStr = new Date(order.localCreatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                  const dateDay = new Date(order.localCreatedAt).toLocaleDateString([], { month: 'short', day: 'numeric' });
                  const isPaid = order.status === "paid";
                  const isRefunded = order.status === "refunded";
                  const isLast = index === displayOrders.length - 1;

                  return (
                    <TouchableOpacity 
                      key={order._id} 
                      activeOpacity={0.7} 
                      onPress={() => {
                        setSelectedOrderForSheet(order);
                        setEmailSent(false);
                        setEmailInput(order.customerEmail || "");
                      }}
                      style={{ 
                        paddingHorizontal: Spacing.md, 
                        paddingVertical: Spacing.md,
                        borderBottomWidth: isLast ? 0 : 1, 
                        borderBottomColor: theme.border,
                        backgroundColor: selectedOrderForSheet?._id === order._id && isTablet ? theme.primaryLight : "transparent",
                      }}
                    >
                      <View row justify="space-between" align="center">
                        <View row align="center" gap="sm">
                          <View centered rounded="lg" style={{ width: 36, height: 36, backgroundColor: getOrderSourceBg(order.orderSource, order.paymentMethod) }}>
                            {getOrderSourceIcon(order.orderSource, order.paymentMethod)}
                          </View>
                          <View style={{ flex: 1, minWidth: 100 }}>
                            <View row align="center" gap="xs">
                              <Text variant="bodySm" weight="bold">Order #{order._id.substring(order._id.length - 4).toUpperCase()}</Text>
                              {order.orderSource && order.orderSource !== "pos" && (
                                <Text variant="caption" weight="bold" color="textSecondary" style={{ fontSize: 9 }}>
                                  ({getChannelConfig(order.orderSource, isDark, (activeOrg as any)?.orderChannels).label})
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
                              {formatCurrency(order.total)}
                            </Text>
                            {order.status === "pending_sync" ? (
                              <View style={{ marginTop: 2, flexDirection: "row", alignItems: "center", gap: 2 }}>
                                <RefreshCw size={12} color={theme.warning} />
                              </View>
                            ) : (
                              <View style={{ flexDirection: "row", gap: 4, marginTop: 2 }}>
                                {order.status === "open" && (
                                  <View 
                                    rounded="full" 
                                    paddingX="xs" 
                                    style={{ backgroundColor: theme.warningLight }}
                                  >
                                    <Text 
                                      variant="caption" 
                                      weight="bold" 
                                      style={{ fontSize: 7, color: theme.warning }}
                                    >
                                      UNPAID
                                    </Text>
                                  </View>
                                )}
                                {order.fulfillmentStatus && (
                                  <View 
                                    rounded="full" 
                                    paddingX="xs" 
                                    style={{ 
                                      backgroundColor: order.fulfillmentStatus === "completed" ? theme.successLight 
                                        : order.fulfillmentStatus === "pending" ? (isDark ? "#384252" : "#E2E8F0")
                                        : order.fulfillmentStatus === "preparing" ? (isDark ? "#312E81" : "#EEF2FF")
                                        : (isDark ? "#78350F" : "#FEF3C7"),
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
                                )}
                              </View>
                            )}
                          </View>
                          <ChevronRight size={16} color={theme.textMuted} />
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </Card>
            </View>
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
              {formatCurrency(calculations.totalStaffPayouts)}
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
                <TouchableOpacity 
                  key={staff.userId} 
                  activeOpacity={0.8} 
                  onPress={() => {
                    if (isTablet) setSelectedStaffId(staff.userId);
                  }}
                >
                  <Card shadow="sm" border style={{ padding: Spacing.md, borderColor: theme.border, backgroundColor: selectedStaffId === staff.userId && isTablet ? theme.primaryLight : theme.surface }}>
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
                        <Text variant="bodySm" weight="bold" color="successText">+ {formatCurrency(staff.commission)}</Text>
                        <Text variant="caption" color="textMuted" align="right">
                          {staff.jobs} {staff.jobs === 1 ? 'Job' : 'Jobs'}
                        </Text>
                      </View>
                    </View>
                  </Card>
                </TouchableOpacity>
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
                      <Text variant="bodySm" weight="bold" color="successText">+ {formatCurrency(calculations.globalDefaultCommission)}</Text>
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

  const renderOrderDetailsContent = () => {
    if (!selectedOrderForSheet) return null;
    return (
      <View flex gap="md" style={{ paddingBottom: Spacing.lg }}>
        {/* Header / Meta */}
        <View row justify="space-between" align="center" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
          <View row align="center" gap="sm" style={{ flex: 1 }}>
            <View centered rounded="lg" style={{ width: 36, height: 36, backgroundColor: getOrderSourceBg(selectedOrderForSheet.orderSource, selectedOrderForSheet.paymentMethod) }}>
              {getOrderSourceIcon(selectedOrderForSheet.orderSource, selectedOrderForSheet.paymentMethod)}
            </View>
            <View style={{ gap: 1 }}>
              <View row align="center" gap="xs">
                <Text variant="bodySm" weight="bold">Order #{selectedOrderForSheet._id.substring(selectedOrderForSheet._id.length - 6).toUpperCase()}</Text>
                {selectedOrderForSheet.orderSource && selectedOrderForSheet.orderSource !== "pos" && (
                  <Text variant="caption" weight="bold" color="textSecondary" style={{ fontSize: 9 }}>
                    ({getChannelConfig(selectedOrderForSheet.orderSource, isDark, (activeOrg as any)?.orderChannels).label})
                  </Text>
                )}
              </View>
              <Text variant="caption" color="textSecondary">
                {new Date(selectedOrderForSheet.localCreatedAt || selectedOrderForSheet._creationTime).toLocaleDateString([], { month: 'short', day: 'numeric' })}, {new Date(selectedOrderForSheet.localCreatedAt || selectedOrderForSheet._creationTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {selectedOrderForSheet.paymentMethod.toUpperCase()}
              </Text>
            </View>
          </View>

          <View row gap="sm" align="center">
            <View align="flex-end" style={{ marginRight: Spacing.xs }}>
              <Text variant="body" weight="bold" color={selectedOrderForSheet.status === "paid" ? "successText" : selectedOrderForSheet.status === "refunded" ? "error" : "warningText"}>
                {formatCurrency(selectedOrderForSheet.total)}
              </Text>
              {selectedOrderForSheet.fulfillmentStatus && (
                <View 
                  rounded="full" 
                  paddingX="xs" 
                  style={{ 
                    backgroundColor: selectedOrderForSheet.fulfillmentStatus === "completed" ? theme.successLight 
                      : selectedOrderForSheet.fulfillmentStatus === "pending" ? (isDark ? "#384252" : "#E2E8F0")
                      : selectedOrderForSheet.fulfillmentStatus === "preparing" ? (isDark ? "#312E81" : "#EEF2FF")
                      : (isDark ? "#78350F" : "#FEF3C7"),
                    marginTop: 2
                  }}
                >
                  <Text 
                    variant="caption" 
                    weight="bold" 
                    style={{ 
                      fontSize: 8, 
                      color: selectedOrderForSheet.fulfillmentStatus === "completed" ? theme.successText
                        : selectedOrderForSheet.fulfillmentStatus === "pending" ? theme.textSecondary
                        : selectedOrderForSheet.fulfillmentStatus === "preparing" ? "#6366F1"
                        : "#F59E0B"
                    }}
                  >
                    {selectedOrderForSheet.fulfillmentStatus.toUpperCase()}
                  </Text>
                </View>
              )}
            </View>
            {isTablet && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setSelectedOrderForSheet(null)}
                style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}
              >
                <X size={16} color={theme.text} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Scrollable details */}
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: Spacing.md }}>
          {/* Customer Info Box */}
          <View row align="center" gap="xs" style={{ padding: Spacing.sm, backgroundColor: theme.panel, borderRadius: Radius.sm, marginHorizontal: -2 }}>
            <Text variant="caption" color="textSecondary" weight="bold" style={{ marginLeft: Spacing.xs }}>CUSTOMER:</Text>
            <Text variant="bodySm" weight="bold">{selectedOrderForSheet.customerName || "Anonymous Customer"}</Text>
          </View>

          {/* Items Section */}
          <Text variant="caption" color="textSecondary" weight="bold">ORDER BREAKDOWN ({selectedOrderForSheet.items.reduce((sum: number, i: any) => sum + i.qty, 0)} items)</Text>
          
          <View gap="xs">
            {selectedOrderForSheet.items.map((item: any, index: number) => {
              const isLastItem = index === selectedOrderForSheet.items.length - 1;
              return (
                <View key={index} row justify="space-between" align="center" paddingY="xs" style={{ borderBottomWidth: isLastItem ? 0 : 1, borderBottomColor: theme.border }}>
                  <View flex style={{ marginRight: Spacing.md }}>
                    <Text variant="bodySm" weight="semibold">{item.name}</Text>
                    {item.selectedAddons && item.selectedAddons.length > 0 && (
                      <Text variant="caption" color="textMuted">+ {item.selectedAddons.join(", ")}</Text>
                    )}
                    {item.commissionEarned && (
                      <Text variant="caption" color="successText">
                        ✂️ Commission: {formatCurrency(item.commissionEarned)}
                      </Text>
                    )}
                  </View>
                  <Text variant="bodySm" weight="semibold">
                    {item.qty}x {formatCurrency(item.price)}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />

          {/* Pricing breakdown */}
          <View gap="xs">
            <View row justify="space-between" align="center">
              <Text variant="bodySm">Subtotal</Text>
              <Text variant="bodySm" weight="semibold">{formatCurrency(selectedOrderForSheet.subtotal)}</Text>
            </View>
            {selectedOrderForSheet.loyaltyDiscount !== undefined && selectedOrderForSheet.loyaltyDiscount > 0 && (
              <View row justify="space-between" align="center">
                <Text variant="bodySm" color="successText">Loyalty Discount</Text>
                <Text variant="bodySm" weight="semibold" color="successText">- {formatCurrency(selectedOrderForSheet.loyaltyDiscount)}</Text>
              </View>
            )}
            {selectedOrderForSheet.loyaltyPointsRedeemed !== undefined && selectedOrderForSheet.loyaltyPointsRedeemed > 0 && (
              <View row justify="space-between" align="center">
                <Text variant="bodySm" color="successText">Loyalty Points Redeemed</Text>
                <Text variant="bodySm" weight="semibold" color="successText">{selectedOrderForSheet.loyaltyPointsRedeemed} Pts</Text>
              </View>
            )}
            {selectedOrderForSheet.cashbackRedeemed !== undefined && selectedOrderForSheet.cashbackRedeemed > 0 && (
              <View row justify="space-between" align="center">
                <Text variant="bodySm" color="successText">Cashback Redeemed</Text>
                <Text variant="bodySm" weight="semibold" color="successText">- {formatCurrency(selectedOrderForSheet.cashbackRedeemed)}</Text>
              </View>
            )}
            {(() => {
              if (!selectedOrderForSheet.customerId || selectedOrderForSheet.status !== "paid" || selectedOrderForSheet.paymentMethod === "loyalty") return null;
              const spend = selectedOrderForSheet.total;
              let earnedText = "";
              if (orgDetails?.loyaltyType === "points") {
                const ratio = orgDetails.loyaltyPointsRatio || 1;
                const points = Math.floor(spend * ratio);
                if (points > 0) earnedText = `+${points} Points Earned`;
              } else if (orgDetails?.loyaltyType === "stamps") {
                earnedText = `+1 Stamp Earned`;
              } else if (orgDetails?.loyaltyType === "cashback") {
                const rate = orgDetails.loyaltyCashbackRate || 0;
                const cashback = spend * (rate / 100);
                if (cashback > 0) earnedText = `+${formatCurrency(cashback)} Cashback Earned`;
              }
              if (!earnedText) return null;
              return (
                <View row justify="space-between" align="center">
                  <Text variant="bodySm" color="successText">Loyalty Reward Earned</Text>
                  <Text variant="bodySm" weight="semibold" color="successText">{earnedText}</Text>
                </View>
              );
            })()}
            <View row justify="space-between" align="center">
              <Text variant="bodySm">Discount</Text>
              <Text variant="bodySm" weight="semibold">{formatCurrency(selectedOrderForSheet.discount)}</Text>
            </View>
            <View row justify="space-between" align="center">
              <Text variant="bodySm" weight="bold">Total Paid</Text>
              <Text variant="body" weight="bold" color="primaryText">{formatCurrency(selectedOrderForSheet.total)}</Text>
            </View>

            {selectedOrderForSheet.paymentMethod === "cash" && (
              <View row justify="space-between" align="center">
                <Text variant="caption" color="textMuted">Cash change given</Text>
                <Text variant="caption" color="successText" weight="bold">{formatCurrency(selectedOrderForSheet.changeGiven)}</Text>
              </View>
            )}
          </View>
        </ScrollView>

        {/* Actions Block */}
        <View style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: Spacing.md, gap: Spacing.sm }}>
          {selectedOrderForSheet.status === "open" && (
            <Button
              size="md"
              variant="solid"
              color="primary"
              iconLeft={<ShoppingCart size={16} color="white" />}
              label="Make Payment"
              onPress={() => setIsCheckoutOpen(true)}
              style={{ width: "100%", borderRadius: Radius.xl, height: 44 }}
            />
          )}
          <View row gap="sm" style={{ width: "100%" }}>
            <Button
              size="md"
              variant="solid"
              color="success"
              iconLeft={<Send size={16} color="white" />}
              label="Send WhatsApp"
              onPress={() => handleShareWhatsApp(selectedOrderForSheet)}
              style={{ flex: 1, borderRadius: Radius.xl, height: 44 }}
            />

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setEmailModalOpen(true)}
              style={{
                width: 44,
                height: 44,
                borderRadius: Radius.xl,
                borderWidth: 1,
                borderColor: theme.primary,
                backgroundColor: theme.primaryLight,
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <Mail size={18} color={theme.primary} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  const renderStaffDetailsContent = () => {
    if (!selectedStaffId) return null;
    const staff = calculations.staffRoster.find(s => s.userId === selectedStaffId);
    if (!staff) return null;

    return (
      <View flex gap="md" style={{ paddingBottom: Spacing.lg }}>
        <View row justify="space-between" align="center" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
          <View row align="center" gap="sm">
            <View bg="panel" centered rounded="lg" style={{ width: 36, height: 36 }}>
              <UserCheck size={16} color={theme.primary} />
            </View>
            <View>
              <Text variant="bodySm" weight="bold">{staff.name}</Text>
              <Text variant="caption" color="textSecondary">{staff.role || "Stylist"}</Text>
            </View>
          </View>
          <View row align="center" gap="md">
            <Text variant="h3" weight="bold" color="successText">
              {formatCurrency(staff.commission)}
            </Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setSelectedStaffId(null)}
              style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}
            >
              <X size={16} color={theme.text} />
            </TouchableOpacity>
          </View>
        </View>

        <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
          <Text variant="bodySm" weight="bold">Earning Details</Text>
          <View style={{ height: 1, backgroundColor: theme.border }} />
          <View row justify="space-between" align="center">
            <Text variant="caption" color="textSecondary">Commission Rate</Text>
            <Text variant="bodySm" weight="semibold">{staff.rate}%</Text>
          </View>
          <View row justify="space-between" align="center">
            <Text variant="caption" color="textSecondary">Total Commission</Text>
            <Text variant="bodySm" weight="bold" color="successText">{formatCurrency(staff.commission)}</Text>
          </View>
          <View row justify="space-between" align="center">
            <Text variant="caption" color="textSecondary">Completed Jobs</Text>
            <Text variant="bodySm" weight="semibold">{staff.jobs}</Text>
          </View>
        </Card>

        <Text variant="caption" color="textSecondary" weight="bold">JOBS LOG ({staffJobs.length} jobs)</Text>
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
          <Card border style={{ padding: 0, overflow: "hidden", backgroundColor: theme.surface }}>
            {staffJobs.map((job: any, index: number) => {
              const isLastJob = index === staffJobs.length - 1;
              return (
                <View key={index} style={{ paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderBottomWidth: isLastJob ? 0 : 1, borderBottomColor: theme.border }}>
                  <View row justify="space-between" align="center">
                    <Text variant="bodySm" weight="bold">{job.itemName}</Text>
                    <Text variant="bodySm" weight="bold" color="successText">+{formatCurrency(job.commission)}</Text>
                  </View>
                  <View row justify="space-between" align="center" style={{ marginTop: 2 }}>
                    <Text variant="caption" color="textSecondary">Order #{job.orderId.substring(job.orderId.length - 6).toUpperCase()}</Text>
                    <Text variant="caption" color="textMuted">Job Total: {formatCurrency(job.total)}</Text>
                  </View>
                </View>
              );
            })}
          </Card>
        </ScrollView>
      </View>
    );
  };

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
        <Text variant="h3" weight="bold">History</Text>

        {/* Right items */}
        <View row align="center" gap="sm">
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

      {/* Sub-tab Select Header */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        border="bottom"
        style={{ height: 50, borderBottomColor: theme.border, backgroundColor: theme.surface }}
      >
        <View row gap="lg" style={{ height: "100%" }}>
          <TouchableOpacity 
            activeOpacity={0.8}
            style={{ 
              justifyContent: "center", 
              height: "100%",
              borderBottomWidth: 2.5,
              borderBottomColor: activeSubTab === "sales" ? theme.primary : "transparent"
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
              borderBottomWidth: 2.5,
              borderBottomColor: activeSubTab === "earnings" ? theme.primary : "transparent"
            }}
            onPress={() => setActiveSubTab("earnings")}
          >
            <Text variant="body" weight="bold" color={activeSubTab === "earnings" ? "primaryText" : "textSecondary"}>
              Staff Earnings
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <View row={isTablet} flex>
        {/* Left Side: Sales List or Earnings list */}
        <View flex={1} style={{ height: "100%" }}>
          {activeSubTab === "sales" ? renderSalesHistory() : renderStaffEarnings()}
        </View>

        {/* Right Side: Details panel inline on tablet */}
        {isTablet && (
          <View style={{ flex: 1.5, borderLeftWidth: 1, borderLeftColor: theme.border, backgroundColor: theme.surface, padding: Spacing.lg }}>
            {activeSubTab === "sales" ? (
              selectedOrderForSheet ? (
                renderOrderDetailsContent()
              ) : (
                <View flex centered gap="sm" style={{ padding: Spacing.xl }}>
                  <View bg="panel" centered rounded="full" style={{ width: 64, height: 64 }}>
                    <ReceiptIcon size={32} color={theme.textMuted} />
                  </View>
                  <Text variant="body" weight="bold" color="textSecondary">No Order Selected</Text>
                  <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                    Select an order from the list on the left to see the receipt details, items breakdown, payment breakdown, and send receipt via WhatsApp/Email.
                  </Text>
                </View>
              )
            ) : (
              selectedStaffId ? (
                renderStaffDetailsContent()
              ) : (
                <View flex centered gap="sm" style={{ padding: Spacing.xl }}>
                  <View bg="panel" centered rounded="full" style={{ width: 64, height: 64 }}>
                    <UserCheck size={32} color={theme.textMuted} />
                  </View>
                  <Text variant="body" weight="bold" color="textSecondary">No Staff Selected</Text>
                  <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                    Select a staff member from the roster on the left to see their commission details, completed job counts, and detailed earning ledger breakdown.
                  </Text>
                </View>
              )
            )}
          </View>
        )}
      </View>

      {/* Orders Ledger Detail Bottom Sheet (for mobile only) */}
      {!isTablet && (
        <BottomSheet
          isOpen={!!selectedOrderForSheet}
          onClose={() => setSelectedOrderForSheet(null)}
          snapPoints={["85%"]}
        >
          {renderOrderDetailsContent()}
        </BottomSheet>
      )}

      {/* Email Input Popup Modal */}
      <Modal
        visible={emailModalOpen}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setEmailModalOpen(false)}
      >
        <View 
          style={{ 
            flex: 1, 
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            justifyContent: "flex-start",
            alignItems: "center",
            padding: Spacing.lg,
            paddingTop: Platform.OS === "ios" ? 120 : 80
          }}
        >
          <Card 
            style={{ 
              width: "100%", 
              maxWidth: 320, 
              padding: Spacing.lg, 
              borderRadius: Radius.xl,
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderWidth: 1,
              gap: Spacing.md
            }}
          >
            <View row justify="space-between" align="center" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
              <Text variant="body" weight="bold">Email Receipt</Text>
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => setEmailModalOpen(false)}
                style={{ 
                  backgroundColor: theme.panel, 
                  width: 28, 
                  height: 28, 
                  borderRadius: Radius.full, 
                  alignItems: "center", 
                  justifyContent: "center",
                  borderWidth: 1,
                  borderColor: theme.border
                }}
              >
                <X size={14} color={theme.text} />
              </TouchableOpacity>
            </View>

            <View gap="xs">
              <Text variant="caption" color="textSecondary">Recipient Email</Text>
              <Input
                placeholder="customer@domain.co.za"
                value={emailInput}
                onChangeText={setEmailInput}
                keyboardType="email-address"
                autoCapitalize="none"
                editable={isOnline && !emailSent && !sendingEmail}
              />
            </View>

            {!isOnline && (
              <View padding="xs" bg="warningLight" rounded="md">
                <Text variant="caption" color="warningText" style={{ textAlign: "center", fontSize: 10 }}>
                  ⚠️ Email receipts are disabled while offline.
                </Text>
              </View>
            )}

            <Button
              size="md"
              variant="solid"
              color={emailSent ? "success" : "primary"}
              loading={sendingEmail}
              disabled={!isOnline || emailSent || !emailInput.trim()}
              iconLeft={emailSent ? <Check size={16} color="white" /> : undefined}
              label={emailSent ? "Sent Successfully" : "Send Email"}
              onPress={async () => {
                await handleSendEmail();
              }}
              style={{ borderRadius: Radius.xl, height: 40 }}
            />
          </Card>
        </View>
      </Modal>

      {isCheckoutOpen && selectedOrderForSheet && (
        <CheckoutWizard
          isOpen={isCheckoutOpen}
          onClose={() => setIsCheckoutOpen(false)}
          cart={selectedOrderForSheet.items.map((item: any) => ({
            product: {
              _id: item.productId || "",
              name: item.name,
              price: item.price,
              cost: item.cost,
            },
            qty: item.qty,
            selectedAddons: item.selectedAddons || [],
            pricePaid: item.price,
          }))}
          total={selectedOrderForSheet.total}
          existingOrderId={selectedOrderForSheet._id}
          initialCustomerId={selectedOrderForSheet.customerId}
          initialStep={2}
          onComplete={() => {
            setIsCheckoutOpen(false);
            setSelectedOrderForSheet(null);
            showToast("Payment captured successfully! 🏁", "success");
          }}
        />
      )}
    </View>
  );
}
