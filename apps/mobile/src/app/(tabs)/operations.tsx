import React, { useState, useEffect, useMemo } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation } from "convex/react";
import { 
  Calendar as CalendarIcon, Users, Layers, Award, Coffee, RefreshCw, 
  Car, Plus, Play, CheckCircle2, PackageCheck, X, Sparkles, Clock, FileText 
} from "lucide-react-native";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../../convex/_generated/api";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Avatar } from "@/components/ui/Avatar";
import { Input } from "@/components/ui/Input";

export default function OperationsScreen() {
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { showToast } = useToast();
  const { activeOrg, activeOrgId } = useOrganization();

  const businessType = activeOrg?.businessType || "car wash"; // Fallback to car wash for testing

  // --- Convex Hooks for Car Wash Board ---
  const queueItems = useQuery(
    api.carWash.listQueue,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );
  
  const bays = useQuery(
    api.carWash.listBays,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );

  const members = useQuery(
    api.organisations.listMembers,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );

  const productsList = useQuery(
    api.products.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );

  const customers = useQuery(
    api.customers.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );

  // --- Convex Hooks for Salon Scheduler ---
  const salonBookings = useQuery(
    api.salon.listBookings,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );

  // Mutations
  const addQueueItem = useMutation(api.carWash.addQueueItem);
  const assignWasherAndBay = useMutation(api.carWash.assignWasherAndBay);
  const updateStatus = useMutation(api.carWash.updateStatus);
  const seedBays = useMutation(api.carWash.seedBays);

  const createSalonBooking = useMutation(api.salon.createBooking);
  const updateSalonBookingStatus = useMutation(api.salon.updateBookingStatus);
  const assignSalonStylist = useMutation(api.salon.assignStylist);

  // --- UI States for Car Wash Workflow ---
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isActionModalOpen, setIsActionModalOpen] = useState(false);
  const [selectedQueueItem, setSelectedQueueItem] = useState<any>(null);

  // Form Field States
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  // Assignment States
  const [selectedWasherId, setSelectedWasherId] = useState<string | null>(null);
  const [selectedBayId, setSelectedBayId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // --- UI States for Salon Scheduler Workflow ---
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [stylistFilter, setStylistFilter] = useState<string>("all");
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);
  const [selectedHour, setSelectedHour] = useState<number>(9);
  const [selectedBooking, setSelectedBooking] = useState<any>(null);
  const [isBookingActionOpen, setIsBookingActionOpen] = useState(false);

  // Quick Book Form States
  const [bookingCustomerId, setBookingCustomerId] = useState<string | null>(null);
  const [bookingProductId, setBookingProductId] = useState<string | null>(null);
  const [bookingStylistId, setBookingStylistId] = useState<string | null>(null);
  const [bookingDuration, setBookingDuration] = useState<number>(45);
  const [bookingNotes, setBookingNotes] = useState("");

  // --- Returning Vehicle Lookup Trigger ---
  const matchedVehicle = useQuery(
    api.carWash.lookupVehicle,
    activeOrgId && vehiclePlate.trim().length >= 3
      ? { organisationId: activeOrgId as any, vehiclePlate: vehiclePlate.trim() }
      : "skip" as any
  );

  const [lastLookedUpPlate, setLastLookedUpPlate] = useState("");

  useEffect(() => {
    const plateUpper = vehiclePlate.trim().toUpperCase();
    if (matchedVehicle && plateUpper !== lastLookedUpPlate) {
      setLastLookedUpPlate(plateUpper);
      if (matchedVehicle.vehicleModel) {
        setVehicleModel(matchedVehicle.vehicleModel);
      }
      if (matchedVehicle.customerId) {
        setSelectedCustomerId(matchedVehicle.customerId);
        showToast("Returning vehicle recognized! Prefilled model & customer details.", "success");
      } else {
        showToast("Returning vehicle recognized! Prefilled model details.", "success");
      }
    }
  }, [matchedVehicle, vehiclePlate]);

  // Clear fields if search plate is completely erased
  useEffect(() => {
    if (vehiclePlate.trim().length === 0) {
      setLastLookedUpPlate("");
      setVehicleModel("");
      setSelectedCustomerId(null);
    }
  }, [vehiclePlate]);

  // --- Auto-Seed Default Bays on Mount if Empty ---
  useEffect(() => {
    if (businessType === "car wash" && activeOrgId && bays && bays.length === 0) {
      const triggerSeed = async () => {
        try {
          await seedBays({ organisationId: activeOrgId as any });
          showToast("Initialized standard wash bays", "success");
        } catch (err: any) {
          console.warn("Failed to auto-seed bays:", err);
        }
      };
      triggerSeed();
    }
  }, [businessType, activeOrgId, bays]);

  const handleRefresh = () => {
    showToast("Operations board is live & syncing in real-time!", "success");
  };

  // --- Filter services from products catalog ---
  const services = productsList?.filter(p => p.type === "service") || [];

  // --- Kanban Column lane item grouping ---
  const queueList = queueItems?.filter(item => item.status === "queue") || [];
  const progressList = queueItems?.filter(item => item.status === "progress") || [];
  const completedList = queueItems?.filter(item => item.status === "completed") || [];
  const collectedList = queueItems?.filter(item => item.status === "collected") || [];

  // --- Date chips logic for Salon vertical ---
  const dateChips = useMemo(() => {
    const chips = [];
    const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      chips.push({
        date: d,
        dayLabel: weekdays[d.getDay()],
        dateLabel: d.getDate(),
        formatted: d.toDateString(),
      });
    }
    return chips;
  }, []);

  const isSameDay = (timeMs: number, targetDate: Date) => {
    const bookingDate = new Date(timeMs);
    return (
      bookingDate.getDate() === targetDate.getDate() &&
      bookingDate.getMonth() === targetDate.getMonth() &&
      bookingDate.getFullYear() === targetDate.getFullYear()
    );
  };

  // Filter daily bookings for selected day and active stylist filter
  const filteredBookings = useMemo(() => {
    return (salonBookings || []).filter(b => {
      const dateMatch = isSameDay(b.bookingTime, selectedDate);
      const stylistMatch = stylistFilter === "all" || b.stylistId === stylistFilter;
      return dateMatch && stylistMatch && b.status !== "cancelled";
    });
  }, [salonBookings, selectedDate, stylistFilter]);

  const getHourOfBooking = (timeMs: number) => {
    return new Date(timeMs).getHours();
  };

  // --- Handlers ---
  const handleOpenAddVehicle = () => {
    setVehiclePlate("");
    setVehicleModel("");
    setSelectedProductId(null);
    setSelectedCustomerId(null);
    setLastLookedUpPlate("");
    setIsAddModalOpen(true);
  };

  const handleCardPress = (item: any) => {
    setSelectedQueueItem(item);
    if (item.status === "queue") {
      setSelectedWasherId(item.washerId || null);
      setSelectedBayId(item.bayId || null);
      setIsAssignModalOpen(true);
    } else {
      setIsActionModalOpen(true);
    }
  };

  const handleAddVehicle = async () => {
    if (!activeOrgId) return;
    if (!vehiclePlate.trim()) {
      showToast("License plate is required", "error");
      return;
    }
    if (!vehicleModel.trim()) {
      showToast("Vehicle model is required", "error");
      return;
    }
    if (!selectedProductId) {
      showToast("Please select a wash service", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      await addQueueItem({
        organisationId: activeOrgId as any,
        vehiclePlate: vehiclePlate.trim(),
        vehicleModel: vehicleModel.trim(),
        productId: selectedProductId as any,
        customerId: selectedCustomerId as any || undefined,
      });
      showToast("Vehicle added to queue", "success");
      setIsAddModalOpen(false);
      setVehiclePlate("");
      setVehicleModel("");
      setSelectedProductId(null);
      setSelectedCustomerId(null);
    } catch (err: any) {
      showToast(err.message || "Failed to add vehicle", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartWash = async () => {
    if (!activeOrgId || !selectedQueueItem) return;
    if (!selectedWasherId) {
      showToast("Please assign a washer", "error");
      return;
    }
    if (!selectedBayId) {
      showToast("Please select a wash bay", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      await assignWasherAndBay({
        organisationId: activeOrgId as any,
        queueItemId: selectedQueueItem._id as any,
        washerId: selectedWasherId as any,
        bayId: selectedBayId as any,
      });
      showToast("Wash started in assigned bay", "success");
      setIsAssignModalOpen(false);
      setSelectedQueueItem(null);
      setSelectedWasherId(null);
      setSelectedBayId(null);
    } catch (err: any) {
      showToast(err.message || "Failed to start wash", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateStatus = async (newStatus: "queue" | "progress" | "completed" | "collected") => {
    if (!activeOrgId || !selectedQueueItem) return;

    setIsSubmitting(true);
    try {
      await updateStatus({
        organisationId: activeOrgId as any,
        queueItemId: selectedQueueItem._id as any,
        status: newStatus,
      });
      showToast(
        newStatus === "completed" 
          ? "Wash marked as completed" 
          : newStatus === "collected"
            ? "Vehicle collected by customer"
            : newStatus === "progress"
              ? "Vehicle reverted to progress status"
              : "Vehicle reverted back to queue", 
        "success"
      );
      setIsActionModalOpen(false);
      setSelectedQueueItem(null);
    } catch (err: any) {
      showToast(err.message || "Failed to update status", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Salon Handlers ---
  const handleOpenBookSlot = (hour: number) => {
    setSelectedHour(hour);
    setBookingCustomerId(null);
    setBookingProductId(null);
    setBookingStylistId(null);
    setBookingDuration(45);
    setBookingNotes("");
    setIsBookModalOpen(true);
  };

  const handleCreateBooking = async () => {
    if (!activeOrgId) return;
    if (!bookingCustomerId) {
      showToast("Please select a customer profile", "error");
      return;
    }
    if (!bookingProductId) {
      showToast("Please choose a styling service", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const bookingTime = new Date(selectedDate);
      bookingTime.setHours(selectedHour, 0, 0, 0);

      await createSalonBooking({
        organisationId: activeOrgId as any,
        customerId: bookingCustomerId as any,
        productId: bookingProductId as any,
        stylistId: bookingStylistId as any || undefined,
        bookingTime: bookingTime.getTime(),
        durationMinutes: bookingDuration,
        notes: bookingNotes.trim() || undefined,
      });

      showToast("Appointment successfully booked!", "success");
      setIsBookModalOpen(false);
      setBookingCustomerId(null);
      setBookingProductId(null);
      setBookingStylistId(null);
      setBookingNotes("");
    } catch (err: any) {
      showToast(err.message || "Failed to create appointment", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateBookingStatus = async (newStatus: "completed" | "cancelled" | "pending") => {
    if (!activeOrgId || !selectedBooking) return;

    setIsSubmitting(true);
    try {
      await updateSalonBookingStatus({
        organisationId: activeOrgId as any,
        bookingId: selectedBooking._id as any,
        status: newStatus,
      });

      showToast(
        newStatus === "completed" 
          ? "Styling appointment marked as completed" 
          : "Appointment has been cancelled", 
        "success"
      );
      setIsBookingActionOpen(false);
      setSelectedBooking(null);
    } catch (err: any) {
      showToast(err.message || "Failed to update appointment", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAssignStylist = async (stylistId: string | null) => {
    if (!activeOrgId || !selectedBooking) return;

    setIsSubmitting(true);
    try {
      await assignSalonStylist({
        organisationId: activeOrgId as any,
        bookingId: selectedBooking._id as any,
        stylistId: stylistId as any || undefined,
      });

      showToast("Stylist successfully re-assigned", "success");
      setIsBookingActionOpen(false);
      setSelectedBooking(null);
    } catch (err: any) {
      showToast(err.message || "Failed to assign stylist", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Rendering Functions ---

  const renderKanbanColumn = (title: string, items: any[], status: string) => {
    let statusLabel = "QUEUE";
    let badgeBg: string = theme.border;
    let badgeText: string = theme.textSecondary;
    
    if (status === "queue") {
      statusLabel = "QUEUE";
      badgeBg = theme.border;
      badgeText = theme.textSecondary;
    } else if (status === "progress") {
      statusLabel = "WASHING";
      badgeBg = theme.primaryLight;
      badgeText = theme.primary;
    } else if (status === "completed") {
      statusLabel = "DONE";
      badgeBg = theme.successLight;
      badgeText = theme.successText;
    } else if (status === "collected") {
      statusLabel = "COLLECTED";
      badgeBg = theme.panel;
      badgeText = theme.textMuted;
    }

    return (
      <View 
        bg="panel" 
        rounded="2xl" 
        padding="md" 
        border 
        style={[
          styles.kanbanColumn,
          { borderColor: theme.border }
        ]}
      >
        {/* Column Header */}
        <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md }}>
          <Text variant="bodySm" weight="bold">{title} ({items.length})</Text>
          <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: badgeBg }}>
            <Text variant="caption" weight="bold" style={{ fontSize: 9, color: badgeText }}>
              {statusLabel}
            </Text>
          </View>
        </View>

        {/* Scrollable list of cards inside this lane */}
        <ScrollView 
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}
          style={{ flex: 1 }}
        >
          {items.length === 0 ? (
            <View centered style={{ paddingVertical: Spacing.xl * 1.5, opacity: 0.5 }}>
              <Text variant="caption" color="textMuted">No vehicles in this lane</Text>
            </View>
          ) : (
            items.map((item) => (
              <TouchableOpacity
                key={item._id}
                activeOpacity={0.85}
                onPress={() => handleCardPress(item)}
              >
                <Card 
                  shadow="sm" 
                  border
                  style={{ 
                    padding: Spacing.md, 
                    borderColor: status === "progress" ? theme.primary : theme.border,
                    backgroundColor: theme.surface,
                    gap: Spacing.xs,
                  }}
                >
                  <View row justify="space-between" align="center">
                    <Text variant="body" weight="bold">{item.vehiclePlate}</Text>
                    {status === "progress" && (
                      <View rounded="full" style={{ width: 8, height: 8, backgroundColor: theme.primary }} />
                    )}
                  </View>
                  
                  <Text variant="bodySm" color="textSecondary">{item.vehicleModel}</Text>
                  
                  {item.customerName ? (
                    <Text variant="caption" color="primaryText" weight="medium" style={{ marginTop: 2 }}>
                      👤 Customer: {item.customerName}
                    </Text>
                  ) : null}
                  
                  <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />

                  <Text variant="caption" weight="bold" color="primaryText">
                    {item.productName} • R {item.productPrice.toFixed(2)}
                  </Text>

                  {(item.washerName !== "Unassigned" || item.bayName !== "Unassigned") && (
                    <View row gap="sm" style={{ marginTop: Spacing.xs, flexWrap: "wrap" }}>
                      {item.washerName !== "Unassigned" && (
                        <View row align="center" gap="xs" bg="panel" rounded="md" paddingX="xs" paddingY="xs">
                          <Users size={10} color={theme.textSecondary} />
                          <Text variant="caption" color="textSecondary" style={{ fontSize: 9 }}>
                            {item.washerName}
                          </Text>
                        </View>
                      )}
                      {item.bayName !== "Unassigned" && (
                        <View row align="center" gap="xs" bg="panel" rounded="md" paddingX="xs" paddingY="xs">
                          <Layers size={10} color={theme.textSecondary} />
                          <Text variant="caption" color="textSecondary" style={{ fontSize: 9 }}>
                            {item.bayName}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}
                </Card>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      </View>
    );
  };

  // 1. CAR WASH OPERATING BOARD RENDERER
  const renderCarWashBoard = () => {
    if (queueItems === undefined || bays === undefined) {
      return (
        <View centered flex style={{ padding: Spacing.xl }}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>
            Loading car wash boards...
          </Text>
        </View>
      );
    }

    return (
      <View flex style={{ height: "100%" }}>
        {/* Sub-header controls */}
        <View row align="center" justify="space-between" paddingX="lg" paddingY="sm" style={{ backgroundColor: theme.surface }}>
          <View>
            <Text variant="h3" weight="bold">Car Wash Board</Text>
            <Text variant="caption" color="textSecondary">Manage active bays and washer queue</Text>
          </View>
          <Button 
            variant="soft" 
            size="sm" 
            iconLeft={<Plus size={16} color={theme.primary} />}
            label="Add Vehicle" 
            onPress={handleOpenAddVehicle}
            style={{ borderRadius: Radius.xl }}
          />
        </View>

        {/* Kanban Board columns lane slider */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }}
          style={{ flex: 1 }}
        >
          {renderKanbanColumn("In Queue", queueList, "queue")}
          {renderKanbanColumn("In Progress", progressList, "progress")}
          {renderKanbanColumn("Completed", completedList, "completed")}
          {renderKanbanColumn("Collected", collectedList, "collected")}
        </ScrollView>
      </View>
    );
  };

  // 2. SALON SCHEDULER RENDERER
  const renderSalonScheduler = () => {
    if (salonBookings === undefined || members === undefined) {
      return (
        <View centered flex style={{ padding: Spacing.xl }}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>
            Loading stylist bookings...
          </Text>
        </View>
      );
    }

    const hours = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

    return (
      <View flex style={{ height: "100%" }}>
        {/* Day selection chip bar */}
        <View paddingX="md" paddingY="xs" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs }}>
            {dateChips.map((chip, index) => {
              const isSelected = chip.date.toDateString() === selectedDate.toDateString();
              return (
                <TouchableOpacity
                  key={index}
                  activeOpacity={0.8}
                  onPress={() => setSelectedDate(chip.date)}
                  style={{
                    paddingHorizontal: Spacing.md,
                    paddingVertical: Spacing.xs,
                    borderRadius: Radius.xl,
                    borderWidth: 1.5,
                    borderColor: isSelected ? theme.primary : theme.border,
                    backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                    alignItems: "center",
                    minWidth: 60,
                  }}
                >
                  <Text variant="caption" weight="medium" color={isSelected ? "primaryText" : "textMuted"} style={{ fontSize: 9 }}>
                    {chip.dayLabel}
                  </Text>
                  <Text variant="body" weight="bold" color={isSelected ? "primaryText" : "text"}>
                    {chip.dateLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Stylist horizontal chip filter */}
        <View paddingX="md" paddingY="sm" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm }}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setStylistFilter("all")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: Spacing.md,
                paddingVertical: Spacing.sm,
                borderRadius: Radius.full,
                borderWidth: 1.5,
                borderColor: stylistFilter === "all" ? theme.primary : theme.border,
                backgroundColor: stylistFilter === "all" ? theme.primaryLight : theme.panel,
                gap: Spacing.xs,
              }}
            >
              <Users size={14} color={stylistFilter === "all" ? theme.primary : theme.textSecondary} />
              <Text variant="caption" weight="bold" color={stylistFilter === "all" ? "primaryText" : "textSecondary"}>
                All Stylists
              </Text>
            </TouchableOpacity>

            {members?.map((member: any) => {
              const isSelected = stylistFilter === member.userId;
              return (
                <TouchableOpacity
                  key={member.memberId}
                  activeOpacity={0.8}
                  onPress={() => setStylistFilter(member.userId)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingHorizontal: Spacing.md,
                    paddingVertical: Spacing.sm,
                    borderRadius: Radius.full,
                    borderWidth: 1.5,
                    borderColor: isSelected ? theme.primary : theme.border,
                    backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                    gap: Spacing.xs,
                  }}
                >
                  <Avatar name={member.name} size="sm" />
                  <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                    {member.firstName}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Vertical booking grid timeline */}
        <ScrollView 
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl }}
          style={{ flex: 1 }}
        >
          {hours.map((hour) => {
            const hourBookings = filteredBookings.filter(b => getHourOfBooking(b.bookingTime) === hour);
            const formattedHour = hour < 10 ? `0${hour}:00` : `${hour}:00`;

            return (
              <View key={hour} row gap="md" style={{ minHeight: 70 }}>
                {/* Time identifier */}
                <View style={{ width: 50, paddingTop: Spacing.xs }}>
                  <Text variant="bodySm" weight="bold" color="textSecondary">{formattedHour}</Text>
                </View>

                {/* Booking target */}
                <View flex gap="xs">
                  {hourBookings.length > 0 ? (
                    hourBookings.map((b: any) => {
                      const isCompleted = b.status === "completed";
                      return (
                        <TouchableOpacity
                          key={b._id}
                          activeOpacity={0.8}
                          onPress={() => {
                            setSelectedBooking(b);
                            setIsBookingActionOpen(true);
                          }}
                        >
                          <Card 
                            glow={!isCompleted}
                            style={{ 
                              padding: Spacing.md, 
                              borderLeftWidth: 4, 
                              borderLeftColor: isCompleted ? theme.success : theme.primary,
                              borderColor: theme.border,
                              borderWidth: 1,
                              backgroundColor: theme.surface,
                              gap: 2,
                            }}
                          >
                            <View row justify="space-between" align="center">
                              <Text variant="bodySm" weight="bold">{b.productName}</Text>
                              <View 
                                rounded="full" 
                                paddingX="xs" 
                                paddingY="xs" 
                                style={{ backgroundColor: isCompleted ? theme.successLight : theme.primaryLight }}
                              >
                                <Text 
                                  variant="caption" 
                                  weight="bold" 
                                  style={{ fontSize: 8, color: isCompleted ? theme.successText : theme.primary }}
                                >
                                  {isCompleted ? "COMPLETED" : "BOOKED"}
                                </Text>
                              </View>
                            </View>
                            
                            <Text variant="caption" color="textSecondary">
                              👤 Customer: <Text variant="caption" weight="bold">{b.customerName}</Text>
                            </Text>

                            <View row justify="space-between" align="center" style={{ marginTop: 2 }}>
                              <View row align="center" gap="xs">
                                <Users size={10} color={theme.textSecondary} />
                                <Text variant="caption" color="textSecondary" style={{ fontSize: 9 }}>
                                  Stylist: {b.stylistName}
                                </Text>
                              </View>
                              <Text variant="caption" weight="bold" color="primaryText">
                                R {b.productPrice.toFixed(2)} ({b.durationMinutes} mins)
                              </Text>
                            </View>
                          </Card>
                        </TouchableOpacity>
                      );
                    })
                  ) : (
                    /* Dashed Available Slot */
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => handleOpenBookSlot(hour)}
                      style={[
                        styles.dashedSlot,
                        { borderColor: theme.border, backgroundColor: theme.panel }
                      ]}
                    >
                      <Plus size={14} color={theme.textMuted} />
                      <Text variant="caption" color="textMuted" weight="medium">
                        Available hour slot - Tap to book
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </View>
    );
  };

  // 3. RESTAURANT TABLE GRID RENDERER
  const renderRestaurantTables = () => (
    <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}>
      <View row align="center" justify="space-between">
        <View>
          <Text variant="h3" weight="bold">Dining Floor</Text>
          <Text variant="caption" color="textSecondary">Table statuses and open orders</Text>
        </View>
        <Button 
          variant="soft" 
          size="sm" 
          label="Refresh Floor" 
          onPress={handleRefresh}
        />
      </View>

      {/* Tables layout grid */}
      <View row gap="md" style={{ flexWrap: "wrap", justifyContent: "space-between" }}>
        {/* Table 1: Occupied */}
        <Card 
          shadow="sm" 
          style={{ 
            width: "47%", 
            height: 110, 
            padding: Spacing.md, 
            justifyContent: "space-between",
            borderColor: theme.primary,
            borderWidth: 1.5
          }}
        >
          <View row justify="space-between" align="center">
            <Text variant="bodySm" weight="bold">Table 1</Text>
            <View bg="primaryLight" rounded="full" paddingX="sm" paddingY="xs">
              <Text variant="caption" color="primaryText" weight="bold" style={{ fontSize: 8 }}>OCCUPIED</Text>
            </View>
          </View>
          <View>
            <Text variant="body" weight="bold">R340.00</Text>
            <Text variant="caption" color="textSecondary">4 Guest items</Text>
          </View>
        </Card>

        {/* Table 2: Free */}
        <Card 
          shadow="sm" 
          style={{ 
            width: "47%", 
            height: 110, 
            padding: Spacing.md, 
            justifyContent: "space-between"
          }}
        >
          <View row justify="space-between" align="center">
            <Text variant="bodySm" weight="bold">Table 2</Text>
            <View bg="successLight" rounded="full" paddingX="sm" paddingY="xs">
              <Text variant="caption" color="successText" weight="bold" style={{ fontSize: 8 }}>FREE</Text>
            </View>
          </View>
          <View>
            <Text variant="body" weight="medium" color="textMuted">Vacant</Text>
            <Text variant="caption" color="textSecondary">Click to seat</Text>
          </View>
        </Card>

        {/* Table 3: Pending Billing */}
        <Card 
          shadow="sm" 
          style={{ 
            width: "47%", 
            height: 110, 
            padding: Spacing.md, 
            justifyContent: "space-between",
            borderColor: theme.warning,
            borderWidth: 1.5
          }}
        >
          <View row justify="space-between" align="center">
            <Text variant="bodySm" weight="bold">Table 3</Text>
            <View bg="warningLight" rounded="full" paddingX="sm" paddingY="xs">
              <Text variant="caption" color="warningText" weight="bold" style={{ fontSize: 8 }}>BILLING</Text>
            </View>
          </View>
          <View>
            <Text variant="body" weight="bold">R750.00</Text>
            <Text variant="caption" color="textSecondary">Bill printed</Text>
          </View>
        </Card>
      </View>
    </ScrollView>
  );

  // 4. RETAIL/DEFAULT GENERAL RENDERER
  const renderRetailInfo = () => (
    <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}>
      <View>
        <Text variant="h3" weight="bold">Inventory Operations</Text>
        <Text variant="caption" color="textSecondary">Real-time stock alerts and tracking</Text>
      </View>

      <Card border style={{ padding: Spacing.lg, gap: Spacing.md, borderColor: theme.border }}>
        <Coffee size={32} color={theme.primary} />
        <Text variant="body" weight="bold">Direct Catalogue Checkout</Text>
        <Text variant="bodySm" color="textSecondary">
          Retail and standard spaza shops do not require operational queue boards. You can check out items directly from the POS Home tab!
        </Text>
      </Card>
    </ScrollView>
  );

  // Selector logic based on business vertical
  const renderContent = () => {
    switch (businessType) {
      case "car wash":
        return renderCarWashBoard();
      case "salon":
        return renderSalonScheduler();
      case "restaurant":
        return renderRestaurantTables();
      default:
        return renderRetailInfo();
    }
  };

  return (
    <View flex bg="background" style={{ paddingTop: insets.top }}>
      {/* Dynamic Header */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        paddingY="md"
        border="bottom"
        style={{ height: 60, borderBottomColor: theme.border }}
      >
        <Text variant="body" weight="bold">Operations Board</Text>
        <TouchableOpacity onPress={handleRefresh} style={{ padding: Spacing.xs }}>
          <RefreshCw size={18} color={theme.text} />
        </TouchableOpacity>
      </View>

      {renderContent()}

      {/* =======================================================
          A. BottomSheet Overlay: Add Vehicle to Queue (Car Wash)
          ======================================================= */}
      <BottomSheet
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        snapPoints={["65%", "90%"]}
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}>
          {/* Header */}
          <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">Add Vehicle to Queue</Text>
              <Text variant="caption" color="textSecondary">Enter vehicle details and service required</Text>
            </View>
            <TouchableOpacity onPress={() => setIsAddModalOpen(false)}>
              <X size={20} color={theme.text} />
            </TouchableOpacity>
          </View>

          {/* Form Fields */}
          <Input 
            label="License Plate"
            placeholder="e.g. GP 452 GP"
            value={vehiclePlate}
            onChangeText={setVehiclePlate}
            autoCapitalize="characters"
          />

          <Input 
            label="Vehicle Model"
            placeholder="e.g. VW Golf or Toyota Hilux"
            value={vehicleModel}
            onChangeText={setVehicleModel}
          />

          {/* Customer Selector Chips */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Attach Customer (Optional)</Text>
            {customers && customers.length > 0 ? (
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: Spacing.xs, paddingVertical: Spacing.xs }}
              >
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setSelectedCustomerId(null)}
                  style={{
                    paddingHorizontal: Spacing.md,
                    paddingVertical: Spacing.sm,
                    borderRadius: Radius.xl,
                    borderWidth: 1.5,
                    borderColor: selectedCustomerId === null ? theme.primary : theme.border,
                    backgroundColor: selectedCustomerId === null ? theme.primaryLight : theme.panel,
                  }}
                >
                  <Text variant="caption" weight="bold" color={selectedCustomerId === null ? "primaryText" : "textSecondary"}>
                    Anonymous Cash Customer
                  </Text>
                </TouchableOpacity>
                {customers.map((cust: any) => {
                  const isSelected = selectedCustomerId === cust._id;
                  return (
                    <TouchableOpacity
                      key={cust._id}
                      activeOpacity={0.8}
                      onPress={() => setSelectedCustomerId(cust._id)}
                      style={{
                        paddingHorizontal: Spacing.md,
                        paddingVertical: Spacing.sm,
                        borderRadius: Radius.xl,
                        borderWidth: 1.5,
                        borderColor: isSelected ? theme.primary : theme.border,
                        backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                      }}
                    >
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                        👤 {cust.name} ({cust.phone || "No Phone"})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <View padding="md" bg="panel" rounded="xl" border style={{ borderColor: theme.border }}>
                <Text variant="caption" color="textMuted">
                  No customers registered in CRM yet. Add them in Home or Customer CRM.
                </Text>
              </View>
            )}
          </View>

          {/* Service Selector Chips */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Select Wash Service</Text>
            {services.length === 0 ? (
              <View padding="md" bg="panel" rounded="xl" border style={{ borderColor: theme.border }}>
                <Text variant="caption" color="warningText" weight="medium">
                  ⚠️ No services are configured inside the catalog. Please seed or add services first!
                </Text>
              </View>
            ) : (
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: Spacing.xs, paddingVertical: Spacing.xs }}
              >
                {services.map((svc: any) => {
                  const isSelected = selectedProductId === svc._id;
                  return (
                    <TouchableOpacity
                      key={svc._id}
                      activeOpacity={0.8}
                      onPress={() => setSelectedProductId(svc._id)}
                      style={{
                        paddingHorizontal: Spacing.md,
                        paddingVertical: Spacing.sm,
                        borderRadius: Radius.xl,
                        borderWidth: 1.5,
                        borderColor: isSelected ? theme.primary : theme.border,
                        backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                      }}
                    >
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                        {svc.name} (R{svc.price})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>

          <Button 
            variant="solid"
            color="primary"
            size="lg"
            label="Add Vehicle to Queue"
            loading={isSubmitting}
            onPress={handleAddVehicle}
            style={{ borderRadius: Radius.xl, marginTop: Spacing.md }}
          />
        </ScrollView>
      </BottomSheet>

      {/* =======================================================
          B. BottomSheet Overlay: Assign Washer & Bay (From Queue -> In Progress)
          ======================================================= */}
      <BottomSheet
        isOpen={isAssignModalOpen}
        onClose={() => setIsAssignModalOpen(false)}
        snapPoints={["65%", "85%"]}
      >
        <View gap="md">
          {/* Header */}
          <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">Assign & Start Wash</Text>
              <Text variant="caption" color="textSecondary">Assign a washer and choose an active wash bay</Text>
            </View>
            <TouchableOpacity onPress={() => setIsAssignModalOpen(false)}>
              <X size={20} color={theme.text} />
            </TouchableOpacity>
          </View>

          {/* Vehicle summary card */}
          {selectedQueueItem && (
            <Card border bg="panel" style={{ padding: Spacing.md, borderColor: theme.border }}>
              <Text variant="body" weight="bold">{selectedQueueItem.vehiclePlate}</Text>
              <Text variant="bodySm" color="textSecondary">{selectedQueueItem.vehicleModel}</Text>
              {selectedQueueItem.customerName ? (
                <Text variant="caption" color="primaryText" weight="medium" style={{ marginTop: 2 }}>
                  👤 Customer: {selectedQueueItem.customerName}
                </Text>
              ) : null}
              <Text variant="caption" weight="bold" color="primaryText" style={{ marginTop: Spacing.xs }}>
                {selectedQueueItem.productName} • R {selectedQueueItem.productPrice.toFixed(2)}
              </Text>
            </Card>
          )}

          {/* Washer Selection */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Assign Washer (Team)</Text>
            {members && members.length > 0 ? (
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false} 
                contentContainerStyle={{ gap: Spacing.sm, paddingVertical: Spacing.xs }}
              >
                {members.map((member: any) => {
                  const isSelected = selectedWasherId === member.userId;
                  return (
                    <TouchableOpacity
                      key={member.memberId}
                      onPress={() => setSelectedWasherId(member.userId)}
                      style={{
                        padding: Spacing.sm,
                        borderRadius: Radius.xl,
                        borderWidth: 1.5,
                        borderColor: isSelected ? theme.primary : theme.border,
                        backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                        alignItems: "center",
                        gap: Spacing.xs,
                        minWidth: 80,
                      }}
                    >
                      <Avatar name={member.name} size="sm" />
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                        {member.firstName}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <Text variant="caption" color="textMuted">No team members available. Go to the Team section in the Drawer to add staff.</Text>
            )}
          </View>

          {/* Wash Bay Selection */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Choose Wash Bay</Text>
            {bays && bays.length > 0 ? (
              <View row gap="xs" style={{ flexWrap: "wrap", marginVertical: Spacing.xs }}>
                {bays.map((bay: any) => {
                  const isSelected = selectedBayId === bay._id;
                  const isOccupied = bay.status === "occupied";
                  return (
                    <TouchableOpacity
                      key={bay._id}
                      onPress={() => setSelectedBayId(bay._id)}
                      style={{
                        paddingHorizontal: Spacing.sm,
                        paddingVertical: Spacing.xs,
                        borderRadius: Radius.lg,
                        borderWidth: 1.5,
                        borderColor: isSelected 
                          ? theme.primary 
                          : (isOccupied ? theme.warning : theme.border),
                        backgroundColor: isSelected 
                          ? theme.primaryLight 
                          : (isOccupied ? theme.warningLight : theme.panel),
                      }}
                    >
                      <Text 
                        variant="caption" 
                        weight="bold" 
                        color={isSelected 
                          ? "primaryText" 
                          : (isOccupied ? "warningText" : "textSecondary")}
                      >
                        {bay.name} {isOccupied ? "(Occupied)" : ""}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <Text variant="caption" color="textMuted">No bays available.</Text>
            )}
          </View>

          <Button 
            variant="solid"
            color="primary"
            size="lg"
            iconLeft={<Play size={18} color="white" />}
            label="Start Wash"
            loading={isSubmitting}
            onPress={handleStartWash}
            style={{ borderRadius: Radius.xl, marginTop: Spacing.md }}
          />
        </View>
      </BottomSheet>

      {/* =======================================================
          C. BottomSheet Overlay: Operational Actions (Completed / Collected transitions - Car Wash)
          ======================================================= */}
      <BottomSheet
        isOpen={isActionModalOpen}
        onClose={() => setIsActionModalOpen(false)}
        snapPoints={["50%", "75%"]}
      >
        <View gap="md">
          {/* Header */}
          <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">Wash Actions</Text>
              <Text variant="caption" color="textSecondary">Transition wash queue state</Text>
            </View>
            <TouchableOpacity onPress={() => setIsActionModalOpen(false)}>
              <X size={20} color={theme.text} />
            </TouchableOpacity>
          </View>

          {/* Vehicle summary card */}
          {selectedQueueItem && (
            <Card border bg="panel" style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.xs }}>
              <Text variant="body" weight="bold">{selectedQueueItem.vehiclePlate}</Text>
              <Text variant="bodySm" color="textSecondary">{selectedQueueItem.vehicleModel}</Text>
              {selectedQueueItem.customerName ? (
                <Text variant="caption" color="primaryText" weight="medium">
                  👤 Customer: {selectedQueueItem.customerName}
                </Text>
              ) : null}
              <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />
              <Text variant="caption" weight="medium" color="textSecondary">
                Service: <Text variant="caption" weight="bold">{selectedQueueItem.productName}</Text>
              </Text>
              <Text variant="caption" weight="medium" color="textSecondary">
                Washer: <Text variant="caption" weight="bold">{selectedQueueItem.washerName}</Text>
              </Text>
              <Text variant="caption" weight="medium" color="textSecondary">
                Bay Assigned: <Text variant="caption" weight="bold">{selectedQueueItem.bayName}</Text>
              </Text>
            </Card>
          )}

          {/* Conditional Action Buttons based on item's current status */}
          {selectedQueueItem && selectedQueueItem.status === "progress" && (
            <View gap="sm" style={{ marginTop: Spacing.md }}>
              <Button 
                variant="solid"
                color="success"
                size="lg"
                iconLeft={<CheckCircle2 size={18} color="white" />}
                label="Mark Wash as Completed"
                loading={isSubmitting}
                onPress={() => handleUpdateStatus("completed")}
                style={{ borderRadius: Radius.xl }}
              />
              
              <Button 
                variant="soft"
                color="primary"
                size="lg"
                label="Revert to Queue"
                loading={isSubmitting}
                onPress={() => handleUpdateStatus("queue")}
                style={{ borderRadius: Radius.xl }}
              />
            </View>
          )}

          {selectedQueueItem && selectedQueueItem.status === "completed" && (
            <View gap="sm" style={{ marginTop: Spacing.md }}>
              <Button 
                variant="solid"
                color="success"
                size="lg"
                iconLeft={<PackageCheck size={18} color="white" />}
                label="Vehicle Collected by Customer"
                loading={isSubmitting}
                onPress={() => handleUpdateStatus("collected")}
                style={{ borderRadius: Radius.xl }}
              />
              
              <Button 
                variant="soft"
                color="primary"
                size="lg"
                label="Revert to In Progress"
                loading={isSubmitting}
                onPress={() => handleUpdateStatus("progress")}
                style={{ borderRadius: Radius.xl }}
              />
            </View>
          )}

          {selectedQueueItem && selectedQueueItem.status === "collected" && (
            <View centered padding="lg">
              <Sparkles size={32} color={theme.textMuted} />
              <Text variant="body" weight="bold" color="textSecondary" style={{ marginTop: Spacing.sm }}>
                Wash Handover Archive
              </Text>
              <Text variant="caption" color="textMuted" style={{ textAlign: "center", marginTop: 2 }}>
                This vehicle has been fully washed, paid for, and collected by the customer.
              </Text>
            </View>
          )}
        </View>
      </BottomSheet>

      {/* =======================================================
          D. BottomSheet Overlay: Quick Book Appointment (Salon)
          ======================================================= */}
      <BottomSheet
        isOpen={isBookModalOpen}
        onClose={() => setIsBookModalOpen(false)}
        snapPoints={["65%", "90%"]}
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}>
          {/* Header */}
          <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">Schedule Salon Appointment</Text>
              <Text variant="caption" color="textSecondary">
                Book slot for {selectedDate.toDateString()} at {selectedHour < 10 ? `0${selectedHour}:00` : `${selectedHour}:00`}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setIsBookModalOpen(false)}>
              <X size={20} color={theme.text} />
            </TouchableOpacity>
          </View>

          {/* Select Customer Chips */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Attach Customer Profile</Text>
            {customers && customers.length > 0 ? (
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: Spacing.xs, paddingVertical: Spacing.xs }}
              >
                {customers.map((cust: any) => {
                  const isSelected = bookingCustomerId === cust._id;
                  return (
                    <TouchableOpacity
                      key={cust._id}
                      activeOpacity={0.8}
                      onPress={() => setBookingCustomerId(cust._id)}
                      style={{
                        paddingHorizontal: Spacing.md,
                        paddingVertical: Spacing.sm,
                        borderRadius: Radius.xl,
                        borderWidth: 1.5,
                        borderColor: isSelected ? theme.primary : theme.border,
                        backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                      }}
                    >
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                        👤 {cust.name} ({cust.phone || "No Phone"})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <View padding="md" bg="panel" rounded="xl" border style={{ borderColor: theme.border }}>
                <Text variant="caption" color="textMuted">
                  No customers registered in CRM yet. Please add a customer first!
                </Text>
              </View>
            )}
          </View>

          {/* Select Salon Service Chips */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Select Styling Service</Text>
            {services.length === 0 ? (
              <View padding="md" bg="panel" rounded="xl" border style={{ borderColor: theme.border }}>
                <Text variant="caption" color="warningText" weight="medium">
                  ⚠️ No styling services configured inside the catalog. Please add some first!
                </Text>
              </View>
            ) : (
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: Spacing.xs, paddingVertical: Spacing.xs }}
              >
                {services.map((svc: any) => {
                  const isSelected = bookingProductId === svc._id;
                  return (
                    <TouchableOpacity
                      key={svc._id}
                      activeOpacity={0.8}
                      onPress={() => setBookingProductId(svc._id)}
                      style={{
                        paddingHorizontal: Spacing.md,
                        paddingVertical: Spacing.sm,
                        borderRadius: Radius.xl,
                        borderWidth: 1.5,
                        borderColor: isSelected ? theme.primary : theme.border,
                        backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                      }}
                    >
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                        {svc.name} (R{svc.price})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* Assign Stylist (Team member list) */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Assign Stylist (Optional)</Text>
            {members && members.length > 0 ? (
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false} 
                contentContainerStyle={{ gap: Spacing.sm, paddingVertical: Spacing.xs }}
              >
                <TouchableOpacity
                  onPress={() => setBookingStylistId(null)}
                  style={{
                    padding: Spacing.sm,
                    borderRadius: Radius.xl,
                    borderWidth: 1.5,
                    borderColor: bookingStylistId === null ? theme.primary : theme.border,
                    backgroundColor: bookingStylistId === null ? theme.primaryLight : theme.panel,
                    alignItems: "center",
                    justifyContent: "center",
                    minWidth: 80,
                  }}
                >
                  <Users size={18} color={bookingStylistId === null ? theme.primary : theme.textSecondary} />
                  <Text variant="caption" weight="bold" color={bookingStylistId === null ? "primaryText" : "textSecondary"} style={{ marginTop: Spacing.xs }}>
                    Unassigned
                  </Text>
                </TouchableOpacity>

                {members.map((member: any) => {
                  const isSelected = bookingStylistId === member.userId;
                  return (
                    <TouchableOpacity
                      key={member.memberId}
                      onPress={() => setBookingStylistId(member.userId)}
                      style={{
                        padding: Spacing.sm,
                        borderRadius: Radius.xl,
                        borderWidth: 1.5,
                        borderColor: isSelected ? theme.primary : theme.border,
                        backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                        alignItems: "center",
                        gap: Spacing.xs,
                        minWidth: 80,
                      }}
                    >
                      <Avatar name={member.name} size="sm" />
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                        {member.firstName}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <Text variant="caption" color="textMuted">No team members available.</Text>
            )}
          </View>

          {/* Booking Duration picker row */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Styling Duration</Text>
            <View row gap="xs">
              {[30, 45, 60, 90].map((dur) => {
                const isSelected = bookingDuration === dur;
                return (
                  <TouchableOpacity
                    key={dur}
                    activeOpacity={0.8}
                    onPress={() => setBookingDuration(dur)}
                    style={{
                      flex: 1,
                      paddingVertical: Spacing.sm,
                      borderRadius: Radius.lg,
                      borderWidth: 1.5,
                      borderColor: isSelected ? theme.primary : theme.border,
                      backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                      alignItems: "center",
                    }}
                  >
                    <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                      {dur} mins
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <Input 
            label="Appointment Notes"
            placeholder="e.g. Needs extra conditioner or requested senior stylist"
            value={bookingNotes}
            onChangeText={setBookingNotes}
            iconLeft={<FileText size={14} color={theme.textMuted} />}
          />

          <Button 
            variant="solid"
            color="primary"
            size="lg"
            label="Create Booking"
            loading={isSubmitting}
            onPress={handleCreateBooking}
            style={{ borderRadius: Radius.xl, marginTop: Spacing.md }}
          />
        </ScrollView>
      </BottomSheet>

      {/* =======================================================
          E. BottomSheet Overlay: Salon Booking Action sheet (Completed / Cancelled checkout)
          ======================================================= */}
      <BottomSheet
        isOpen={isBookingActionOpen}
        onClose={() => setIsBookingActionOpen(false)}
        snapPoints={["60%", "85%"]}
      >
        <View gap="md">
          {/* Header */}
          <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">Appointment Actions</Text>
              <Text variant="caption" color="textSecondary">Manage active stylist booking checkout</Text>
            </View>
            <TouchableOpacity onPress={() => setIsBookingActionOpen(false)}>
              <X size={20} color={theme.text} />
            </TouchableOpacity>
          </View>

          {/* Appointment details summary card */}
          {selectedBooking && (
            <Card border bg="panel" style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.xs }}>
              <View row justify="space-between" align="center">
                <Text variant="body" weight="bold">{selectedBooking.productName}</Text>
                <View bg="primaryLight" rounded="full" paddingX="sm" paddingY="xs">
                  <Text variant="caption" weight="bold" style={{ fontSize: 8, color: theme.primary }}>
                    {selectedBooking.status.toUpperCase()}
                  </Text>
                </View>
              </View>
              <Text variant="bodySm" color="textSecondary">
                Customer: <Text variant="bodySm" weight="bold">{selectedBooking.customerName}</Text> ({selectedBooking.customerPhone || "No Phone"})
              </Text>
              <Text variant="caption" color="textSecondary">
                Stylist: <Text variant="caption" weight="bold">{selectedBooking.stylistName}</Text>
              </Text>
              <Text variant="caption" color="textSecondary">
                Time: <Text variant="caption" weight="bold">{new Date(selectedBooking.bookingTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text> ({selectedBooking.durationMinutes} mins)
              </Text>
              {selectedBooking.notes ? (
                <Text variant="caption" color="textMuted" style={{ fontStyle: "italic", marginTop: 4 }}>
                  Notes: "{selectedBooking.notes}"
                </Text>
              ) : null}
            </Card>
          )}

          {/* Re-assign Stylist area */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Re-assign Stylist</Text>
            {members && members.length > 0 ? (
              <ScrollView 
                horizontal 
                showsHorizontalScrollIndicator={false} 
                contentContainerStyle={{ gap: Spacing.sm, paddingVertical: Spacing.xs }}
              >
                {members.map((member: any) => {
                  const isSelected = selectedBooking?.stylistId === member.userId;
                  return (
                    <TouchableOpacity
                      key={member.memberId}
                      onPress={() => handleAssignStylist(member.userId)}
                      style={{
                        padding: Spacing.sm,
                        borderRadius: Radius.xl,
                        borderWidth: 1.5,
                        borderColor: isSelected ? theme.primary : theme.border,
                        backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                        alignItems: "center",
                        gap: Spacing.xs,
                        minWidth: 80,
                      }}
                    >
                      <Avatar name={member.name} size="sm" />
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                        {member.firstName}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <Text variant="caption" color="textMuted">No team members available.</Text>
            )}
          </View>

          {/* Checkout Appointment Action Buttons */}
          {selectedBooking && selectedBooking.status === "pending" && (
            <View gap="sm" style={{ marginTop: Spacing.md }}>
              <Button 
                variant="solid"
                color="success"
                size="lg"
                iconLeft={<CheckCircle2 size={18} color="white" />}
                label="Mark Appointment as Completed"
                loading={isSubmitting}
                onPress={() => handleUpdateBookingStatus("completed")}
                style={{ borderRadius: Radius.xl }}
              />
              
              <Button 
                variant="soft"
                color="error"
                size="lg"
                iconLeft={<X size={18} color={theme.error} />}
                label="Cancel Appointment"
                loading={isSubmitting}
                onPress={() => handleUpdateBookingStatus("cancelled")}
                style={{ borderRadius: Radius.xl }}
              />
            </View>
          )}

          {selectedBooking && selectedBooking.status !== "pending" && (
            <View centered padding="lg">
              <Sparkles size={32} color={theme.textMuted} />
              <Text variant="body" weight="bold" color="textSecondary" style={{ marginTop: Spacing.sm }}>
                Historical Appointment Details
              </Text>
              <Text variant="caption" color="textMuted" style={{ textAlign: "center", marginTop: 2 }}>
                This appointment is currently archived with status: {selectedBooking.status}.
              </Text>
            </View>
          )}
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  kanbanColumn: {
    width: 290,
    height: "98%",
    maxHeight: "98%",
  },
  dashedSlot: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: Radius.xl,
    padding: Spacing.md,
    gap: Spacing.xs,
    minHeight: 60,
  },
});
