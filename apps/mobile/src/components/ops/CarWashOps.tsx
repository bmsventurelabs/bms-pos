import React, { useState, useEffect, useMemo, forwardRef, useImperativeHandle } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, TextInput, Modal, KeyboardAvoidingView, Platform } from "react-native";
import { Users, User, Layers, Car, Plus, Play, CheckCircle2, PackageCheck, X, Sparkles, Clock, Search, Check, Phone, ShoppingCart } from "lucide-react-native";
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Avatar } from "@/components/ui/Avatar";
import { StepProgress } from "@/components/ui/StepProgress";
import { formatPhoneNumber, formatCurrency } from "@/lib/formatters";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useToast } from "@/components/ui/Toast";
import { useOrganization } from "@/context/OrganizationContext";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import { normalizeLicensePlate, formatLicensePlateForDisplay } from "../../../../../convex/licensePlate";
import { setCachedData } from "@/lib/storage";
import { ProductCatalogSelector } from "@/components/ProductCatalogSelector";
import { RegisterCustomerModal } from "@/components/RegisterCustomerModal";
import { getOrderAge } from "./opsHelpers";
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

const formatLicensePlate = (text: string): string => {
  return normalizeLicensePlate(text);
};

const capitalizeWords = (str: string): string => {
  return str.split(" ").map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
};

export interface CheckoutConfig {
  cart: any[];
  total: number;
  customerId?: string;
  orderId?: string;
  step: 0 | 1 | 2 | 3;
  onComplete: (orderId?: string) => void;
}

const renderKanbanColumn = (title: string, items: any[], status: string, icon: React.ReactNode, theme: any, isDark: boolean, ordersList: any[] | undefined, onCardPress: (item: any) => void, isTablet?: boolean) => {
  let columnBg = isDark ? "#334155" : "#E5E7EB";
  const emptyTextColor = "white";

  if (status === "queue") { 
    columnBg = isDark ? "#1E293B" : "#64748B"; 
  }
  else if (status === "progress") { 
    columnBg = isDark ? "#1E1B4B" : "#6366F1"; 
  }
  else if (status === "completed") { 
    columnBg = isDark ? "#451A03" : "#D97706"; 
  }
  else if (status === "collected") { 
    columnBg = isDark ? "#064E3B" : "#059669"; 
  }

  return (
    <View bg="panel" rounded="2xl" padding="sm" style={[styles.kanbanColumn, isTablet && { width: undefined, flex: 1 }, { backgroundColor: columnBg }]}>
      <View row align="center" justify="space-between" style={{ paddingHorizontal: Spacing.xs, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: Spacing.md }}>
        <View row align="center" gap="xs">
          {icon}
          <Text variant="bodySm" weight="bold" style={{ color: "white" }}>{title}</Text>
        </View>
        <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: "#000000" }}>
          <Text variant="caption" weight="bold" style={{ fontSize: 9, color: "white" }}>{items.length}</Text>
        </View>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }} style={{ flex: 1 }}>
        {items.length === 0 ? (
          <View centered style={{ paddingVertical: Spacing.xl * 1.5, opacity: 0.5 }}>
            <Text variant="caption" style={{ color: emptyTextColor }}>No vehicles in this lane</Text>
          </View>
        ) : items.map((item) => {
          const isActive = status === "progress";
          const associatedOrder = ordersList?.find(o => o._id === item.orderId);
          const isPaid = associatedOrder ? associatedOrder.status === "paid" : false;

          return (
            <TouchableOpacity key={item._id} activeOpacity={0.85} onPress={() => onCardPress(item)}>
              <Card shadow="sm" border style={{ padding: Spacing.md, borderRadius: Radius.xl, borderColor: theme.border, backgroundColor: theme.surface, gap: Spacing.xs }}>
                {/* Top line: Model badge and Age */}
                <View row align="center" justify="space-between">
                  <View rounded="md" paddingX="sm" paddingY="xs" style={{ backgroundColor: theme.primaryLight, borderWidth: 1, borderColor: theme.primary }}>
                    <Text variant="caption" weight="bold" style={{ fontSize: 8, color: theme.primaryText }}>
                      {item.vehicleModel}
                    </Text>
                  </View>
                  <Text variant="caption" color="textMuted" style={{ fontSize: 9, fontWeight: "600" }}>
                    AGE: {getOrderAge(item.localCreatedAt || item._creationTime).toUpperCase()}
                  </Text>
                </View>

                {/* Middle block: Plate, Customer, Service, Washer/Bay tags */}
                <View style={{ marginVertical: 2 }}>
                  <View row justify="space-between" align="center" style={{ marginBottom: 4 }}>
                    <Text variant="bodySm" weight="bold">{formatLicensePlateForDisplay(item.vehiclePlate)}</Text>
                    {isActive && <View rounded="full" style={{ width: 8, height: 8, backgroundColor: theme.primary }} />}
                  </View>
                  
                  {item.customerName ? (
                    <Text variant="caption" color="textSecondary" weight="medium" style={{ marginBottom: 2 }}>
                      {item.customerName}
                    </Text>
                  ) : null}

                  <View style={{ marginTop: 2, gap: 1 }}>
                    <Text variant="caption" color="textSecondary" numberOfLines={1}>
                      {item.productName}
                    </Text>
                  </View>

                  {(item.washerName !== "Unassigned" || item.bayName !== "Unassigned") && (
                    <View row gap="xs" style={{ marginTop: 4, flexWrap: "wrap" }}>
                      {item.washerName !== "Unassigned" && (
                        <View bg="panel" rounded="md" paddingX="sm" paddingY="xs" style={{ borderWidth: 1, borderColor: theme.border }}>
                          <Text variant="caption" color="textSecondary" style={{ fontSize: 8, fontWeight: "bold" }}>
                            WASHER: {item.washerName.toUpperCase()}
                          </Text>
                        </View>
                      )}
                      {item.bayName !== "Unassigned" && (
                        <View bg="panel" rounded="md" paddingX="sm" paddingY="xs" style={{ borderWidth: 1, borderColor: theme.border }}>
                          <Text variant="caption" color="textSecondary" style={{ fontSize: 8, fontWeight: "bold" }}>
                            BAY: {item.bayName.toUpperCase()}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}
                </View>

                {/* Divider */}
                <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 2 }} />

                {/* Bottom line: Price/Total and Paid/Unpaid status badge */}
                <View row align="center" justify="space-between">
                  <Text variant="bodySm" weight="bold" color="primaryText">
                    {formatCurrency(item.productPrice)}
                  </Text>
                  <View rounded="md" paddingX="sm" paddingY="xs" style={{ backgroundColor: isPaid ? theme.successLight : theme.warningLight, borderWidth: 1, borderColor: isPaid ? theme.success : theme.warning }}>
                    <Text variant="caption" weight="bold" style={{ fontSize: 8, color: isPaid ? theme.successText : theme.warningText }}>
                      {isPaid ? "PAID" : "UNPAID"}
                    </Text>
                  </View>
                </View>
              </Card>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

const CarWashOps = forwardRef<{ openAddVehicle: () => void }, { onCheckout: (config: CheckoutConfig) => void }>(
  ({ onCheckout }, ref) => {
    const theme = useThemeColors();
    const { isDark } = useTheme();
    const { showToast } = useToast();
    const { activeOrg, activeOrgId } = useOrganization();
    const { isOnline } = useConnection();
    const { addOfflineOpToQueue, addOfflineOrderToQueue } = useSync();
    const isTablet = useIsTablet();

    const { data: queueItems } = useOfflineQuery<any[]>(api.carWash.listQueue, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:carwash_queue:${activeOrgId}`);
    const { data: bays } = useOfflineQuery<any[]>(api.carWash.listBays, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:carwash_bays:${activeOrgId}`);
    const { data: members } = useOfflineQuery<any[]>(api.organisations.listMembers, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:members:${activeOrgId}`);
    const { data: productsList } = useOfflineQuery<any[]>(api.products.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:products:${activeOrgId}`);
    const { data: customers } = useOfflineQuery<any[]>(api.customers.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:customers:${activeOrgId}`);
    const { data: ordersList } = useOfflineQuery<any[]>(api.orders.list, activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any, `cache:orders:${activeOrgId}`);

    const { mutate: createCustomer } = useOfflineMutation(api.customers.create, {
      offlineOp: { type: "customer_create", mutationName: "api.customers.create" },
      onOfflineQueue: async (args) => {
        const currentCustomers = customers || [];
        const localCustomer = { _id: args.tempCustomerId || `offline_cust_${Date.now()}`, _creationTime: Date.now(), organisationId: activeOrgId as string, name: args.name, phone: args.phone, loyaltyPoints: 0, loyaltyStamps: 0, cashbackBalance: 0, creditLimit: 0, creditBalance: 0 };
        await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);
      }
    });
    const { mutate: updateCustomer } = useOfflineMutation(api.customers.update, {
      offlineOp: { type: "customer_update", mutationName: "api.customers.update" },
      onOfflineQueue: async (args) => {
        const currentCustomers = customers || [];
        const updatedCustomers = currentCustomers.map(c => c._id === args.customerId ? { ...c, vehicles: args.vehicles } : c);
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
      }
    });
    const { mutate: addQueueItem } = useOfflineMutation(api.carWash.addQueueItem, {
      offlineOp: { type: "car_wash_add", mutationName: "api.carWash.addQueueItem" },
      onOfflineQueue: async (args) => {
        const currentQueue = queueItems || [];
        const localItem = { _id: `offline_vehicle_${Date.now()}`, organisationId: activeOrgId, vehiclePlate: args.vehiclePlate.trim().toUpperCase(), vehicleModel: args.vehicleModel.trim(), productId: args.productId, customerId: args.customerId || undefined, status: "queue", productName: productsList?.find((p: any) => p._id === args.productId)?.name || "Wash Service", productPrice: productsList?.find((p: any) => p._id === args.productId)?.price || 0, customerName: customers?.find((c: any) => c._id === args.customerId)?.name || undefined, washerName: "Unassigned", bayName: "Unassigned", localCreatedAt: Date.now() };
        await setCachedData(`cache:carwash_queue:${activeOrgId}`, [...currentQueue, localItem]);
      }
    });
    const { mutate: assignWasherAndBay } = useOfflineMutation(api.carWash.assignWasherAndBay, {
      offlineOp: { type: "car_wash_assign", mutationName: "api.carWash.assignWasherAndBay" },
      onOfflineQueue: async (args) => {
        const currentQueue = queueItems || [];
        const washerUser = members?.find((m: any) => m.userId === args.washerId);
        const bayItem = bays?.find((b: any) => b._id === args.bayId);
        const updatedQueue = currentQueue.map((item: any) => item._id === args.queueItemId ? { ...item, status: "progress", washerId: args.washerId, bayId: args.bayId, washerName: washerUser ? (washerUser.name || `${washerUser.firstName || ""} ${washerUser.lastName || ""}`.trim()) : "Washer", bayName: bayItem?.name || "Bay" } : item);
        await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);
        const currentBays = bays || [];
        const updatedBays = currentBays.map((b: any) => b._id === args.bayId ? { ...b, status: "occupied" } : b);
        await setCachedData(`cache:carwash_bays:${activeOrgId}`, updatedBays);
      }
    });
    const { mutate: updateStatus } = useOfflineMutation(api.carWash.updateStatus, {
      offlineOp: { type: "car_wash_status", mutationName: "api.carWash.updateStatus" },
      onOfflineQueue: async (args) => {
        const currentQueue = queueItems || [];
        const targetItem = currentQueue.find((item: any) => item._id === args.queueItemId);
        const updatedQueue = currentQueue.map((item: any) => item._id === args.queueItemId ? { ...item, status: args.status } : item);
        await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);
        if (targetItem && targetItem.status === "progress" && args.status !== "progress" && targetItem.bayId) {
          const currentBays = bays || [];
          await setCachedData(`cache:carwash_bays:${activeOrgId}`, currentBays.map((b: any) => b._id === targetItem.bayId ? { ...b, status: "free" } : b));
        }
        if (args.status === "progress" && targetItem?.bayId) {
          const currentBays = bays || [];
          await setCachedData(`cache:carwash_bays:${activeOrgId}`, currentBays.map((b: any) => b._id === targetItem.bayId ? { ...b, status: "occupied" } : b));
        }
      }
    });
    const { mutate: seedBays } = useOfflineMutation(api.carWash.seedBays);
    const createOrder = useMutation(api.orders.create);

    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
    const [isActionModalOpen, setIsActionModalOpen] = useState(false);
    const [selectedQueueItem, setSelectedQueueItem] = useState<any>(null);

    const [addStep, setAddStep] = useState<1 | 2 | 3>(1);
    const [customerSearchQuery, setCustomerSearchQuery] = useState("");
    const [vehicleSearchQuery, setVehicleSearchQuery] = useState("");

    const [isRegisteringCustomer, setIsRegisteringCustomer] = useState(false);
    const [isRegisteringVehicle, setIsRegisteringVehicle] = useState(false);
    const [vehiclePlateInput, setVehiclePlateInput] = useState("");
    const [vehicleModelInput, setVehicleModelInput] = useState("");
    const [isSavingCustomer, setIsSavingCustomer] = useState(false);

    const [vehiclePlate, setVehiclePlate] = useState("");
    const [vehicleModel, setVehicleModel] = useState("");
    const [carWashSelectedItems, setCarWashSelectedItems] = useState<any[]>([]);
    const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

    const [selectedWasherId, setSelectedWasherId] = useState<string | null>(null);
    const [selectedBayId, setSelectedBayId] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const matchedVehicle = useQuery(api.carWash.lookupVehicle, activeOrgId && vehiclePlate.trim().length >= 3 ? { organisationId: activeOrgId as any, vehiclePlate: vehiclePlate.trim() } : "skip" as any);

    const [lastLookedUpPlate, setLastLookedUpPlate] = useState("");

    useEffect(() => {
      const plateUpper = vehiclePlate.trim().toUpperCase();
      if (matchedVehicle && plateUpper !== lastLookedUpPlate) {
        setLastLookedUpPlate(plateUpper);
        if (matchedVehicle.vehicleModel) setVehicleModel(matchedVehicle.vehicleModel);
        if (matchedVehicle.customerId) {
          setSelectedCustomerId(matchedVehicle.customerId);
          showToast("Returning vehicle recognized! Prefilled model & customer details.", "success");
        } else showToast("Returning vehicle recognized! Prefilled model details.", "success");
      }
    }, [matchedVehicle, vehiclePlate]);

    useEffect(() => {
      if (vehiclePlate.trim().length === 0) { setLastLookedUpPlate(""); setVehicleModel(""); setSelectedCustomerId(null); }
    }, [vehiclePlate]);

    useEffect(() => {
      if (activeOrgId && bays && bays.length === 0) {
        const triggerSeed = async () => {
          try {
            if (!isOnline) {
              const defaultBays = [
                { _id: `local_bay_1_${activeOrgId}`, organisationId: activeOrgId, name: "Bay 1", status: "free" },
                { _id: `local_bay_2_${activeOrgId}`, organisationId: activeOrgId, name: "Bay 2", status: "free" },
                { _id: `local_bay_3_${activeOrgId}`, organisationId: activeOrgId, name: "Bay 3", status: "free" },
              ];
              await setCachedData(`cache:carwash_bays:${activeOrgId}`, defaultBays);
              showToast("Initialized standard wash bays locally (operating offline) 🏁", "success");
              return;
            }
            await seedBays({ organisationId: activeOrgId as any });
            showToast("Initialized standard wash bays", "success");
          } catch (err: any) { console.warn("Failed to auto-seed bays:", err); }
        };
        triggerSeed();
      }
    }, [activeOrgId, bays, isOnline]);

    const queueList = queueItems?.filter(item => item.status === "queue") || [];
    const progressList = queueItems?.filter(item => item.status === "progress") || [];
    const completedList = queueItems?.filter(item => item.status === "completed") || [];
    const collectedList = queueItems?.filter(item => item.status === "collected") || [];

    const handleOpenAddVehicle = () => {
      setAddStep(1); setCustomerSearchQuery(""); setVehicleSearchQuery(""); setIsRegisteringCustomer(false); setIsRegisteringVehicle(false);
      setVehiclePlateInput(""); setVehicleModelInput(""); setVehiclePlate(""); setVehicleModel(""); setCarWashSelectedItems([]);
      setSelectedCustomerId(null); setLastLookedUpPlate(""); setIsAddModalOpen(true);
    };

    useImperativeHandle(ref, () => ({ openAddVehicle: handleOpenAddVehicle }));

    const handleCardPress = (item: any) => {
      setSelectedQueueItem(item);
      if (item.status === "queue") { setSelectedWasherId(item.washerId || null); setSelectedBayId(item.bayId || null); setIsAssignModalOpen(true); }
      else { setIsActionModalOpen(true); }
    };

    const handleAddVehicle = async () => {
      if (!activeOrgId) return;
      const formattedPlate = formatLicensePlate(vehiclePlate);
      if (!formattedPlate) { showToast("License plate is required", "error"); return; }
      if (!capitalizeWords(vehicleModel.trim())) { showToast("Vehicle model is required", "error"); return; }
      if (carWashSelectedItems.length === 0) { showToast("Please select at least one wash service", "error"); return; }

      const primaryItem = carWashSelectedItems[0];
      const itemsList = carWashSelectedItems.map(item => ({
        productId: item.product._id,
        name: item.product.name,
        qty: item.qty,
        price: item.pricePaid,
        cost: item.product.cost,
        selectedAddons: item.selectedAddons.length > 0 ? item.selectedAddons : undefined,
      }));

      const productName = itemsList
        .map(it => {
          const addonStr = it.selectedAddons && it.selectedAddons.length > 0
            ? `(${it.selectedAddons.join(", ")}) `
            : "";
          return `${it.qty > 1 ? `${it.qty}x ` : ""}${addonStr}${it.name}`;
        })
        .join(", ");
      const productPrice = itemsList.reduce((sum, it) => sum + (it.price * it.qty), 0);

      setIsSubmitting(true);
      try {
        const tempId = `offline_vehicle_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
        const resolvedCustomerId = selectedCustomerId === "anonymous" ? undefined : (selectedCustomerId as any || undefined);
        const payload = {
          organisationId: activeOrgId as any,
          vehiclePlate: formattedPlate,
          vehicleModel: capitalizeWords(vehicleModel.trim()),
          productId: primaryItem.product._id as any,
          customerId: resolvedCustomerId,
          tempId,
          items: itemsList
        };

        if (!isOnline) {
          await addOfflineOpToQueue("car_wash_add", "api.carWash.addQueueItem", payload);
          const currentQueue = queueItems || [];
          const localItem = {
            _id: tempId,
            organisationId: activeOrgId,
            vehiclePlate: formattedPlate,
            vehicleModel: capitalizeWords(vehicleModel.trim()),
            productId: primaryItem.product._id,
            customerId: resolvedCustomerId,
            status: "queue",
            productName,
            productPrice,
            items: itemsList,
            customerName: resolvedCustomerId ? customers?.find(c => c._id === resolvedCustomerId)?.name : undefined,
            washerName: "Unassigned",
            bayName: "Unassigned",
            localCreatedAt: Date.now()
          };
          await setCachedData(`cache:carwash_queue:${activeOrgId}`, [...currentQueue, localItem]);
          showToast("Vehicle added to queue locally (operating offline) 🚗", "success");
          setIsAddModalOpen(false); setVehiclePlate(""); setVehicleModel(""); setCarWashSelectedItems([]); setSelectedCustomerId(null);
          return;
        }
        await addQueueItem(payload);
        showToast("Vehicle added to queue", "success");
        setIsAddModalOpen(false); setVehiclePlate(""); setVehicleModel(""); setCarWashSelectedItems([]); setSelectedCustomerId(null);
      } catch (err: any) { showToast(err.message || "Failed to add vehicle", "error"); }
      finally { setIsSubmitting(false); }
    };

    const handleStartWash = async () => {
      if (!activeOrgId || !selectedQueueItem) return;
      if (!selectedWasherId) { showToast("Please assign a washer", "error"); return; }
      if (!selectedBayId) { showToast("Please select a wash bay", "error"); return; }
      setIsSubmitting(true);
      try {
        const payload = { organisationId: activeOrgId as any, queueItemId: selectedQueueItem._id as any, washerId: selectedWasherId as any, bayId: selectedBayId as any };
        if (!isOnline) {
          await addOfflineOpToQueue("car_wash_assign", "api.carWash.assignWasherAndBay", payload);
          const currentQueue = queueItems || [];
          const washerUser = members?.find(m => m.userId === selectedWasherId);
          const bayItem = bays?.find(b => b._id === selectedBayId);
          const updatedQueue = currentQueue.map(item => item._id === selectedQueueItem._id ? { ...item, status: "progress", washerId: selectedWasherId, bayId: selectedBayId, washerName: washerUser ? (washerUser.name || `${washerUser.firstName || ""} ${washerUser.lastName || ""}`.trim()) : "Washer", bayName: bayItem?.name || "Bay" } : item);
          await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);
          const currentBays = bays || [];
          await setCachedData(`cache:carwash_bays:${activeOrgId}`, currentBays.map(b => b._id === selectedBayId ? { ...b, status: "occupied" } : b));
          showToast("Wash started locally (operating offline) ⚡", "success");
          setIsAssignModalOpen(false); setSelectedQueueItem(null); setSelectedWasherId(null); setSelectedBayId(null);
          return;
        }
        await assignWasherAndBay(payload);
        showToast("Wash started in assigned bay", "success");
        setIsAssignModalOpen(false); setSelectedQueueItem(null); setSelectedWasherId(null); setSelectedBayId(null);
      } catch (err: any) { showToast(err.message || "Failed to start wash", "error"); }
      finally { setIsSubmitting(false); }
    };

    const handleUpdateStatus = async (newStatus: "queue" | "progress" | "completed" | "collected") => {
      if (!activeOrgId || !selectedQueueItem) return;
      setIsSubmitting(true);
      try {
        const payload = { organisationId: activeOrgId as any, queueItemId: selectedQueueItem._id as any, status: newStatus };
        if (!isOnline) {
          await addOfflineOpToQueue("car_wash_status", "api.carWash.updateStatus", payload);
          const currentQueue = queueItems || [];
          const updatedQueue = currentQueue.map(item => item._id === selectedQueueItem._id ? { ...item, status: newStatus } : item);
          await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);
          if (selectedQueueItem.status === "progress" && newStatus !== "progress" && selectedQueueItem.bayId) {
            const currentBays = bays || [];
            await setCachedData(`cache:carwash_bays:${activeOrgId}`, currentBays.map(b => b._id === selectedQueueItem.bayId ? { ...b, status: "free" } : b));
          }
          if (newStatus === "progress" && selectedQueueItem.bayId) {
            const currentBays = bays || [];
            await setCachedData(`cache:carwash_bays:${activeOrgId}`, currentBays.map(b => b._id === selectedQueueItem.bayId ? { ...b, status: "occupied" } : b));
          }
          showToast(newStatus === "completed" ? "Wash marked as completed locally 🏁" : newStatus === "collected" ? "Vehicle marked as collected locally 👋" : newStatus === "progress" ? "Vehicle marked in progress locally ⚡" : "Vehicle reverted to queue locally ⏳", "success");
          setIsActionModalOpen(false); setSelectedQueueItem(null);
          return;
        }
        await updateStatus(payload);
        showToast(newStatus === "completed" ? "Wash marked as completed" : newStatus === "collected" ? "Vehicle collected by customer" : newStatus === "progress" ? "Vehicle reverted to progress status" : "Vehicle reverted back to queue", "success");
        setIsActionModalOpen(false); setSelectedQueueItem(null);
      } catch (err: any) { showToast(err.message || "Failed to update status", "error"); }
      finally { setIsSubmitting(false); }
    };

    const handleStartPaymentForCarWash = (item: any) => {
      if (!activeOrgId || !item) return;
      const existingOrderId = item.orderId || undefined;
      const cartItems = item.items ? item.items.map((it: any) => ({
        product: { _id: it.productId, name: it.name, price: it.price },
        qty: it.qty,
        selectedAddons: it.selectedAddons || [],
        pricePaid: it.price,
      })) : [{ product: { _id: item.productId, name: item.productName, price: item.productPrice }, qty: 1, selectedAddons: [], pricePaid: item.productPrice }];

      onCheckout({
        cart: cartItems,
        total: item.productPrice,
        customerId: item.customerId || undefined,
        orderId: existingOrderId,
        step: 2,
        onComplete: async (orderId?: string) => {
          if (!isOnline) {
            await addOfflineOpToQueue("car_wash_status", "api.carWash.updateStatus", { organisationId: activeOrgId as any, queueItemId: item._id, status: "collected", orderId });
            const currentQueue = queueItems || [];
            await setCachedData(`cache:carwash_queue:${activeOrgId}`, currentQueue.map((q: any) => q._id === item._id ? { ...q, status: "collected", orderId } : q));
          } else {
            await updateStatus({ organisationId: activeOrgId as any, queueItemId: item._id, status: "collected", orderId });
          }
          showToast("Vehicle wash finalized & paid successfully! 🏁", "success");
        },
      });
      setIsActionModalOpen(false);
    };

    const handleCollectWithoutPaymentForCarWash = async (item: any) => {
      if (!activeOrgId || !item) return;
      setIsSubmitting(true);
      try {
        const orderItems = item.items ? item.items.map((it: any) => ({
          productId: it.productId,
          name: it.name,
          qty: it.qty,
          price: it.price,
          selectedAddons: it.selectedAddons || [],
          staffId: item.washerId || undefined,
        })) : [{ productId: item.productId, name: item.productName, qty: 1, price: item.productPrice, staffId: item.washerId || undefined }];

        const orderPayload = { organisationId: activeOrgId as any, customerId: item.customerId || undefined, items: orderItems, subtotal: item.productPrice, discount: 0, total: item.productPrice, paymentMethod: "cash" as const, amountPaid: 0, changeGiven: 0, status: "open" as const, localCreatedAt: Date.now() };
        let orderId = "";
        if (!isOnline) {
          orderId = await addOfflineOrderToQueue(orderPayload);
          const localOrder = { _id: orderId, organisationId: activeOrgId, customerId: item.customerId, cashierId: "offline", items: orderItems, subtotal: item.productPrice, discount: 0, total: item.productPrice, paymentMethod: "cash", amountPaid: 0, changeGiven: 0, status: "open", localCreatedAt: Date.now() };
          const currentOrders = ordersList || [];
          await setCachedData(`cache:orders:${activeOrgId}`, [localOrder, ...currentOrders]);
        } else {
          orderId = await createOrder(orderPayload);
        }
        if (!isOnline) {
          await addOfflineOpToQueue("car_wash_status", "api.carWash.updateStatus", { organisationId: activeOrgId as any, queueItemId: item._id, status: "collected", orderId });
          const currentQueue = queueItems || [];
          await setCachedData(`cache:carwash_queue:${activeOrgId}`, currentQueue.map((q: any) => q._id === item._id ? { ...q, status: "collected", orderId } : q));
        } else {
          await updateStatus({ organisationId: activeOrgId as any, queueItemId: item._id, status: "collected", orderId });
        }
        showToast("Vehicle wash marked as collected without payment 👋", "success");
        setIsActionModalOpen(false);
      } catch (err: any) { showToast(err.message || "Failed to finalize wash", "error"); }
      finally { setIsSubmitting(false); }
    };

    if (queueItems === undefined || bays === undefined) {
      return (<View centered flex style={{ padding: Spacing.xl }}><ActivityIndicator size="large" color={theme.primary} /><Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>Loading car wash boards...</Text></View>);
    }

    return (
      <View flex style={{ height: "100%" }}>
        {isTablet ? (
          <View row style={{ flex: 1, padding: Spacing.md, gap: Spacing.md }}>
            {renderKanbanColumn("In Queue", queueList, "queue", <Clock size={14} color="white" />, theme, isDark, ordersList, handleCardPress, isTablet)}
            {renderKanbanColumn("In Progress", progressList, "progress", <Layers size={14} color="white" />, theme, isDark, ordersList, handleCardPress, isTablet)}
            {renderKanbanColumn("Completed", completedList, "completed", <CheckCircle2 size={14} color="white" />, theme, isDark, ordersList, handleCardPress, isTablet)}
            {renderKanbanColumn("Collected", collectedList, "collected", <PackageCheck size={14} color="white" />, theme, isDark, ordersList, handleCardPress, isTablet)}
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }} style={{ flex: 1 }}>
            {renderKanbanColumn("In Queue", queueList, "queue", <Clock size={14} color="white" />, theme, isDark, ordersList, handleCardPress, isTablet)}
            {renderKanbanColumn("In Progress", progressList, "progress", <Layers size={14} color="white" />, theme, isDark, ordersList, handleCardPress, isTablet)}
            {renderKanbanColumn("Completed", completedList, "completed", <CheckCircle2 size={14} color="white" />, theme, isDark, ordersList, handleCardPress, isTablet)}
            {renderKanbanColumn("Collected", collectedList, "collected", <PackageCheck size={14} color="white" />, theme, isDark, ordersList, handleCardPress, isTablet)}
          </ScrollView>
        )}

        {/* Add Vehicle Modal */}
        <Modal
          visible={isAddModalOpen}
          animationType="slide"
          transparent={false}
          presentationStyle="pageSheet"
          onRequestClose={() => setIsAddModalOpen(false)}
        >
          <View flex style={{ backgroundColor: theme.background }}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
              <View flex style={{ minHeight: 400 }}>
                {/* Progress Bar at the top alone inside a grey div with top roundness */}
                <View style={{ backgroundColor: theme.panel, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: theme.border }}>
                  <StepProgress
                    steps={["Customer", "Vehicle", "Service"]}
                    currentStep={addStep - 1}
                  />
                </View>

                {/* Modal content body padded */}
                <View flex style={{ padding: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.xl }}>
                  <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingTop: Spacing.sm }} style={{ flex: 1 }}>
                    {addStep === 1 && (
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
                        <TouchableOpacity activeOpacity={0.8} onPress={() => { setSelectedCustomerId("anonymous"); showToast("Guest Customer selected", "info"); }}
                          style={{ padding: Spacing.md, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: selectedCustomerId === "anonymous" ? theme.primary : theme.border, backgroundColor: selectedCustomerId === "anonymous" ? theme.primaryLight : theme.panel, flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
                          <Users size={16} color={selectedCustomerId === "anonymous" ? theme.primary : theme.textSecondary} />
                           <Text variant="bodySm" weight="bold" color={selectedCustomerId === "anonymous" ? "primaryText" : "textSecondary"}>Guest Customer</Text>
                        </TouchableOpacity>
                        <View gap="xs">
                          <Text variant="caption" weight="bold" color="textSecondary">Registered Customers:</Text>
                          {customers === undefined ? <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: Spacing.lg }} /> : (() => {
                             const filtered = customers?.filter(c => c.name.toLowerCase().includes(customerSearchQuery.toLowerCase()) || matchesPhoneQuery(c.phone, customerSearchQuery)) || [];
                            if (filtered.length === 0) return <View padding="md" bg="panel" rounded="xl" style={{ alignItems: "center" }}><Text variant="caption" color="textMuted">No customers registered yet</Text></View>;
                            return <View gap="xs">{filtered.slice(0, 5).map((cust: any) => {
                              const isSelected = selectedCustomerId === cust._id;
                              return (<TouchableOpacity key={cust._id} activeOpacity={0.8} onPress={() => { setSelectedCustomerId(cust._id); const v = cust.vehicles || []; if (v.length > 0) { setVehiclePlate(v[0].plate); setVehicleModel(v[0].model); } else { setVehiclePlate(""); setVehicleModel(""); } }}
                                style={{ padding: Spacing.md, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryLight : theme.surface, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                <View row align="center" gap="sm"><Avatar name={cust.name} size="sm" /><View><Text variant="bodySm" weight="bold">{cust.name}</Text>{cust.phone ? <Text variant="caption" color="textSecondary">{formatPhoneNumber(cust.phone)}</Text> : null}</View></View>
                                {isSelected && <Check size={16} color={theme.primary} />}
                              </TouchableOpacity>);
                            })}</View>;
                          })()}
                        </View>
                      </View>
                    )}
                    {addStep === 2 && (
                      <View gap="md">
                        <View row align="center" gap="sm">
                          <View row align="center" bg="panel" rounded="2xl" paddingX="md" style={{ flex: 1, height: 48, borderWidth: 1, borderColor: theme.border }}>
                            <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
                            <TextInput placeholder="Search vehicle plate or model..." placeholderTextColor={theme.textMuted} value={vehicleSearchQuery} onChangeText={setVehicleSearchQuery} style={{ flex: 1, color: theme.text, fontSize: 14 }} />
                            {vehicleSearchQuery ? <TouchableOpacity onPress={() => setCustomerSearchQuery("")}><X size={16} color={theme.textMuted} /></TouchableOpacity> : null}
                          </View>
                          <TouchableOpacity activeOpacity={0.7} onPress={() => { setVehiclePlateInput(""); setVehicleModelInput(""); setIsRegisteringVehicle(true); }} style={{ width: 48, height: 48, borderRadius: Radius.xl, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" }}>
                            <Plus size={20} color="white" />
                          </TouchableOpacity>
                        </View>
                        {vehiclePlate ? (<Card border bg="successLight" style={{ padding: Spacing.md, borderColor: theme.success, gap: 2 }}><Text variant="caption" weight="bold" color="successText">Selected Vehicle:</Text><Text variant="bodySm" weight="bold">{formatLicensePlateForDisplay(vehiclePlate)}</Text><Text variant="caption" color="textSecondary">{vehicleModel}</Text></Card>) : null}
                        <View gap="xs">
                          <Text variant="caption" weight="bold" color="textSecondary">Available Vehicles:</Text>
                          {(() => {
                            const selectedCustObj = selectedCustomerId && selectedCustomerId !== "anonymous" ? customers?.find(c => c._id === selectedCustomerId) : null;
                            const linkedVehicles = selectedCustObj?.vehicles || [];
                            const filtered = linkedVehicles.filter((v: any) => v.plate.toLowerCase().includes(vehicleSearchQuery.toLowerCase()) || v.model.toLowerCase().includes(vehicleSearchQuery.toLowerCase()));
                            if (filtered.length === 0) return <View padding="md" bg="panel" rounded="xl" style={{ alignItems: "center", gap: 4 }}><Car size={24} color={theme.textMuted} /><Text variant="caption" color="textMuted">No linked vehicles found</Text><Text variant="caption" color="textMuted" style={{ fontSize: 9, textAlign: "center" }}>Click the &apos;+&apos; button next to search to add a vehicle to this customer profile.</Text></View>;
                            return <View gap="xs">{filtered.map((v: any, index: number) => {
                              const isSelected = vehiclePlate.toUpperCase() === v.plate.toUpperCase();
                              return (<TouchableOpacity key={index} activeOpacity={0.8} onPress={() => { setVehiclePlate(v.plate); setVehicleModel(v.model); showToast(`Vehicle ${v.plate} selected`, "info"); }}
                                style={{ padding: Spacing.md, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryLight : theme.surface, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                                <View><Text variant="bodySm" weight="bold">🚗 {formatLicensePlateForDisplay(v.plate)}</Text><Text variant="caption" color="textSecondary">{v.model}</Text></View>
                                {isSelected && <Check size={16} color={theme.primary} />}
                              </TouchableOpacity>);
                            })}</View>;
                          })()}
                        </View>
                      </View>
                    )}
                    {addStep === 3 && (
                      <View gap="md" style={{ flex: 1, minHeight: 300 }}>
                        <ProductCatalogSelector onSelectItems={setCarWashSelectedItems} activeItems={carWashSelectedItems} />
                      </View>
                    )}
                  </ScrollView>
                  {addStep === 1 && (
                    <View row gap="sm" style={{ marginTop: Spacing.md }}>
                      <Button variant="soft" color="neutral" size="lg" label="Close" onPress={() => setIsAddModalOpen(false)} style={{ flex: 1, borderRadius: Radius.xl }} />
                      <Button variant="solid" color="primary" size="lg" label="Next" disabled={!selectedCustomerId} onPress={() => setAddStep(2)} style={{ flex: 2, borderRadius: Radius.xl }} />
                    </View>
                  )}
                  {addStep === 2 && (
                    <View row gap="sm" style={{ marginTop: Spacing.md }}>
                      <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setAddStep(1)} style={{ flex: 1, borderRadius: Radius.xl }} />
                      <Button variant="solid" color="primary" size="lg" label="Next" disabled={!vehiclePlate || !vehicleModel} onPress={() => setAddStep(3)} style={{ flex: 2, borderRadius: Radius.xl }} />
                    </View>
                  )}
                  {addStep === 3 && (
                    <View row gap="sm" style={{ marginTop: Spacing.md }}>
                      <Button variant="soft" color="neutral" size="lg" label="Back" onPress={() => setAddStep(2)} style={{ flex: 1, borderRadius: Radius.xl }} />
                      <Button variant="solid" color="success" size="lg" label="Add Vehicle to Queue" loading={isSubmitting} disabled={carWashSelectedItems.length === 0} onPress={handleAddVehicle} style={{ flex: 2, borderRadius: Radius.xl }} />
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
                      await addOfflineOpToQueue("customer_create", "api.customers.create", payload);
                      const localCustomer = { _id: tempCustomerId, name, phone, loyaltyPoints: 0, loyaltyStamps: 0 };
                      const currentCustomers = customers || [];
                      await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);
                      setSelectedCustomerId(tempCustomerId); setIsRegisteringCustomer(false); showToast(`Customer ${name} registered locally 👥`, "success");
                    } else {
                      const res = await createCustomer(payload);
                      if (res) { setSelectedCustomerId(res); setIsRegisteringCustomer(false); showToast(`Customer ${name} registered successfully`, "success"); }
                    }
                  } catch (err: any) { showToast(err.message || "Failed to register customer", "error"); }
                  finally { setIsSavingCustomer(false); }
                }} isSubmitting={isSavingCustomer} />

                {/* Register Vehicle Modal (nested popup dialog to ensure visibility on top of parent modal) */}
                <Modal
                  visible={isRegisteringVehicle}
                  animationType="fade"
                  transparent={true}
                  onRequestClose={() => setIsRegisteringVehicle(false)}
                >
                  <View flex style={{ flex: 1, backgroundColor: "rgba(0, 0, 0, 0.6)", justifyContent: "flex-start", alignItems: "center", padding: Spacing.lg, paddingTop: Platform.OS === "ios" ? 120 : 80 }}>
                    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ width: "100%", maxWidth: 450 }}>
                      <View style={{ backgroundColor: theme.surface, borderRadius: Radius.xl, padding: Spacing.lg, borderWidth: 1, borderColor: theme.border, gap: Spacing.md, shadowColor: "#000000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 5 }}>
                        <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
                          <Text variant="body" weight="bold">Register Vehicle</Text>
                          <TouchableOpacity activeOpacity={0.7} onPress={() => setIsRegisteringVehicle(false)} style={{ backgroundColor: theme.panel, width: 28, height: 28, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                            <X size={14} color={theme.text} />
                          </TouchableOpacity>
                        </View>
                        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md }} style={{ maxHeight: 300 }}>
                          <Input label="License Plate" placeholder="e.g. GP 452 GP" value={vehiclePlateInput} onChangeText={(val) => setVehiclePlateInput(formatLicensePlate(val))} autoCapitalize="characters" />
                          <Input label="Vehicle Model" placeholder="e.g. Toyota Hilux" value={vehicleModelInput} onChangeText={(val) => setVehicleModelInput(capitalizeWords(val))} />
                        </ScrollView>
                        <View row gap="sm" style={{ marginTop: Spacing.sm }}>
                          <Button variant="soft" color="neutral" label="Cancel" style={{ flex: 1, borderRadius: Radius.xl }} onPress={() => setIsRegisteringVehicle(false)} />
                          <Button variant="solid" color="primary" loading={isSubmitting} label="Confirm" style={{ flex: 2, borderRadius: Radius.xl }} onPress={async () => {
                            const plate = formatLicensePlate(vehiclePlateInput);
                            if (!plate) { showToast("Please enter a valid license plate", "error"); return; }
                            const model = capitalizeWords(vehicleModelInput.trim());
                            if (!model) { showToast("Please enter a vehicle model", "error"); return; }
                            setVehiclePlate(plate); setVehicleModel(model); setVehiclePlateInput(""); setVehicleModelInput(""); setIsRegisteringVehicle(false);
                            if (selectedCustomerId && selectedCustomerId !== "anonymous") {
                              try {
                                const customerObj = customers?.find(c => c._id === selectedCustomerId);
                                const currentVehicles = customerObj?.vehicles || [];
                                if (!currentVehicles.some((v: any) => formatLicensePlate(v.plate) === plate)) {
                                  const updatedVehicles = [...currentVehicles, { plate, model }];
                                  await updateCustomer({ organisationId: activeOrgId as any, customerId: selectedCustomerId as any, name: customerObj.name, phone: customerObj.phone, email: customerObj.email, vehicles: updatedVehicles });
                                  showToast(`Vehicle ${plate} registered & linked to ${customerObj.name}!`, "success");
                                }
                              } catch (err: any) { console.warn("Failed to automatically link vehicle:", err); }
                            } else showToast(`Vehicle ${plate} set for anonymous checkout!`, "success");
                          }} />
                        </View>
                      </View>
                    </KeyboardAvoidingView>
                  </View>
                </Modal>
              </View>
            </KeyboardAvoidingView>
          </View>
        </Modal>

        {/* Assign Washer & Bay */}
        <BottomSheet isOpen={isAssignModalOpen} onClose={() => setIsAssignModalOpen(false)} snapPoints={["65%", "85%"]}>
          <View gap="md">
            <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
              <Text variant="body" weight="bold">Assign & Start Wash</Text>
              <TouchableOpacity activeOpacity={0.7} onPress={() => setIsAssignModalOpen(false)} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                <X size={16} color={theme.text} />
              </TouchableOpacity>
            </View>
            {selectedQueueItem && (
              <Card border bg="panel" style={{ padding: Spacing.md, borderColor: theme.border }}>
                <Text variant="body" weight="bold">{formatLicensePlateForDisplay(selectedQueueItem.vehiclePlate)}</Text>
                <Text variant="bodySm" color="textSecondary">{selectedQueueItem.vehicleModel}</Text>
                {selectedQueueItem.customerName ? <Text variant="caption" color="primaryText" weight="medium" style={{ marginTop: 2 }}>{selectedQueueItem.customerName}</Text> : null}
                <Text variant="caption" weight="bold" color="primaryText" style={{ marginTop: Spacing.xs }}>{selectedQueueItem.productName} • {formatCurrency(selectedQueueItem.productPrice)}</Text>
              </Card>
            )}
            <View gap="xs">
              <Text variant="bodySm" weight="bold">Assign Washer (Team)</Text>
              {members && members.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, paddingVertical: Spacing.xs }}>
                  {members.map((member: any) => {
                    const isSelected = selectedWasherId === member.userId;
                    return (<TouchableOpacity key={member.memberId} onPress={() => setSelectedWasherId(member.userId)}
                      style={{ padding: Spacing.sm, borderRadius: Radius.xl, borderWidth: 1.5, borderColor: isSelected ? theme.primary : theme.border, backgroundColor: isSelected ? theme.primaryLight : theme.panel, alignItems: "center", gap: Spacing.xs, minWidth: 80 }}>
                      <Avatar name={member.name} size="sm" />
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>{member.firstName}</Text>
                    </TouchableOpacity>);
                  })}
                </ScrollView>
              ) : <Text variant="caption" color="textMuted">No team members available. Go to the Team section in the Drawer to add staff.</Text>}
            </View>
            <View gap="xs">
              <Text variant="bodySm" weight="bold">Choose Wash Bay</Text>
              {bays && bays.length > 0 ? (
                <View row gap="xs" style={{ flexWrap: "wrap", marginVertical: Spacing.xs }}>
                  {bays.map((bay: any) => {
                    const isSelected = selectedBayId === bay._id;
                    const isOccupied = bay.status === "occupied";
                    return (<TouchableOpacity key={bay._id} onPress={() => setSelectedBayId(bay._id)}
                      style={{ paddingHorizontal: Spacing.sm, paddingVertical: Spacing.xs, borderRadius: Radius.lg, borderWidth: 1.5, borderColor: isSelected ? theme.primary : (isOccupied ? theme.warning : theme.border), backgroundColor: isSelected ? theme.primaryLight : (isOccupied ? theme.warningLight : theme.panel) }}>
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : (isOccupied ? "warningText" : "textSecondary")}>{bay.name} {isOccupied ? "(Occupied)" : ""}</Text>
                    </TouchableOpacity>);
                  })}
                </View>
              ) : <Text variant="caption" color="textMuted">No bays available.</Text>}
            </View>
            <Button variant="solid" color="primary" size="lg" iconLeft={<Play size={18} color="white" />} label="Start Wash" loading={isSubmitting} onPress={handleStartWash} style={{ borderRadius: Radius.xl, marginTop: Spacing.md }} />
          </View>
        </BottomSheet>

        {/* Wash Actions */}
        <BottomSheet isOpen={isActionModalOpen} onClose={() => setIsActionModalOpen(false)} snapPoints={["55%", "80%"]}>
          <View gap="md">
            <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
              <Text variant="body" weight="bold">Wash Actions</Text>
              <TouchableOpacity activeOpacity={0.7} onPress={() => setIsActionModalOpen(false)} style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                <X size={16} color={theme.text} />
              </TouchableOpacity>
            </View>
            {selectedQueueItem && (
              <Card border bg="panel" style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.xs }}>
                <Text variant="body" weight="bold">{formatLicensePlateForDisplay(selectedQueueItem.vehiclePlate)}</Text>
                <Text variant="bodySm" color="textSecondary">{selectedQueueItem.vehicleModel}</Text>
                {selectedQueueItem.customerName ? <Text variant="caption" color="primaryText" weight="medium">{selectedQueueItem.customerName}</Text> : null}
                <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />
                <Text variant="caption" weight="medium" color="textSecondary">Service: <Text variant="caption" weight="bold">{selectedQueueItem.productName}</Text></Text>
                <Text variant="caption" weight="medium" color="textSecondary">Washer: <Text variant="caption" weight="bold">{selectedQueueItem.washerName}</Text></Text>
                <Text variant="caption" weight="medium" color="textSecondary">Bay: <Text variant="caption" weight="bold">{selectedQueueItem.bayName}</Text></Text>
              </Card>
            )}
            {selectedQueueItem?.status === "progress" && (
              <View gap="sm" style={{ marginTop: Spacing.md }}>
                <Button variant="solid" color="success" size="lg" iconLeft={<CheckCircle2 size={18} color="white" />} label="Mark Wash as Completed" loading={isSubmitting} onPress={() => handleUpdateStatus("completed")} style={{ borderRadius: Radius.xl }} />
                <Button variant="soft" color="primary" size="lg" label="Revert to Queue" loading={isSubmitting} onPress={() => handleUpdateStatus("queue")} style={{ borderRadius: Radius.xl }} />
              </View>
            )}
            {selectedQueueItem?.status === "completed" && (
              <View gap="sm" style={{ marginTop: Spacing.md }}>
                <Button variant="solid" color="success" size="lg" iconLeft={<ShoppingCart size={18} color="white" />} label="Complete Payment" loading={isSubmitting} onPress={() => handleStartPaymentForCarWash(selectedQueueItem)} style={{ borderRadius: Radius.xl }} />
                <Button variant="soft" color="success" size="lg" iconLeft={<PackageCheck size={18} color={theme.successText} />} label="Collect without Payment" loading={isSubmitting} onPress={() => handleCollectWithoutPaymentForCarWash(selectedQueueItem)} style={{ borderRadius: Radius.xl }} />
                <Button variant="soft" color="primary" size="lg" label="Revert to In Progress" loading={isSubmitting} onPress={() => handleUpdateStatus("progress")} style={{ borderRadius: Radius.xl }} />
              </View>
            )}
            {selectedQueueItem?.status === "collected" && (
              <View centered padding="lg" gap="sm">
                <Sparkles size={32} color={theme.textMuted} />
                <Text variant="body" weight="bold" color="textSecondary">Wash Handover Archive</Text>
                <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>This vehicle has been fully washed and collected.</Text>
                {(() => {
                  const order = ordersList?.find(o => o._id === selectedQueueItem.orderId);
                  const isUnpaid = order ? order.status === "open" : true;
                  return isUnpaid ? <Button variant="solid" color="primary" size="md" iconLeft={<ShoppingCart size={16} color="white" />} label="Make Payment" loading={isSubmitting} onPress={() => handleStartPaymentForCarWash(selectedQueueItem)} style={{ borderRadius: Radius.xl, marginTop: Spacing.xs, width: "100%" }} />
                    : <Text variant="caption" color="successText" weight="bold">✅ Paid successfully</Text>;
                })()}
              </View>
            )}
          </View>
        </BottomSheet>
      </View>
    );
  }
);

CarWashOps.displayName = "CarWashOps";

const styles = StyleSheet.create({
  kanbanColumn: { width: 290, height: "98%", maxHeight: "98%" },

});

export { CarWashOps };
