import React, { useState, useEffect, useMemo } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, TextInput, Modal, KeyboardAvoidingView, Platform } from "react-native";
import { Users, User, Plus, CheckCircle2, PackageCheck, X, Sparkles, ShoppingCart, FileText, Check, Phone, Search, Scissors, Calendar, Clock } from "lucide-react-native";
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Avatar } from "@/components/ui/Avatar";
import { Tabs } from "@/components/ui/Tabs";
import { StepProgress } from "@/components/ui/StepProgress";
import { formatCurrency } from "@/lib/formatters";
import { formatPhoneNumber } from "@/lib/formatters";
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
import { RegisterCustomerModal } from "@/components/RegisterCustomerModal";
import { isSameDay } from "./opsHelpers";
import type { CheckoutConfig } from "./CarWashOps";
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

interface SalonOpsProps {
  onCheckout: (config: CheckoutConfig) => void;
}

export function SalonOps({ onCheckout }: SalonOpsProps) {
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { activeOrg, activeOrgId } = useOrganization();
  const { isOnline } = useConnection();
  const { addOfflineOpToQueue, addOfflineOrderToQueue } = useSync();
  const isTablet = useIsTablet();

  const { data: salonBookings } = useOfflineQuery<any[]>(api.salon.listBookings, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:salon_bookings:${activeOrgId}`);
  const { data: members } = useOfflineQuery<any[]>(api.organisations.listMembers, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:members:${activeOrgId}`);
  const { data: customers } = useOfflineQuery<any[]>(api.customers.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:customers:${activeOrgId}`);
  const { data: productsList } = useOfflineQuery<any[]>(api.products.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:products:${activeOrgId}`);
  const { data: ordersList } = useOfflineQuery<any[]>(api.orders.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:orders:${activeOrgId}`);

  const { mutate: createSalonBooking } = useOfflineMutation(api.salon.createBooking, {
    offlineOp: { type: "salon_booking", mutationName: "api.salon.createBooking" },
    onOfflineQueue: async (args) => {
      const currentBookings = salonBookings || [];
      const stylistUser = members?.find((m: any) => m.userId === args.stylistId);
      const localBooking = {
        _id: `offline_booking_${Date.now()}`, organisationId: activeOrgId, customerId: args.customerId, productId: args.productId,
        stylistId: args.stylistId || undefined, bookingTime: args.bookingTime, durationMinutes: args.durationMinutes, status: "pending",
        notes: args.notes || undefined, customerName: customers?.find((c: any) => c._id === args.customerId)?.name || "Customer",
        customerPhone: customers?.find((c: any) => c._id === args.customerId)?.phone || "",
        productName: productsList?.find((p: any) => p._id === args.productId)?.name || "Service",
        productPrice: productsList?.find((p: any) => p._id === args.productId)?.price || 0,
        stylistName: stylistUser ? (stylistUser.name || `${stylistUser.firstName || ""} ${stylistUser.lastName || ""}`.trim()) : "Unassigned",
        localCreatedAt: Date.now()
      };
      await setCachedData(`cache:salon_bookings:${activeOrgId}`, [...currentBookings, localBooking]);
    }
  });
  const { mutate: updateSalonBookingStatus } = useOfflineMutation(api.salon.updateBookingStatus, {
    offlineOp: { type: "salon_status", mutationName: "api.salon.updateBookingStatus" },
    onOfflineQueue: async (args) => {
      const currentBookings = salonBookings || [];
      await setCachedData(`cache:salon_bookings:${activeOrgId}`, currentBookings.map((b: any) => b._id === args.bookingId ? { ...b, status: args.status } : b));
    }
  });
  const { mutate: assignSalonStylist } = useOfflineMutation(api.salon.assignStylist, {
    offlineOp: { type: "salon_assign", mutationName: "api.salon.assignStylist" },
    onOfflineQueue: async (args) => {
      const currentBookings = salonBookings || [];
      const stylistUser = members?.find((m: any) => m.userId === args.stylistId);
      await setCachedData(`cache:salon_bookings:${activeOrgId}`, currentBookings.map((b: any) => b._id === args.bookingId ? { ...b, stylistId: args.stylistId || undefined, stylistName: stylistUser ? (stylistUser.name || `${stylistUser.firstName || ""} ${stylistUser.lastName || ""}`.trim()) : "Unassigned" } : b));
    }
  });
  const createOrder = useMutation(api.orders.create);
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

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [stylistFilter, setStylistFilter] = useState<string>("all");
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<number>(9 * 2);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [isBookingActionOpen, setIsBookingActionOpen] = useState(false);
  const [activeBookingTab, setActiveBookingTab] = useState<string>("details");

  // Booking creation form states
  const [bookingCustomerId, setBookingCustomerId] = useState<string | null>(null);
  const [bookingSelectedItems, setBookingSelectedItems] = useState<any[]>([]);
  const [bookingStylistId, setBookingStylistId] = useState<string | null>(null);
  const [bookingDuration, setBookingDuration] = useState<number>(30);
  const [bookingNotes, setBookingNotes] = useState("");
  const [bookingStep, setBookingStep] = useState<0 | 1 | 2 | 3>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [customerSearchQuery, setCustomerSearchQuery] = useState("");
  const [isRegisteringCustomer, setIsRegisteringCustomer] = useState(false);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const SLOT_HEIGHT = 56;

  const dateChips = useMemo(() => {
    const chips = [];
    const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    for (let i = 0; i < 7; i++) {
      const d = new Date(); d.setDate(d.getDate() + i);
      chips.push({ date: d, dayLabel: weekdays[d.getDay()], dateLabel: d.getDate(), formatted: d.toDateString() });
    }
    return chips;
  }, []);

  const getSlotIndex = (timeMs: number) => {
    const d = new Date(timeMs);
    return d.getHours() * 2 + (d.getMinutes() >= 30 ? 1 : 0);
  };

  const isSlotInBooking = (slotIndex: number, booking: any) => {
    const startSlot = getSlotIndex(booking.bookingTime);
    const durationSlots = Math.ceil((booking.durationMinutes || 30) / 30);
    return slotIndex >= startSlot && slotIndex < startSlot + durationSlots;
  };

  const formatShortName = (fullName: string) => {
    const parts = (fullName || "").trim().split(/\s+/);
    if (parts.length === 0 || !parts[0]) return "";
    if (parts.length === 1) return parts[0];
    const firstInitial = parts[0][0].toUpperCase() + ".";
    return `${firstInitial} ${parts[parts.length - 1]}`;
  };

  const filteredBookings = useMemo(() => {
    return (salonBookings || []).filter(b => isSameDay(b.bookingTime, selectedDate) && (stylistFilter === "all" || b.stylistId === stylistFilter) && b.status !== "cancelled");
  }, [salonBookings, selectedDate, stylistFilter]);

  const timeSlots = useMemo(() => {
    const slots: { index: number; label: string }[] = [];
    for (let h = 8; h <= 18; h++) {
      slots.push({ index: h * 2, label: `${h.toString().padStart(2, "0")}:00` });
      if (h < 18) slots.push({ index: h * 2 + 1, label: `${h.toString().padStart(2, "0")}:30` });
    }
    return slots;
  }, []);

  const handleOpenBookSlot = (slotIndex: number) => {
    setSelectedSlot(slotIndex);
    setBookingStep(0);
    setBookingCustomerId(null);
    setBookingSelectedItems([]);
    setBookingStylistId(null);
    setBookingDuration(30);
    setBookingNotes("");
    setCustomerSearchQuery("");
    setIsRegisteringCustomer(false);
    setIsBookModalOpen(true);
  };

  const handleCreateBooking = async () => {
    if (!activeOrgId) return;
    if (!bookingCustomerId) { showToast("Please select a customer profile", "error"); return; }
    const primaryService = bookingSelectedItems[0];
    if (!primaryService) { showToast("Please choose a styling service", "error"); return; }
    setIsSubmitting(true);
    try {
      const bookingTime = new Date(selectedDate);
      bookingTime.setHours(Math.floor(selectedSlot / 2), (selectedSlot % 2) * 30, 0, 0);
      const tempId = `offline_booking_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      const payload = { organisationId: activeOrgId as any, customerId: bookingCustomerId as any, productId: primaryService.product._id as any, stylistId: bookingStylistId as any || undefined, bookingTime: bookingTime.getTime(), durationMinutes: bookingDuration, notes: bookingNotes.trim() || undefined, tempId };

      if (!isOnline) {
        await addOfflineOpToQueue("salon_booking", "api.salon.createBooking", payload);
        const currentBookings = salonBookings || [];
        const stylistUser = members?.find(m => m.userId === bookingStylistId);
        const localBooking = { _id: tempId, organisationId: activeOrgId, customerId: bookingCustomerId, productId: primaryService.product._id, stylistId: bookingStylistId || undefined, bookingTime: bookingTime.getTime(), durationMinutes: bookingDuration, status: "pending", notes: bookingNotes.trim() || undefined, customerName: customers?.find(c => c._id === bookingCustomerId)?.name || "Customer", customerPhone: customers?.find(c => c._id === bookingCustomerId)?.phone || "", productName: primaryService.product.name, productPrice: primaryService.pricePaid, stylistName: stylistUser ? (stylistUser.name || `${stylistUser.firstName || ""} ${stylistUser.lastName || ""}`.trim()) : "Unassigned", localCreatedAt: Date.now() };
        await setCachedData(`cache:salon_bookings:${activeOrgId}`, [...currentBookings, localBooking]);
        showToast("Appointment booked locally (operating offline) 🗓️", "success");
        setIsBookModalOpen(false); setBookingCustomerId(null); setBookingSelectedItems([]); setBookingStylistId(null); setBookingNotes("");
        return;
      }
      await createSalonBooking(payload);
      showToast("Appointment successfully booked!", "success");
      setIsBookModalOpen(false); setBookingCustomerId(null); setBookingSelectedItems([]); setBookingStylistId(null); setBookingNotes("");
    } catch (err: any) { showToast(err.message || "Failed to create appointment", "error"); }
    finally { setIsSubmitting(false); }
  };

  const handleUpdateBookingStatus = async (newStatus: "completed" | "cancelled" | "pending") => {
    if (!activeOrgId || !selectedBooking) return;
    setIsSubmitting(true);
    try {
      const payload = { organisationId: activeOrgId as any, bookingId: selectedBooking._id as any, status: newStatus };
      if (!isOnline) {
        await addOfflineOpToQueue("salon_status", "api.salon.updateBookingStatus", payload);
        const currentBookings = salonBookings || [];
        await setCachedData(`cache:salon_bookings:${activeOrgId}`, currentBookings.map((b: any) => b._id === selectedBooking._id ? { ...b, status: newStatus } : b));
        showToast(newStatus === "completed" ? "Styling appointment marked as completed locally 🏁" : "Appointment cancelled locally ❌", "success");
        setIsBookingActionOpen(false); setSelectedBooking(null);
        return;
      }
      await updateSalonBookingStatus(payload);
      showToast(newStatus === "completed" ? "Styling appointment marked as completed" : "Appointment has been cancelled", "success");
      setIsBookingActionOpen(false); setSelectedBooking(null);
    } catch (err: any) { showToast(err.message || "Failed to update appointment", "error"); }
    finally { setIsSubmitting(false); }
  };

  const handleAssignStylist = async (stylistId: string | null) => {
    if (!activeOrgId || !selectedBooking) return;
    setIsSubmitting(true);
    try {
      const payload = { organisationId: activeOrgId as any, bookingId: selectedBooking._id as any, stylistId: stylistId as any || undefined };
      if (!isOnline) {
        await addOfflineOpToQueue("salon_assign", "api.salon.assignStylist", payload);
        const currentBookings = salonBookings || [];
        const stylistUser = members?.find(m => m.userId === stylistId);
        await setCachedData(`cache:salon_bookings:${activeOrgId}`, currentBookings.map((b: any) => b._id === selectedBooking._id ? { ...b, stylistId: stylistId || undefined, stylistName: stylistUser ? (stylistUser.name || `${stylistUser.firstName || ""} ${stylistUser.lastName || ""}`.trim()) : "Unassigned" } : b));
        showToast("Stylist assigned locally (operating offline) 👥", "success");
        setIsBookingActionOpen(false); setSelectedBooking(null);
        return;
      }
      await assignSalonStylist(payload);
      showToast("Stylist successfully re-assigned", "success");
      setIsBookingActionOpen(false); setSelectedBooking(null);
    } catch (err: any) { showToast(err.message || "Failed to assign stylist", "error"); }
    finally { setIsSubmitting(false); }
  };

  const handleStartPaymentForSalon = (item: any) => {
    if (!activeOrgId || !item) return;
    const existingOrderId = item.orderId || undefined;
    onCheckout({
      cart: [{ product: { _id: item.productId, name: item.productName, price: item.productPrice }, qty: 1, selectedAddons: [], pricePaid: item.productPrice }],
      total: item.productPrice, customerId: item.customerId || undefined, orderId: existingOrderId, step: 2,
      onComplete: async (orderId?: string) => {
        if (!isOnline) {
          await addOfflineOpToQueue("salon_status", "api.salon.updateBookingStatus", { organisationId: activeOrgId as any, bookingId: item._id, status: "completed", orderId });
          const currentBookings = salonBookings || [];
          await setCachedData(`cache:salon_bookings:${activeOrgId}`, currentBookings.map((b: any) => b._id === item._id ? { ...b, status: "completed", orderId } : b));
        } else await updateSalonBookingStatus({ organisationId: activeOrgId as any, bookingId: item._id, status: "completed", orderId });
        showToast("Styling appointment paid & completed successfully! 🏁", "success");
      },
    });
    setIsBookingActionOpen(false);
  };

  const handleCollectWithoutPaymentForSalon = async (item: any) => {
    if (!activeOrgId || !item) return;
    setIsSubmitting(true);
    try {
      const orderItems = [{ productId: item.productId, name: item.productName, qty: 1, price: item.productPrice, staffId: item.stylistId || undefined }];
      const orderPayload = { organisationId: activeOrgId as any, customerId: item.customerId || undefined, items: orderItems, subtotal: item.productPrice, discount: 0, total: item.productPrice, paymentMethod: "cash" as const, amountPaid: 0, changeGiven: 0, status: "open" as const, localCreatedAt: Date.now() };
      let orderId = "";
      if (!isOnline) {
        orderId = await addOfflineOrderToQueue(orderPayload);
        const currentOrders = ordersList || [];
        await setCachedData(`cache:orders:${activeOrgId}`, [{ _id: orderId, organisationId: activeOrgId, customerId: item.customerId, cashierId: "offline", items: orderItems, subtotal: item.productPrice, discount: 0, total: item.productPrice, paymentMethod: "cash", amountPaid: 0, changeGiven: 0, status: "open", localCreatedAt: Date.now() }, ...currentOrders]);
      } else orderId = await createOrder(orderPayload);

      if (!isOnline) {
        await addOfflineOpToQueue("salon_status", "api.salon.updateBookingStatus", { organisationId: activeOrgId as any, bookingId: item._id, status: "completed", orderId });
        const currentBookings = salonBookings || [];
        await setCachedData(`cache:salon_bookings:${activeOrgId}`, currentBookings.map((b: any) => b._id === item._id ? { ...b, status: "completed", orderId } : b));
      } else await updateSalonBookingStatus({ organisationId: activeOrgId as any, bookingId: item._id, status: "completed", orderId });
      showToast("Appointment marked completed without payment 👋", "success");
      setIsBookingActionOpen(false);
    } catch (err: any) { showToast(err.message || "Failed to finalize appointment", "error"); }
    finally { setIsSubmitting(false); }
  };

  const handleCloseBookingAction = () => { setIsBookingActionOpen(false); setSelectedBooking(null); };

  const renderBookAppointmentContent = () => {
    return (
      <View flex style={{ backgroundColor: theme.background }}>
        <View style={{ backgroundColor: theme.panel, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: theme.border }}>
          <StepProgress
            steps={["Customer", "Service", "Details", "Summary"]}
            currentStep={bookingStep}
          />
        </View>

        <View flex style={{ padding: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.xl }}>
          <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: Spacing.md, paddingTop: Spacing.sm }}>
            {bookingStep === 0 && (
              <View gap="md">
                <View row align="center" gap="sm">
                  <View row align="center" bg="panel" rounded="2xl" paddingX="md" style={{ flex: 1, height: 48, borderWidth: 1, borderColor: theme.border }}>
                    <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
                    <TextInput placeholder="Search customer by name/phone..." placeholderTextColor={theme.textMuted} value={customerSearchQuery} onChangeText={setCustomerSearchQuery} style={{ flex: 1, color: theme.text, fontSize: 14 }} />
                    {customerSearchQuery ? <TouchableOpacity onPress={() => setCustomerSearchQuery("")}><X size={16} color={theme.textMuted} /></TouchableOpacity> : null}
                  </View>
                  <TouchableOpacity activeOpacity={0.7} onPress={() => setIsRegisteringCustomer(true)} style={{ width: 48, height: 48, borderRadius: Radius.xl, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" }}>
                    <Plus size={20} color="white" />
                  </TouchableOpacity>
                </View>

                <View gap="xs">
                  <Text variant="caption" weight="bold" color="textSecondary">Registered Customers:</Text>
                  {customers === undefined ? (
                    <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: Spacing.lg }} />
                  ) : (() => {
                    const filtered = customers?.filter(c => c.name.toLowerCase().includes(customerSearchQuery.toLowerCase()) || matchesPhoneQuery(c.phone, customerSearchQuery)) || [];
                    if (filtered.length === 0) return <View padding="md" bg="panel" rounded="xl" style={{ alignItems: "center" }}><Text variant="caption" color="textMuted">No customers registered yet</Text></View>;
                    return (
                      <View gap="xs">
                        {filtered.slice(0, 5).map((cust: any) => {
                          const isSelected = bookingCustomerId === cust._id;
                          return (
                            <TouchableOpacity key={cust._id} activeOpacity={0.8} onPress={() => setBookingCustomerId(cust._id)}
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

            {bookingStep === 1 && (
              <View gap="md" style={{ flex: 1, minHeight: 250 }}>
                <ProductCatalogSelector onSelectItems={setBookingSelectedItems} activeItems={bookingSelectedItems} />
              </View>
            )}

            {bookingStep === 2 && (
              <View gap="md">
                <Text variant="bodySm" weight="bold">Assign Stylist (Optional)</Text>
                {members && members.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, paddingVertical: Spacing.xs }}>
                    <TouchableOpacity onPress={() => setBookingStylistId(null)}
                      style={{ padding: Spacing.sm, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: bookingStylistId === null ? theme.primary : theme.border, backgroundColor: bookingStylistId === null ? theme.primaryLight : theme.panel, alignItems: "center", justifyContent: "center", minWidth: 80 }}>
                      <Users size={18} color={bookingStylistId === null ? theme.primary : theme.textSecondary} />
                      <Text variant="caption" weight="bold" color={bookingStylistId === null ? "primaryText" : "textSecondary"} style={{ marginTop: Spacing.xs }}>Unassigned</Text>
                    </TouchableOpacity>
                    {members.map((member: any) => {
                      const isSelected = bookingStylistId === member.userId;
                      return (
                        <TouchableOpacity key={member.memberId} onPress={() => setBookingStylistId(member.userId)}
                          style={{ padding: Spacing.sm, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryLight : theme.panel, alignItems: "center", gap: Spacing.xs, minWidth: 80 }}>
                          <Avatar name={member.name} size="sm" />
                          <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>{member.firstName}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                ) : <Text variant="caption" color="textMuted">No team members available.</Text>}
                
                <Text variant="bodySm" weight="bold" style={{ marginTop: Spacing.xs }}>Styling Duration</Text>
                <View row gap="xs">
                  {[30, 45, 60, 90].map((dur) => {
                    const isSelected = bookingDuration === dur;
                    return (
                      <TouchableOpacity key={dur} activeOpacity={0.8} onPress={() => setBookingDuration(dur)}
                        style={{ flex: 1, paddingVertical: Spacing.sm, borderRadius: Radius.lg, borderWidth: 1.5, borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryLight : theme.panel, alignItems: "center" }}>
                        <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>{dur} mins</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Input label="Appointment Notes" placeholder="e.g. Needs extra conditioner or requested senior stylist" value={bookingNotes} onChangeText={setBookingNotes} iconLeft={<FileText size={14} color={theme.textMuted} />} style={{ marginTop: Spacing.xs }} />
              </View>
            )}

            {bookingStep === 3 && (
              <View gap="md">
                <Text variant="bodySm" weight="bold">Confirm Booking Summary</Text>
                <Card border bg="panel" style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.xs }}>
                  <Text variant="caption" color="textMuted" weight="bold">CUSTOMER:</Text>
                  <View row align="center" gap="xs">
                    <User size={14} color={theme.text} />
                    <Text variant="bodySm" weight="bold">{customers?.find(c => c._id === bookingCustomerId)?.name || "Guest Customer"}</Text>
                  </View>
                  
                  <Text variant="caption" color="textMuted" weight="bold" style={{ marginTop: Spacing.xs }}>SERVICE & PRICE:</Text>
                  <View row align="center" gap="xs">
                    <Scissors size={14} color={theme.text} />
                    <Text variant="bodySm" weight="bold">{bookingSelectedItems[0]?.product?.name || "Styling Service"} • {formatCurrency(bookingSelectedItems[0]?.pricePaid || 0)}</Text>
                  </View>
                  
                  <Text variant="caption" color="textMuted" weight="bold" style={{ marginTop: Spacing.xs }}>STYLIST & DURATION:</Text>
                  <View row align="center" gap="xs">
                    <Users size={14} color={theme.text} />
                    <Text variant="bodySm" weight="bold">{members?.find(m => m.userId === bookingStylistId)?.name || "Unassigned"} ({bookingDuration} Mins)</Text>
                  </View>
                  
                  {bookingNotes ? (
                    <>
                      <Text variant="caption" color="textMuted" weight="bold" style={{ marginTop: Spacing.xs }}>NOTES:</Text>
                      <View row align="center" gap="xs">
                        <FileText size={14} color={theme.textMuted} />
                        <Text variant="bodySm" style={{ fontStyle: "italic" }}>&quot;{bookingNotes}&quot;</Text>
                      </View>
                    </>
                  ) : null}
                </Card>
              </View>
            )}
          </ScrollView>

          {/* Step Navigation Footer */}
          {bookingStep === 0 && (
            <View row gap="sm" style={{ marginTop: Spacing.md }}>
              <Button variant="soft" color="neutral" size="lg" label="Close" onPress={() => setIsBookModalOpen(false)} style={{ flex: 1, borderRadius: Radius.xl }} />
              <Button variant="solid" color="primary" size="lg" label="Next" disabled={!bookingCustomerId} onPress={() => setBookingStep(1)} style={{ flex: 2, borderRadius: Radius.xl }} />
            </View>
          )}
          {bookingStep === 1 && (
            <View row gap="sm" style={{ marginTop: Spacing.md }}>
              <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setBookingStep(0)} style={{ flex: 1, borderRadius: Radius.xl }} />
              <Button variant="solid" color="primary" size="lg" label="Next" disabled={bookingSelectedItems.length === 0} onPress={() => setBookingStep(2)} style={{ flex: 2, borderRadius: Radius.xl }} />
            </View>
          )}
          {bookingStep === 2 && (
            <View row gap="sm" style={{ marginTop: Spacing.md }}>
              <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setBookingStep(1)} style={{ flex: 1, borderRadius: Radius.xl }} />
              <Button variant="solid" color="primary" size="lg" label="Next" onPress={() => setBookingStep(3)} style={{ flex: 2, borderRadius: Radius.xl }} />
            </View>
          )}
          {bookingStep === 3 && (
            <View row gap="sm" style={{ marginTop: Spacing.md }}>
              <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setBookingStep(2)} style={{ flex: 1, borderRadius: Radius.xl }} />
              <Button variant="solid" color="success" size="lg" label="Create Booking" loading={isSubmitting} onPress={handleCreateBooking} style={{ flex: 2, borderRadius: Radius.xl }} />
            </View>
          )}
        </View>
      </View>
    );
  };

  const renderBookingActionContent = () => {
    if (!selectedBooking) return null;
    return (
      <View flex style={{ backgroundColor: theme.background, padding: Spacing.lg }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ width: "100%", flex: 1 }}>
          <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
            <View row align="center" gap="md">
              <Avatar name={selectedBooking.customerName} size="md" />
              <View><Text variant="h3" weight="bold">{selectedBooking.productName}</Text><Text variant="caption" color="textSecondary">{selectedBooking.status.toUpperCase()}</Text></View>
            </View>
            <TouchableOpacity activeOpacity={0.7} onPress={handleCloseBookingAction} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
              <X size={16} color={theme.text} />
            </TouchableOpacity>
          </View>
          <View style={{ marginBottom: Spacing.md }}>
            <Tabs tabs={[{ key: "details", label: "Details" }, { key: "actions", label: "Actions" }]} activeTab={activeBookingTab} onChange={(key) => setActiveBookingTab(key as any)} variant="solid" />
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }} keyboardShouldPersistTaps="handled">
            {activeBookingTab === "details" && (
              <View gap="md">
                <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
                  <Text variant="bodySm" weight="bold">Appointment Details</Text>
                  <View style={{ height: 1, backgroundColor: theme.border }} />
                  <View row justify="space-between"><Text variant="caption" color="textSecondary">Service</Text><Text variant="bodySm" weight="bold">{selectedBooking.productName}</Text></View>
                  <View row justify="space-between"><Text variant="caption" color="textSecondary">Customer</Text><Text variant="bodySm" weight="semibold">{selectedBooking.customerName} ({formatPhoneNumber(selectedBooking.customerPhone, "No Phone")})</Text></View>
                  <View row justify="space-between"><Text variant="caption" color="textSecondary">Stylist</Text><Text variant="bodySm" weight="semibold">{selectedBooking.stylistName}</Text></View>
                  <View row justify="space-between"><Text variant="caption" color="textSecondary">Time</Text><Text variant="bodySm" weight="semibold">{new Date(selectedBooking.bookingTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} ({selectedBooking.durationMinutes} mins)</Text></View>
                  <View row justify="space-between"><Text variant="caption" color="textSecondary">Status</Text><View bg="primaryLight" rounded="full" paddingX="sm" paddingY="xs"><Text variant="caption" weight="bold" style={{ fontSize: 8, color: theme.primary }}>{selectedBooking.status.toUpperCase()}</Text></View></View>
                  {selectedBooking.notes ? <Text variant="caption" color="textMuted" style={{ fontStyle: "italic" }}>Notes: &quot;{selectedBooking.notes}&quot;</Text> : null}
                </Card>
                <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
                  <Text variant="bodySm" weight="bold">Assign Stylist</Text>
                  <View style={{ height: 1, backgroundColor: theme.border }} />
                  {members && members.length > 0 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, paddingVertical: Spacing.xs }}>
                      {members.map((member: any) => {
                        const isSelected = selectedBooking?.stylistId === member.userId;
                        return (<TouchableOpacity key={member.memberId} onPress={() => handleAssignStylist(member.userId)}
                          style={{ padding: Spacing.sm, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryLight : theme.panel, alignItems: "center", gap: Spacing.xs, minWidth: 80 }}>
                          <Avatar name={member.name} size="sm" />
                          <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>{member.firstName}</Text>
                        </TouchableOpacity>);
                      })}
                    </ScrollView>
                  ) : <View centered style={{ paddingVertical: Spacing.md }}><Text variant="caption" color="textMuted">No team members available.</Text></View>}
                </Card>
              </View>
            )}
            {activeBookingTab === "actions" && (
              <View gap="md">
                {selectedBooking.status === "pending" && (
                  <View gap="sm">
                    <Button variant="solid" color="success" size="lg" iconLeft={<ShoppingCart size={18} color="white" />} label="Complete & Pay" loading={isSubmitting} onPress={() => handleStartPaymentForSalon(selectedBooking)} style={{ borderRadius: Radius.xl }} />
                    <Button variant="soft" color="success" size="lg" iconLeft={<PackageCheck size={18} color={theme.successText} />} label="Complete without Payment" loading={isSubmitting} onPress={() => handleCollectWithoutPaymentForSalon(selectedBooking)} style={{ borderRadius: Radius.xl }} />
                    <Button variant="soft" color="error" size="lg" iconLeft={<X size={18} color={theme.error} />} label="Cancel Appointment" loading={isSubmitting} onPress={() => handleUpdateBookingStatus("cancelled")} style={{ borderRadius: Radius.xl }} />
                  </View>
                )}
                {selectedBooking.status === "completed" && (
                  <View centered padding="lg" gap="sm">
                    <Sparkles size={32} color={theme.textMuted} />
                    <Text variant="body" weight="bold" color="textSecondary">Appointment Handover Archive</Text>
                    <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>This styling service has been completed.</Text>
                    {(() => {
                      const order = ordersList?.find(o => o._id === selectedBooking.orderId);
                      const isUnpaid = order ? order.status === "open" : true;
                      return isUnpaid ? <Button variant="solid" color="primary" size="md" iconLeft={<ShoppingCart size={16} color="white" />} label="Make Payment" loading={isSubmitting} onPress={() => handleStartPaymentForSalon(selectedBooking)} style={{ borderRadius: Radius.xl, marginTop: Spacing.xs, width: "100%" }} />
                        : (
                          <View row align="center" gap="xs" style={{ marginTop: Spacing.xs }}>
                            <CheckCircle2 size={14} color={theme.success} />
                            <Text variant="caption" color="successText" weight="bold">Paid successfully</Text>
                          </View>
                        );
                    })()}
                  </View>
                )}
                {selectedBooking.status === "cancelled" && (
                  <View centered padding="lg"><Sparkles size={32} color={theme.textMuted} /><Text variant="body" weight="bold" color="textSecondary" style={{ marginTop: Spacing.sm }}>Historical Appointment Details</Text><Text variant="caption" color="textMuted" style={{ textAlign: "center", marginTop: 2 }}>This appointment is currently cancelled.</Text></View>
                )}
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    );
  };

  if (salonBookings === undefined || members === undefined) {
    return <View centered flex style={{ padding: Spacing.xl }}><ActivityIndicator size="large" color={theme.primary} /><Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>Loading stylist bookings...</Text></View>;
  }

  return (
    <View flex style={{ height: "100%" }}>
      {isTablet ? (
        <View flex row style={{ backgroundColor: theme.background }}>
          {/* Left Column (50% width) - Schedule Timeline */}
          <View style={{ flex: 1, borderRightWidth: 1, borderRightColor: theme.border }}>
            {/* Day selection chips */}
            <View paddingX="md" paddingY="xs" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingVertical: 4 }}>
                {dateChips.map((chip, index) => {
                  const isSelected = chip.date.toDateString() === selectedDate.toDateString();
                  return (<TouchableOpacity key={index} activeOpacity={0.8} onPress={() => setSelectedDate(chip.date)}
                    style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.full, borderWidth: 1.5, borderColor: isSelected ? theme.primary : 'transparent', backgroundColor: isSelected ? theme.primaryLight : theme.panel, alignItems: "center", justifyContent: "center", minWidth: 60 }}>
                     <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textMuted"} style={{ fontSize: 9, textTransform: "uppercase" }}>{chip.dayLabel}</Text>
                    <Text variant="body" weight="bold" color={isSelected ? "primaryText" : "text"} style={{ marginTop: 2 }}>{chip.dateLabel}</Text>
                  </TouchableOpacity>);
                })}
              </ScrollView>
            </View>

            {/* Stylist filter */}
            <View paddingX="md" paddingY="sm" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, paddingVertical: 2 }}>
                <TouchableOpacity activeOpacity={0.8} onPress={() => setStylistFilter("all")}
                  style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.full, borderWidth: 1.5, borderColor: stylistFilter === "all" ? theme.primary : 'transparent', backgroundColor: stylistFilter === "all" ? theme.primaryLight : theme.panel, gap: Spacing.xs }}>
                  <Users size={14} color={stylistFilter === "all" ? theme.primary : theme.textSecondary} />
                  <Text variant="caption" weight="bold" color={stylistFilter === "all" ? "primaryText" : "textSecondary"}>All Stylists</Text>
                </TouchableOpacity>
                {members?.map((member: any) => {
                  const isSelected = stylistFilter === member.userId;
                  return (<TouchableOpacity key={member.memberId} activeOpacity={0.8} onPress={() => setStylistFilter(member.userId)}
                    style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.full, borderWidth: 1.5, borderColor: isSelected ? theme.primary : 'transparent', backgroundColor: isSelected ? theme.primaryLight : theme.panel, gap: Spacing.xs }}>
                     <Avatar name={member.name} size="sm" />
                    <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>{member.firstName}</Text>
                  </TouchableOpacity>);
                })}
              </ScrollView>
            </View>

            {/* Timeline */}
            <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
              <View style={{ paddingHorizontal: Spacing.md, paddingTop: Spacing.md, paddingBottom: Spacing.xl }}>
                <View style={{ flexDirection: 'row' }}>
                  <View style={{ width: 50 }}>
                    {timeSlots.map((slot, idx) => (
                      <View key={slot.index} style={{ height: SLOT_HEIGHT, justifyContent: 'flex-start', paddingTop: 4, borderBottomWidth: idx === timeSlots.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: theme.border }}>
                        <Text variant="caption" weight="bold" color="textSecondary" style={{ fontSize: 11 }}>{slot.label}</Text>
                      </View>
                    ))}
                  </View>
                  <View style={{ flex: 1, position: 'relative' }}>
                    {timeSlots.map((slot, idx) => {
                      const slotBookings = filteredBookings.filter(b => isSlotInBooking(slot.index, b));
                      const hasContinuing = slotBookings.some(b => getSlotIndex(b.bookingTime) < slot.index);
                      return (
                        <View key={slot.index} style={{ height: SLOT_HEIGHT, borderBottomWidth: idx === timeSlots.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: theme.border, justifyContent: 'center', alignItems: 'stretch' }}>
                          {hasContinuing ? (
                            <View style={{ marginHorizontal: Spacing.sm, height: 3, backgroundColor: theme.primary, opacity: 0.3, borderRadius: 2 }} />
                          ) : (
                            <TouchableOpacity activeOpacity={0.7} onPress={() => { setSelectedBooking(null); handleOpenBookSlot(slot.index); }}
                              style={[styles.dashedSlot, { borderColor: theme.border, backgroundColor: theme.panel, margin: 2 }]}>
                              <Plus size={12} color={theme.textMuted} />
                              <Text variant="caption" color="textMuted" weight="medium" style={{ fontSize: 9 }}>Available</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      );
                    })}
                    {filteredBookings.map(b => {
                      const startSlot = getSlotIndex(b.bookingTime);
                      const startIdx = timeSlots.findIndex(s => s.index === startSlot);
                      if (startIdx === -1) return null;
                      const slotCount = Math.min(
                        Math.ceil((b.durationMinutes || 30) / 30),
                        timeSlots.length - startIdx
                      );
                      const top = startIdx * SLOT_HEIGHT + 2;
                      const height = slotCount * SLOT_HEIGHT - 4;
                      const isVeryCompact = slotCount === 1;
                      const isCompact = slotCount === 2;
                      const shortName = formatShortName(b.customerName);
                      const fullStylist = b.stylistName && b.stylistName !== "Unassigned" ? b.stylistName : "";
                      const serviceShort = b.productName && b.productName.length > 14 ? b.productName.slice(0, 13) + "…" : b.productName;
                      const secondaryLine = `${serviceShort ? `(${serviceShort})` : ""}${fullStylist ? `${serviceShort ? " - " : ""}${fullStylist}` : ""}`;
                      const durationBadge = (
                        <View style={{ backgroundColor: b.status === "completed" ? theme.success : "#000000", marginLeft: 4, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 9999 }}>
                          <Text variant="caption" weight="bold" style={{ fontSize: 8, color: "white" }}>
                            {b.status === "completed" ? "DONE" : `${b.durationMinutes}m`}
                          </Text>
                        </View>
                      );
                      const isSelected = selectedBooking?._id === b._id;
                      return (
                        <TouchableOpacity key={`booking-overlay-${b._id}`} activeOpacity={0.8}
                          onPress={() => { setIsBookModalOpen(false); setSelectedBooking(b); setIsBookingActionOpen(true); }}
                          style={{ position: 'absolute', left: 0, right: 0, top, height, paddingHorizontal: Spacing.sm, paddingVertical: isVeryCompact ? 4 : Spacing.sm, borderRadius: Radius.md, borderWidth: 1.5, backgroundColor: isSelected ? theme.primaryLight : (b.status === "completed" ? (isDark ? "#064E3B" : "#D1FAE5") : theme.surface), borderColor: isSelected ? theme.primary : (b.status === "completed" ? theme.success : theme.primary), justifyContent: 'space-between', overflow: 'hidden' }}
                        >
                          {isVeryCompact ? (
                            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                              <Text variant="bodySm" numberOfLines={1} ellipsizeMode="tail" style={{ flex: 1 }}>
                                <Text variant="bodySm" weight="bold">{shortName}</Text>
                                {serviceShort ? <Text variant="bodySm" color="textSecondary">{` (${serviceShort})`}</Text> : null}
                                {fullStylist ? <Text variant="bodySm" color="textSecondary">{` - ${fullStylist}`}</Text> : null}
                              </Text>
                              {durationBadge}
                            </View>
                          ) : (
                            <View style={{ flex: 1, gap: 2 }}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                <Text variant="bodySm" weight="bold" numberOfLines={1} style={{ flex: 1 }}>{shortName}</Text>
                                {durationBadge}
                              </View>
                              {serviceShort ? <Text variant="caption" color="textSecondary" numberOfLines={1}>{`(${serviceShort})`}</Text> : null}
                              {fullStylist ? <Text variant="caption" color="textSecondary" numberOfLines={1}>{fullStylist}</Text> : null}
                            </View>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </View>
            </ScrollView>
          </View>

          {/* Right Column (50% width) - Booking Creator / Details Form inline */}
          <View style={{ flex: 1, backgroundColor: theme.panel, borderLeftWidth: 1, borderLeftColor: theme.border }}>
            {isBookModalOpen ? (
              renderBookAppointmentContent()
            ) : selectedBooking ? (
              renderBookingActionContent()
            ) : (
              <View flex centered gap="sm" style={{ padding: Spacing.xl }}>
                <Calendar size={48} color={theme.textMuted} />
                <Text variant="body" weight="bold" color="textSecondary">Salon Scheduler</Text>
                <Text variant="caption" color="textMuted" align="center">
                  Select an empty slot on the left to schedule an appointment, or tap an active booking to view details.
                </Text>
              </View>
            )}
          </View>
        </View>
      ) : (
        // Mobile Layout (original)
        <>
          {/* Day selection chips */}
          <View paddingX="md" paddingY="xs" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingVertical: 4 }}>
              {dateChips.map((chip, index) => {
                const isSelected = chip.date.toDateString() === selectedDate.toDateString();
                return (<TouchableOpacity key={index} activeOpacity={0.8} onPress={() => setSelectedDate(chip.date)}
                  style={{ paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.full, borderWidth: 1.5, borderColor: isSelected ? theme.primary : 'transparent', backgroundColor: isSelected ? theme.primaryLight : theme.panel, alignItems: "center", justifyContent: "center", minWidth: 60 }}>
                   <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textMuted"} style={{ fontSize: 9, textTransform: "uppercase" }}>{chip.dayLabel}</Text>
                  <Text variant="body" weight="bold" color={isSelected ? "primaryText" : "text"} style={{ marginTop: 2 }}>{chip.dateLabel}</Text>
                </TouchableOpacity>);
              })}
            </ScrollView>
          </View>

          {/* Stylist filter */}
          <View paddingX="md" paddingY="sm" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, paddingVertical: 2 }}>
              <TouchableOpacity activeOpacity={0.8} onPress={() => setStylistFilter("all")}
                style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.full, borderWidth: 1.5, borderColor: stylistFilter === "all" ? theme.primary : 'transparent', backgroundColor: stylistFilter === "all" ? theme.primaryLight : theme.panel, gap: Spacing.xs }}>
                <Users size={14} color={stylistFilter === "all" ? theme.primary : theme.textSecondary} />
                <Text variant="caption" weight="bold" color={stylistFilter === "all" ? "primaryText" : "textSecondary"}>All Stylists</Text>
              </TouchableOpacity>
              {members?.map((member: any) => {
                const isSelected = stylistFilter === member.userId;
                return (<TouchableOpacity key={member.memberId} activeOpacity={0.8} onPress={() => setStylistFilter(member.userId)}
                  style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm, borderRadius: Radius.full, borderWidth: 1.5, borderColor: isSelected ? theme.primary : 'transparent', backgroundColor: isSelected ? theme.primaryLight : theme.panel, gap: Spacing.xs }}>
                   <Avatar name={member.name} size="sm" />
                  <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>{member.firstName}</Text>
                </TouchableOpacity>);
              })}
            </ScrollView>
          </View>

          {/* Timeline */}
          <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
            <View style={{ paddingHorizontal: Spacing.md, paddingTop: Spacing.md, paddingBottom: Spacing.xl }}>
              <View style={{ flexDirection: 'row' }}>
                <View style={{ width: 50 }}>
                  {timeSlots.map((slot, idx) => (
                    <View key={slot.index} style={{ height: SLOT_HEIGHT, justifyContent: 'flex-start', paddingTop: 4, borderBottomWidth: idx === timeSlots.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: theme.border }}>
                      <Text variant="caption" weight="bold" color="textSecondary" style={{ fontSize: 11 }}>{slot.label}</Text>
                    </View>
                  ))}
                </View>
                <View style={{ flex: 1, position: 'relative' }}>
                  {timeSlots.map((slot, idx) => {
                    const slotBookings = filteredBookings.filter(b => isSlotInBooking(slot.index, b));
                    const hasContinuing = slotBookings.some(b => getSlotIndex(b.bookingTime) < slot.index);
                    return (
                      <View key={slot.index} style={{ height: SLOT_HEIGHT, borderBottomWidth: idx === timeSlots.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: theme.border, justifyContent: 'center', alignItems: 'stretch' }}>
                        {hasContinuing ? (
                          <View style={{ marginHorizontal: Spacing.sm, height: 3, backgroundColor: theme.primary, opacity: 0.3, borderRadius: 2 }} />
                        ) : (
                          <TouchableOpacity activeOpacity={0.7} onPress={() => handleOpenBookSlot(slot.index)}
                            style={[styles.dashedSlot, { borderColor: theme.border, backgroundColor: theme.panel, margin: 2 }]}>
                            <Plus size={12} color={theme.textMuted} />
                            <Text variant="caption" color="textMuted" weight="medium" style={{ fontSize: 9 }}>Available</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })}
                  {filteredBookings.map(b => {
                    const startSlot = getSlotIndex(b.bookingTime);
                    const startIdx = timeSlots.findIndex(s => s.index === startSlot);
                    if (startIdx === -1) return null;
                    const slotCount = Math.min(
                      Math.ceil((b.durationMinutes || 30) / 30),
                      timeSlots.length - startIdx
                    );
                    const top = startIdx * SLOT_HEIGHT + 2;
                    const height = slotCount * SLOT_HEIGHT - 4;
                    const isVeryCompact = slotCount === 1;
                    const isCompact = slotCount === 2;
                    const shortName = formatShortName(b.customerName);
                    const fullStylist = b.stylistName && b.stylistName !== "Unassigned" ? b.stylistName : "";
                    const serviceShort = b.productName && b.productName.length > 14 ? b.productName.slice(0, 13) + "…" : b.productName;
                    const secondaryLine = `${serviceShort ? `(${serviceShort})` : ""}${fullStylist ? `${serviceShort ? " - " : ""}${fullStylist}` : ""}`;
                    const durationBadge = (
                      <View style={{ backgroundColor: b.status === "completed" ? theme.success : "#000000", marginLeft: 4, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 9999 }}>
                        <Text variant="caption" weight="bold" style={{ fontSize: 8, color: "white" }}>
                          {b.status === "completed" ? "DONE" : `${b.durationMinutes}m`}
                        </Text>
                      </View>
                    );
                    return (
                      <TouchableOpacity key={`booking-overlay-${b._id}`} activeOpacity={0.8}
                        onPress={() => { setSelectedBooking(b); setIsBookingActionOpen(true); }}
                        style={{ position: 'absolute', left: 0, right: 0, top, height, paddingHorizontal: Spacing.sm, paddingVertical: isVeryCompact ? 4 : Spacing.sm, borderRadius: Radius.md, borderWidth: 1.5, backgroundColor: b.status === "completed" ? (isDark ? "#064E3B" : "#D1FAE5") : theme.surface, borderColor: b.status === "completed" ? theme.success : theme.primary, justifyContent: 'space-between', overflow: 'hidden' }}
                      >
                        {isVeryCompact ? (
                          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                            <Text variant="bodySm" numberOfLines={1} ellipsizeMode="tail" style={{ flex: 1 }}>
                              <Text variant="bodySm" weight="bold">{shortName}</Text>
                              {serviceShort ? <Text variant="bodySm" color="textSecondary">{` (${serviceShort})`}</Text> : null}
                              {fullStylist ? <Text variant="bodySm" color="textSecondary">{` - ${fullStylist}`}</Text> : null}
                            </Text>
                            {durationBadge}
                          </View>
                        ) : (
                          <View style={{ flex: 1, gap: 2 }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                              <Text variant="bodySm" weight="bold" numberOfLines={1} style={{ flex: 1 }}>{shortName}</Text>
                              {durationBadge}
                            </View>
                            {serviceShort ? <Text variant="caption" color="textSecondary" numberOfLines={1}>{`(${serviceShort})`}</Text> : null}
                            {fullStylist ? <Text variant="caption" color="textSecondary" numberOfLines={1}>{fullStylist}</Text> : null}
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>
          </ScrollView>

          {/* Book Appointment Modal */}
          <Modal
            visible={isBookModalOpen}
            animationType="slide"
            transparent={false}
            presentationStyle="pageSheet"
            onRequestClose={() => setIsBookModalOpen(false)}
          >
            {renderBookAppointmentContent()}
          </Modal>

          {/* Booking Action Modal */}
          <Modal
            visible={isBookingActionOpen}
            animationType="slide"
            transparent={false}
            presentationStyle="pageSheet"
            onRequestClose={handleCloseBookingAction}
            onDismiss={handleCloseBookingAction}
          >
            {renderBookingActionContent()}
          </Modal>
        </>
      )}

      {/* Hoisted Register Customer Modal (available to both tablet/mobile inline or overlay state) */}
      <RegisterCustomerModal isOpen={isRegisteringCustomer} onClose={() => setIsRegisteringCustomer(false)} onSubmit={async (name, phone) => {
        setIsSavingCustomer(true);
        try {
          const tempCustomerId = `offline_cust_${Date.now()}`;
          const payload = { organisationId: activeOrgId as any, name, phone, tempCustomerId };
          if (!isOnline) {
            await createCustomer(payload);
            setBookingCustomerId(tempCustomerId);
            setIsRegisteringCustomer(false);
            showToast(`Customer ${name} registered locally 👥`, "success");
          } else {
            const res = await createCustomer(payload);
            if (res) {
              setBookingCustomerId(res);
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
  );
}

const styles = StyleSheet.create({
  dashedSlot: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderStyle: "dashed", borderRadius: Radius.md, padding: Spacing.sm, gap: Spacing.xs },

});
