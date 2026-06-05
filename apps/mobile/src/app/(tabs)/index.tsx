import React, { useState, useMemo } from "react";
import { formatPhoneNumber, formatCurrency } from "@/lib/formatters";
import { StyleSheet, ScrollView, TouchableOpacity, Platform, ActivityIndicator, KeyboardAvoidingView, Modal, Image as RNImage } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation } from "convex/react";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";
import { setCachedData, getCachedData } from "@/lib/storage";
import { X, UserPlus, User, Search, Phone, Mail, Coins, Ticket, Sparkles, CreditCard, Save, Plus, ArrowUpRight, Camera, Edit2, Trash2, Clock, History, ChevronRight, Settings, Check, Gift } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";

import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { useToast } from "@/components/ui/Toast";
import { useThemeColors, useTheme } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../../convex/_generated/api";
import { Tabs } from "@/components/ui/Tabs";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { RegisterCustomerModal } from "@/components/RegisterCustomerModal";

interface Customer {
  _id: string;
  _creationTime: number;
  organisationId: string;
  name: string;
  phone?: string;
  email?: string;
  loyaltyPoints?: number;
  loyaltyStamps?: number;
  cashbackBalance?: number;
  creditLimit?: number;
  creditBalance?: number;
  imageUrl?: string;
  imageSignedUrl?: string;
  vehicles?: { plate: string; model: string }[];
}

export default function CustomersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  
  const { isOnline } = useConnection();
  const { addOfflineOpToQueue } = useSync();
  
  const { activeOrgId, activeOrg } = useOrganization();

  const { data: customerList } = useOfflineQuery<Customer[]>(
    api.customers.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:customers:${activeOrgId}`
  );

  const { data: orgDetails } = useOfflineQuery<any>(
    api.organisations.get,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:org_details:${activeOrgId}`
  );

  const { data: ordersList } = useOfflineQuery<any[]>(
    api.orders.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:orders:${activeOrgId}`
  );

  const generateUploadUrl = useMutation(api.organisations.generateUploadUrl);

  const { mutate: createCustomer } = useOfflineMutation(api.customers.create, {
    offlineOp: { type: "customer_create", mutationName: "api.customers.create" },
    onOfflineQueue: async (args) => {
      const currentCustomers = customerList || [];
      const localCustomer = {
        _id: args.tempCustomerId || `offline_cust_${Date.now()}`,
        _creationTime: Date.now(),
        organisationId: activeOrgId as string,
        name: args.name,
        phone: args.phone,
        email: args.email,
        loyaltyPoints: 0,
        loyaltyStamps: 0,
        cashbackBalance: 0,
        creditLimit: 0,
        creditBalance: 0,
      } as unknown as Customer;
      await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);
    }
  });

  const { mutate: updateCustomer } = useOfflineMutation(api.customers.update, {
    offlineOp: { type: "customer_update", mutationName: "api.customers.update" },
    onOfflineQueue: async (args) => {
      const currentCustomers = customerList || [];
      const updatedCustomers = currentCustomers.map(c => {
        if (c._id === args.customerId) {
          return { ...c, name: args.name, phone: args.phone, email: args.email, imageUrl: args.imageUrl, vehicles: args.vehicles };
        }
        return c;
      }) as unknown as Customer[];
      await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
      setSelectedCustomer(prev => prev ? { ...prev, name: args.name, phone: args.phone, email: args.email, imageUrl: args.imageUrl, vehicles: args.vehicles } : null);
    }
  });

  const { mutate: updateCreditLimit } = useOfflineMutation(api.customers.updateCreditLimit, {
    offlineOp: { type: "customer_credit_limit", mutationName: "api.customers.updateCreditLimit" },
    onOfflineQueue: async (args) => {
      const currentCustomers = customerList || [];
      const updatedCustomers = currentCustomers.map(c => {
        if (c._id === args.customerId) return { ...c, creditLimit: args.creditLimit };
        return c;
      }) as unknown as Customer[];
      await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
      setSelectedCustomer(prev => prev ? { ...prev, creditLimit: args.creditLimit } : null);

      const targetCustomer = currentCustomers.find(c => c._id === args.customerId);
      const prevLimit = targetCustomer?.creditLimit || 0;
      const cacheKey = `cache:credit_tx:${activeOrgId}:${args.customerId}`;
      const currentTxs = await getCachedData<any[]>(cacheKey) || [];
      const newTx = {
        _id: `temp_tx_${Date.now()}`,
        organisationId: activeOrgId,
        customerId: args.customerId,
        type: "limit_change",
        amount: args.creditLimit,
        previousBalance: prevLimit,
        newBalance: args.creditLimit,
        cashierId: "offline",
        cashierName: "Offline Cashier",
        timestamp: Date.now(),
      };
      await setCachedData(cacheKey, [newTx, ...currentTxs]);
    }
  });

  const { mutate: recordPayment } = useOfflineMutation(api.customers.recordPayment, {
    offlineOp: { type: "customer_repay", mutationName: "api.customers.recordPayment" },
    onOfflineQueue: async (args) => {
      const currentCustomers = customerList || [];
      const targetCustomer = currentCustomers.find(c => c._id === args.customerId);
      if (targetCustomer) {
        const currentDebt = targetCustomer.creditBalance || 0;
        const newDebt = currentDebt - args.amount;
        const updatedCustomers = currentCustomers.map(c => {
          if (c._id === args.customerId) return { ...c, creditBalance: newDebt };
          return c;
        }) as unknown as Customer[];
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
        setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);

        const cacheKey = `cache:credit_tx:${activeOrgId}:${args.customerId}`;
        const currentTxs = await getCachedData<any[]>(cacheKey) || [];
        const newTx = {
          _id: `temp_tx_${Date.now()}`,
          organisationId: activeOrgId,
          customerId: args.customerId,
          type: "repayment",
          amount: args.amount,
          previousBalance: currentDebt,
          newBalance: newDebt,
          cashierId: "offline",
          cashierName: "Offline Cashier",
          timestamp: Date.now(),
        };
        await setCachedData(cacheKey, [newTx, ...currentTxs]);
      }
    }
  });

  const { mutate: adjustDebt } = useOfflineMutation(api.customers.adjustDebt, {
    offlineOp: { type: "customer_charge", mutationName: "api.customers.adjustDebt" },
    onOfflineQueue: async (args) => {
      const currentCustomers = customerList || [];
      const targetCustomer = currentCustomers.find(c => c._id === args.customerId);
      if (targetCustomer) {
        const currentDebt = targetCustomer.creditBalance || 0;
        const newDebt = currentDebt + args.amount;
        const updatedCustomers = currentCustomers.map(c => {
          if (c._id === args.customerId) return { ...c, creditBalance: newDebt };
          return c;
        }) as unknown as Customer[];
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
        setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);

        const cacheKey = `cache:credit_tx:${activeOrgId}:${args.customerId}`;
        const currentTxs = await getCachedData<any[]>(cacheKey) || [];
        const newTx = {
          _id: `temp_tx_${Date.now()}`,
          organisationId: activeOrgId,
          customerId: args.customerId,
          type: args.amount > 0 ? "charge" : "repayment",
          amount: Math.abs(args.amount),
          previousBalance: currentDebt,
          newBalance: newDebt,
          cashierId: "offline",
          cashierName: "Offline Cashier",
          timestamp: Date.now(),
        };
        await setCachedData(cacheKey, [newTx, ...currentTxs]);
      }
    }
  });

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [vehiclePopupOpen, setVehiclePopupOpen] = useState(false);

  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editRawPhone, setEditRawPhone] = useState("");
  const [editSelectedCountry, setEditSelectedCountry] = useState<any>({ code: "+27", flag: "🇿🇦", name: "South Africa" });
  const [editEmail, setEditEmail] = useState("");
  const [editImageUrl, setEditImageUrl] = useState("");
  const [editPreviewUri, setEditPreviewUri] = useState<string | null>(null);
  const [editVehicles, setEditVehicles] = useState<{ plate: string; model: string }[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [vehiclePlateInput, setVehiclePlateInput] = useState("");
  const [vehicleModelInput, setVehicleModelInput] = useState("");

  const [creditPopupOpen, setCreditPopupOpen] = useState(false);
  const [creditPopupType, setCreditPopupType] = useState<"charge" | "repayment" | "limit">("repayment");
  const [creditPopupAmount, setCreditPopupAmount] = useState("");
  const [isCreditPopupSubmitting, setIsCreditPopupSubmitting] = useState(false);

  const { data: creditTransactions } = useOfflineQuery<any[]>(
    api.customers.listCreditTransactions,
    activeOrgId && selectedCustomer ? { organisationId: activeOrgId as any, customerId: selectedCustomer._id as any } : "skip" as any,
    `cache:credit_tx:${activeOrgId}:${selectedCustomer?._id}`
  );

  const customerOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    return (ordersList || []).filter((o: any) => o.customerId === selectedCustomer._id);
  }, [ordersList, selectedCustomer]);

  const [activeDetailsTab, setActiveDetailsTab] = useState<"loyalty" | "orders" | "book" | "vehicles" | "info">("loyalty");

  const handleOpenAdd = () => {
    setAddModalOpen(true);
  };

  const handleCreateCustomer = async (nameVal: string, phoneClean: string | undefined) => {
    if (!activeOrgId) {
      showToast("No active organisation selected", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const tempCustomerId = `offline_cust_${Date.now()}`;
      const payload = {
        organisationId: activeOrgId as any,
        name: nameVal,
        phone: phoneClean,
        tempCustomerId,
      };

      if (!isOnline) {
        await addOfflineOpToQueue("customer_create", "api.customers.create", payload);

        const currentCustomers = customerList || [];
        const localCustomer = {
          _id: tempCustomerId,
          _creationTime: Date.now(),
          organisationId: activeOrgId,
          name: nameVal,
          phone: phoneClean,
          loyaltyPoints: 0,
          loyaltyStamps: 0,
          cashbackBalance: 0,
          creditLimit: 0,
          creditBalance: 0,
        } as Customer;

        await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);
        showToast(`Customer registered locally (offline) 👥`, "success");
        setAddModalOpen(false);
        handleOpenDetails(localCustomer);
        return;
      }

      const res = await createCustomer(payload);
      if (res !== "queued_offline" && typeof res === "string") {
        showToast(`Customer registered successfully`, "success");
        const localCustomer = {
          _id: res,
          _creationTime: Date.now(),
          organisationId: activeOrgId,
          name: nameVal,
          phone: phoneClean,
          loyaltyPoints: 0,
          loyaltyStamps: 0,
          cashbackBalance: 0,
          creditLimit: 0,
          creditBalance: 0,
        } as Customer;
        setAddModalOpen(false);
        handleOpenDetails(localCustomer);
      }
    } catch (err: any) {
      showToast(err.message || "Failed to register customer", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenDetails = (customer: Customer) => {
    setSelectedCustomer(customer);
    setEditName(customer.name);
    const ph = customer.phone || "";
    if (ph.startsWith("+27")) {
      setEditPhone("0" + ph.slice(3));
      setEditRawPhone(ph.slice(3));
    } else {
      setEditPhone(ph);
      setEditRawPhone(ph);
    }
    setEditEmail(customer.email || "");
    setEditImageUrl(customer.imageUrl || "");
    setEditPreviewUri(customer.imageSignedUrl || null);
    setEditVehicles(customer.vehicles || []);
    setEditErrors({});
    setActiveDetailsTab("loyalty");
    setDetailsModalOpen(true);
  };

  const handleCloseDetails = () => {
    setDetailsModalOpen(false);
    setSelectedCustomer(null);
  };

  const handleEditCustomer = async () => {
    if (!selectedCustomer || !activeOrgId) return;

    const nextErrors: Record<string, string> = {};
    if (!editName.trim()) nextErrors.name = "Customer name is required";
    if (editRawPhone.trim() && editRawPhone.trim().length < 9) nextErrors.phone = "Invalid phone number";
    if (editEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editEmail.trim())) nextErrors.email = "Invalid email format";

    if (Object.keys(nextErrors).length > 0) {
      setEditErrors(nextErrors);
      showToast("Please fix the validation errors", "error");
      return;
    }

    setEditErrors({});
    setIsSubmitting(true);

    try {
      const cleanRawPhone = editRawPhone.trim();
      const phoneClean = cleanRawPhone
        ? (cleanRawPhone.startsWith("0") ? `${editSelectedCountry.code}${cleanRawPhone.slice(1)}` : `${editSelectedCountry.code}${cleanRawPhone}`)
        : undefined;

      const payload = {
        organisationId: activeOrgId as any,
        customerId: selectedCustomer._id as any,
        name: editName.trim(),
        phone: phoneClean,
        email: editEmail.trim() || undefined,
        imageUrl: editImageUrl || undefined,
        vehicles: editVehicles,
      };

      if (!isOnline) {
        await addOfflineOpToQueue("customer_update", "api.customers.update", payload);
        const currentCustomers = customerList || [];
        const updatedCustomers = currentCustomers.map(c => {
          if (c._id === selectedCustomer._id) return { ...c, name: editName.trim(), phone: phoneClean, email: editEmail.trim() || undefined, imageUrl: editImageUrl || undefined, vehicles: editVehicles, imageSignedUrl: editPreviewUri || undefined };
          return c;
        });
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
        setSelectedCustomer(prev => prev ? { ...prev, name: editName.trim(), phone: phoneClean, email: editEmail.trim() || undefined, imageUrl: editImageUrl || undefined, vehicles: editVehicles, imageSignedUrl: editPreviewUri || undefined } : null);
        showToast("Customer profile updated locally", "success");
      } else {
        await updateCustomer(payload);
        setSelectedCustomer(prev => prev ? { ...prev, name: editName.trim(), phone: phoneClean, email: editEmail.trim() || undefined, imageUrl: editImageUrl || undefined, vehicles: editVehicles, imageSignedUrl: editPreviewUri || undefined } : null);
        showToast("Customer profile updated successfully", "success");
      }
    } catch (e: any) {
      showToast(e.message || "Failed to update profile", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitCreditPopup = async () => {
    if (!selectedCustomer || !activeOrgId) return;

    const amountNum = parseFloat(creditPopupAmount);
    if (isNaN(amountNum) || (creditPopupType !== "limit" && amountNum <= 0) || (creditPopupType === "limit" && amountNum < 0)) {
      showToast("Please enter a valid amount", "error");
      return;
    }

    setIsCreditPopupSubmitting(true);
    try {
      if (creditPopupType === "limit") {
        const payload = { organisationId: activeOrgId as any, customerId: selectedCustomer._id as any, creditLimit: amountNum };
        if (!isOnline) {
          await addOfflineOpToQueue("customer_credit_limit", "api.customers.updateCreditLimit", payload);
          const currentCustomers = customerList || [];
          const updatedCustomers = currentCustomers.map(c => c._id === selectedCustomer._id ? { ...c, creditLimit: amountNum } : c);
          await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
          setSelectedCustomer(prev => prev ? { ...prev, creditLimit: amountNum } : null);
          showToast(`Credit limit updated locally to ${formatCurrency(amountNum)}`, "success");
        } else {
          await updateCreditLimit(payload);
          setSelectedCustomer(prev => prev ? { ...prev, creditLimit: amountNum } : null);
          showToast(`Credit limit updated to ${formatCurrency(amountNum)}`, "success");
        }
      } else if (creditPopupType === "repayment") {
        const payload = { organisationId: activeOrgId as any, customerId: selectedCustomer._id as any, amount: amountNum };
        const currentDebt = selectedCustomer.creditBalance || 0;
        const newDebt = currentDebt - amountNum;
        if (!isOnline) {
          await addOfflineOpToQueue("customer_repay", "api.customers.recordPayment", payload);
          const currentCustomers = customerList || [];
          const updatedCustomers = currentCustomers.map(c => c._id === selectedCustomer._id ? { ...c, creditBalance: newDebt } : c);
          await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
          setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
          showToast(`Payment of ${formatCurrency(amountNum)} recorded locally`, "success");
        } else {
          await recordPayment(payload);
          setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
          showToast(`Payment of ${formatCurrency(amountNum)} recorded successfully`, "success");
        }
      } else if (creditPopupType === "charge") {
        const currentDebt = selectedCustomer.creditBalance || 0;
        const newDebt = currentDebt + amountNum;
        const limit = selectedCustomer.creditLimit || 0;
        if (newDebt > limit) {
          showToast(`Transaction denied: Credit limit of ${formatCurrency(limit)} exceeded`, "error");
          setIsCreditPopupSubmitting(false);
          return;
        }
        const payload = { organisationId: activeOrgId as any, customerId: selectedCustomer._id as any, amount: amountNum };
        if (!isOnline) {
          await addOfflineOpToQueue("customer_charge", "api.customers.adjustDebt", payload);
          const currentCustomers = customerList || [];
          const updatedCustomers = currentCustomers.map(c => c._id === selectedCustomer._id ? { ...c, creditBalance: newDebt } : c);
          await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
          setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
          showToast(`${formatCurrency(amountNum)} credit purchase recorded locally`, "success");
        } else {
          await adjustDebt(payload);
          setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
          showToast(`${formatCurrency(amountNum)} credit purchase recorded!`, "success");
        }
      }
      setCreditPopupOpen(false);
      setCreditPopupAmount("");
    } catch (e: any) {
      showToast(e.message || "Action failed", "error");
    } finally {
      setIsCreditPopupSubmitting(false);
    }
  };

  const selectCustomerPhoto = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) {
        showToast("Permission to access gallery is required", "error");
        return;
      }
      setIsUploading(true);
      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });
      if (pickerResult.canceled) {
        setIsUploading(false);
        return;
      }
      const selectedUri = pickerResult.assets[0].uri;
      const uploadUrl = await generateUploadUrl();
      const response = await fetch(selectedUri);
      const blob = await response.blob();
      const uploadResponse = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": blob.type || "image/jpeg" },
        body: blob,
      });
      if (!uploadResponse.ok) throw new Error("Upload failed");
      const { storageId } = await uploadResponse.json();
      setEditImageUrl(storageId);
      setEditPreviewUri(selectedUri);
      showToast("Profile photo selected successfully!", "success");
    } catch (e: any) {
      console.warn("Upload profile photo error:", e);
      showToast("Failed to upload profile photo", "error");
    } finally {
      setIsUploading(false);
    }
  };

  const saveVehiclesDirectly = async (updatedVehicles: { plate: string; model: string }[]) => {
    if (!selectedCustomer || !activeOrgId) return;
    setIsSubmitting(true);
    try {
      const cleanRawPhone = editRawPhone.trim();
      const phoneClean = cleanRawPhone
        ? (cleanRawPhone.startsWith("0") ? `${editSelectedCountry.code}${cleanRawPhone.slice(1)}` : `${editSelectedCountry.code}${cleanRawPhone}`)
        : undefined;

      const payload = {
        organisationId: activeOrgId as any,
        customerId: selectedCustomer._id as any,
        name: editName.trim(),
        phone: phoneClean,
        email: editEmail.trim() || undefined,
        imageUrl: editImageUrl || undefined,
        vehicles: updatedVehicles,
      };

      if (!isOnline) {
        await addOfflineOpToQueue("customer_update", "api.customers.update", payload);
        const currentCustomers = customerList || [];
        const updatedCustomers = currentCustomers.map(c => c._id === selectedCustomer._id ? { ...c, vehicles: updatedVehicles } : c);
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
        setSelectedCustomer(prev => prev ? { ...prev, vehicles: updatedVehicles } : null);
        showToast("Vehicles list updated locally", "success");
      } else {
        await updateCustomer(payload);
        setSelectedCustomer(prev => prev ? { ...prev, vehicles: updatedVehicles } : null);
        showToast("Vehicles list updated successfully", "success");
      }
    } catch (e: any) {
      showToast(e.message || "Failed to update vehicles list", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveVehicleFromCustomer = async (plate: string) => {
    const updated = editVehicles.filter(v => v.plate.toUpperCase() !== plate.toUpperCase());
    setEditVehicles(updated);
    await saveVehiclesDirectly(updated);
  };

  const filteredCustomers = customerList?.filter(c => 
    c.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    (c.phone && c.phone.includes(searchQuery))
  );

  if (customerList === undefined) {
    return (
      <View flex bg="background" centered gap="md" style={{ paddingTop: insets.top }}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text variant="bodySm" color="textSecondary" weight="medium">
          Loading customers database...
        </Text>
      </View>
    );
  }

  return (
    <View flex bg="background" style={{ paddingTop: Platform.OS === "ios" ? insets.top : Spacing.md }}>
      {/* Header */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        paddingY="sm"
        border="bottom"
        style={{ height: 56, borderBottomColor: theme.border }}
      >
        <Text variant="h3" weight="bold">Customers</Text>

        <View row align="center" gap="sm">
          <Button 
            variant="solid" 
            size="sm" 
            iconLeft={<Plus size={14} color="white" />}
            label="Add Customer"
            onPress={handleOpenAdd}
            style={{ borderRadius: Radius.full, height: 32 }}
          />

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.push("/settings" as any)}
            style={{
              backgroundColor: theme.black, width: 34, height: 34,
              borderRadius: Radius.full,
              alignItems: "center", justifyContent: "center",
              borderWidth: 1, borderColor: theme.black
            }}
          >
            <Settings size={18} color={theme.white} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Search */}
      <View paddingX="lg" style={{ marginTop: Spacing.md }}>
        <Input
          placeholder="Search customer by name or phone..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          iconLeft={<Search size={16} color={theme.textMuted} />}
        />
      </View>

      {/* Customer List */}
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Spacing.xl + 80 }}
        style={{ flex: 1 }}
      >
        {filteredCustomers && filteredCustomers.length === 0 ? (
          <View centered gap="sm" style={{ paddingVertical: Spacing.xl * 2 }}>
            <View bg="panel" centered rounded="full" style={{ width: 64, height: 64 }}>
              <UserPlus size={32} color={theme.textMuted} />
            </View>
            <Text variant="body" weight="bold" color="textSecondary">No customers found</Text>
            <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
              Add a customer profile to start tracking outstanding credits.
            </Text>
          </View>
        ) : (
          <View style={{ width: "100%", marginTop: Spacing.md, paddingHorizontal: Spacing.lg }}>
            <Card border style={{ padding: 0, overflow: "hidden", backgroundColor: theme.surface }}>
              {filteredCustomers?.map((customer, index) => {
                const isLast = index === filteredCustomers.length - 1;
                const loyaltyBalance = orgDetails?.loyaltyType === "cashback"
                  ? (customer.cashbackBalance || 0)
                  : orgDetails?.loyaltyType === "stamps"
                    ? (customer.loyaltyStamps || 0)
                    : (customer.loyaltyPoints || 0);

                return (
                  <TouchableOpacity
                    key={customer._id}
                    activeOpacity={0.7}
                    onPress={() => handleOpenDetails(customer)}
                    style={{
                      paddingHorizontal: Spacing.md,
                      paddingVertical: Spacing.md,
                      borderBottomWidth: isLast ? 0 : 1,
                      borderBottomColor: theme.border,
                    }}
                  >
                    <View row justify="space-between" align="center">
                      <View row align="center" gap="sm" style={{ flex: 1 }}>
                        <View centered rounded="lg" style={{ width: 36, height: 36, backgroundColor: theme.primaryLight }}>
                          {customer.imageSignedUrl ? (
                            <RNImage
                              source={{ uri: customer.imageSignedUrl }}
                              style={{ width: 36, height: 36, borderRadius: Radius.lg }}
                            />
                          ) : (
                            <User size={16} color={theme.primary} />
                          )}
                        </View>
                        
                        <View style={{ flex: 1, marginRight: Spacing.sm }}>
                          <Text variant="bodySm" weight="bold">{customer.name}</Text>
                          <Text variant="caption" color="textSecondary">
                            {formatPhoneNumber(customer.phone)}
                          </Text>
                        </View>
                      </View>
                      
                      <View row align="center" gap="xs">
                        <View style={{ alignItems: "flex-end", marginRight: Spacing.xs }}>
                          <Text variant="body" weight="bold" color="primaryText">
                            {loyaltyBalance === 0 
                              ? "0" 
                              : orgDetails?.loyaltyType === "cashback" 
                                ? formatCurrency(loyaltyBalance) 
                                : `${loyaltyBalance} ${orgDetails?.loyaltyType === "stamps" ? "stamps" : "pts"}`
                            }
                          </Text>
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
      </ScrollView>

      <RegisterCustomerModal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onSubmit={handleCreateCustomer}
        isSubmitting={isSubmitting}
      />

      {/* Customer Details Modal */}
      <Modal
        visible={detailsModalOpen}
        animationType="slide"
        transparent={false}
        presentationStyle="pageSheet"
        onRequestClose={handleCloseDetails}
        onDismiss={handleCloseDetails}
      >
        <View flex style={{ backgroundColor: theme.background, padding: Spacing.lg }}>
          {selectedCustomer && (
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={{ width: "100%", flex: 1 }}
            >
              {/* Header */}
              <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
                <View row align="center" gap="md">
                  {selectedCustomer.imageSignedUrl ? (
                    <RNImage source={{ uri: selectedCustomer.imageSignedUrl }} style={{ width: 48, height: 48, borderRadius: 24 }} />
                  ) : (
                    <Avatar name={selectedCustomer.name} size="md" />
                  )}
                  <View>
                    <Text variant="h3" weight="bold">{selectedCustomer.name}</Text>
                    <Text variant="caption" color="textSecondary">{formatPhoneNumber(selectedCustomer.phone)}</Text>
                  </View>
                </View>
                <View row align="center" gap="xs">
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={handleCloseDetails}
                    style={{ backgroundColor: theme.panel, width: 32, height: 32, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}
                  >
                    <X size={16} color={theme.text} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Tabs */}
              <View style={{ marginBottom: Spacing.md }}>
                <Tabs
                  tabs={[
                    { key: "loyalty", label: "Info" },
                    { key: "orders", label: "Orders" },
                    { key: "book", label: "Credit" },
                    { key: "vehicles", label: "Vehicles" },
                    { key: "info", label: "Edit" }
                  ]}
                  activeTab={activeDetailsTab}
                  onChange={(key) => setActiveDetailsTab(key as any)}
                  variant="solid"
                />
              </View>

              {/* Tab Content */}
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}
                keyboardShouldPersistTaps="handled"
              >
                {activeDetailsTab === "loyalty" && (
                  <View gap="md">
                    <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
                      <Text variant="bodySm" weight="bold">Customer Details</Text>
                      <View style={{ height: 1, backgroundColor: theme.border }} />
                      <View row justify="space-between" align="center">
                        <Text variant="caption" color="textSecondary">Full Name</Text>
                        <Text variant="bodySm" weight="bold">{selectedCustomer.name}</Text>
                      </View>
                      <View row justify="space-between" align="center">
                        <Text variant="caption" color="textSecondary">Phone Number</Text>
                        <Text variant="bodySm" weight="semibold">{formatPhoneNumber(selectedCustomer.phone)}</Text>
                      </View>
                      <View row justify="space-between" align="center">
                        <Text variant="caption" color="textSecondary">Email Address</Text>
                        <Text variant="bodySm" weight="semibold">{selectedCustomer.email || "No email linked"}</Text>
                      </View>
                      <View row justify="space-between" align="center">
                        <Text variant="caption" color="textSecondary">Member Since</Text>
                        <Text variant="bodySm" weight="semibold">
                          {new Date(selectedCustomer._creationTime).toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" })}
                        </Text>
                      </View>
                      {selectedCustomer.vehicles && selectedCustomer.vehicles.length > 0 && (
                        <View row justify="space-between" align="center">
                          <Text variant="caption" color="textSecondary">Linked Vehicles</Text>
                          <Text variant="bodySm" weight="semibold">{selectedCustomer.vehicles.length} vehicle(s)</Text>
                        </View>
                      )}
                    </Card>

                    {(!orgDetails?.loyaltyType || orgDetails.loyaltyType === "points") && (
                      <View style={{ width: "100%", height: 180, borderRadius: Radius["2xl"], backgroundColor: "#1E1B4B", padding: Spacing.lg, justifyContent: "space-between", overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 }}>
                        {/* Card Top */}
                        <View row justify="space-between" align="center">
                          <View row align="center" gap="xs">
                            <Coins size={20} color="#FBBF24" />
                            <Text variant="caption" weight="bold" style={{ color: "#FBBF24", letterSpacing: 1.5 }}>BMS POINTS CLUB</Text>
                          </View>
                          <View style={{ width: 34, height: 24, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.15)", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)" }} />
                        </View>

                        {/* Card Middle - Balance */}
                        <View>
                          <Text variant="caption" style={{ color: "rgba(255,255,255,0.6)", fontSize: 10, letterSpacing: 1 }}>CURRENT BALANCE</Text>
                          <Text variant="h1" weight="bold" style={{ color: "#FFFFFF", fontSize: 28, marginTop: 2 }}>{selectedCustomer.loyaltyPoints || 0} <Text variant="h3" style={{ color: "#FBBF24" }}>Pts</Text></Text>
                        </View>

                        {/* Card Bottom */}
                        <View row justify="space-between" align="center">
                          <View>
                            <Text variant="caption" style={{ color: "rgba(255,255,255,0.5)", fontSize: 8 }}>CARDHOLDER</Text>
                            <Text variant="bodySm" weight="bold" style={{ color: "#FFFFFF", textTransform: "uppercase" }}>{selectedCustomer.name}</Text>
                          </View>
                          <View align="flex-end">
                            <Text variant="caption" style={{ color: "rgba(255,255,255,0.5)", fontSize: 8 }}>MEMBER SINCE</Text>
                            <Text variant="bodySm" weight="semibold" style={{ color: "#FFFFFF" }}>
                              {new Date(selectedCustomer._creationTime).toLocaleDateString([], { year: "numeric", month: "short" })}
                            </Text>
                          </View>
                        </View>
                      </View>
                    )}

                    {orgDetails?.loyaltyType === "cashback" && (
                      <View style={{ width: "100%", height: 180, borderRadius: Radius["2xl"], backgroundColor: "#064E3B", padding: Spacing.lg, justifyContent: "space-between", overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 }}>
                        {/* Card Top */}
                        <View row justify="space-between" align="center">
                          <View row align="center" gap="xs">
                            <Sparkles size={20} color="#34D399" />
                            <Text variant="caption" weight="bold" style={{ color: "#34D399", letterSpacing: 1.5 }}>BMS CASHBACK WALLET</Text>
                          </View>
                          <View style={{ width: 34, height: 24, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.15)", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)" }} />
                        </View>

                        {/* Card Middle - Balance */}
                        <View>
                          <Text variant="caption" style={{ color: "rgba(255,255,255,0.6)", fontSize: 10, letterSpacing: 1 }}>CASHBACK BALANCE</Text>
                          <Text variant="h1" weight="bold" style={{ color: "#FFFFFF", fontSize: 28, marginTop: 2 }}>{formatCurrency(selectedCustomer.cashbackBalance || 0)}</Text>
                        </View>

                        {/* Card Bottom */}
                        <View row justify="space-between" align="center">
                          <View>
                            <Text variant="caption" style={{ color: "rgba(255,255,255,0.5)", fontSize: 8 }}>CARDHOLDER</Text>
                            <Text variant="bodySm" weight="bold" style={{ color: "#FFFFFF", textTransform: "uppercase" }}>{selectedCustomer.name}</Text>
                          </View>
                          <View align="flex-end">
                            <Text variant="caption" style={{ color: "rgba(255,255,255,0.5)", fontSize: 8 }}>MEMBER SINCE</Text>
                            <Text variant="bodySm" weight="semibold" style={{ color: "#FFFFFF" }}>
                              {new Date(selectedCustomer._creationTime).toLocaleDateString([], { year: "numeric", month: "short" })}
                            </Text>
                          </View>
                        </View>
                      </View>
                    )}

                    {orgDetails?.loyaltyType === "stamps" && (
                      <Card border style={{ padding: Spacing.md, borderColor: theme.border, backgroundColor: theme.surface, borderRadius: Radius["2xl"], gap: Spacing.md }}>
                        <View row align="center" justify="space-between">
                          <View row align="center" gap="sm">
                            <Ticket size={20} color={theme.primary} />
                            <View>
                              <Text variant="bodySm" weight="bold">Stamp Loyalty Card</Text>
                              <Text variant="caption" color="textSecondary">
                                {selectedCustomer.loyaltyStamps || 0} of {orgDetails.loyaltyStampsGoal || 9} stamps collected
                              </Text>
                            </View>
                          </View>
                          <View bg="primaryLight" paddingX="sm" paddingY="xs" rounded="full">
                            <Text variant="caption" weight="bold" color="primaryText" style={{ fontSize: 10 }}>
                              Joined {new Date(selectedCustomer._creationTime).toLocaleDateString([], { year: "numeric", month: "short" })}
                            </Text>
                          </View>
                        </View>

                        <View style={{ height: 1, backgroundColor: theme.border }} />

                        {/* Stamp grid */}
                        <View row style={{ flexWrap: "wrap", gap: Spacing.sm, marginVertical: Spacing.xs, justifyContent: "flex-start" }}>
                          {Array.from({ length: orgDetails.loyaltyStampsGoal || 9 }).map((_, index) => {
                            const slotNum = index + 1;
                            const isStamped = slotNum <= (selectedCustomer.loyaltyStamps || 0);
                            const isLast = slotNum === (orgDetails.loyaltyStampsGoal || 9);

                            return (
                              <View 
                                key={index} 
                                centered 
                                style={{
                                  width: 44,
                                  height: 44,
                                  borderRadius: Radius.full,
                                  borderWidth: 1.5,
                                  backgroundColor: isStamped 
                                    ? theme.primaryLight 
                                    : (isLast ? theme.warningLight : theme.panel),
                                  borderColor: isStamped 
                                    ? theme.primary 
                                    : (isLast ? theme.warning : theme.border),
                                  borderStyle: isStamped || isLast ? "solid" : "dashed",
                                }}
                              >
                                {isStamped ? (
                                  <Check size={16} color={theme.primary} strokeWidth={3} />
                                ) : isLast ? (
                                  <Gift size={16} color={theme.warningText} />
                                ) : (
                                  <Text variant="caption" color="textMuted" weight="bold">
                                    {slotNum}
                                  </Text>
                                )}
                              </View>
                            );
                          })}
                        </View>

                        <Text variant="caption" color="textMuted">
                          Collect stamps to redeem your free reward on your next checkout!
                        </Text>
                      </Card>
                    )}
                  </View>
                )}

                {activeDetailsTab === "orders" && (
                  <View gap="md">
                    <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
                      <Text variant="bodySm" weight="bold">Loyalty Visits & Order History</Text>
                      <View style={{ height: 1, backgroundColor: theme.border }} />
                      {customerOrders.length === 0 ? (
                        <View centered style={{ paddingVertical: Spacing.xl }}>
                          <History size={32} color={theme.textMuted} />
                          <Text variant="caption" color="textMuted" style={{ marginTop: Spacing.sm, textAlign: "center" }}>
                            No orders or visits registered to this customer.
                          </Text>
                        </View>
                      ) : (
                        customerOrders.map((order: any, index: number) => (
                          <View key={order._id} style={{ borderBottomWidth: index === customerOrders.length - 1 ? 0 : 1, borderBottomColor: theme.border, paddingVertical: Spacing.md }}>
                            <View row justify="space-between" align="center">
                              <Text variant="bodySm" weight="bold">Order #{order._id.substring(order._id.length - 6).toUpperCase()}</Text>
                              <Text variant="bodySm" weight="bold" color="primaryText">{formatCurrency(order.total)}</Text>
                            </View>
                            <View row justify="space-between" align="center" style={{ marginTop: 6 }}>
                              <Text variant="caption" color="textSecondary">
                                {new Date(order.localCreatedAt || order._creationTime).toLocaleString([], { dateStyle: "short", timeStyle: "short" })} • {order.paymentMethod ? order.paymentMethod.toUpperCase() : "N/A"}
                              </Text>
                              <View row gap="xs" align="center">
                                {order.loyaltyPointsRedeemed && order.loyaltyPointsRedeemed > 0 ? (
                                  <View bg="warningLight" paddingX="xs" paddingY="xs" rounded="xl">
                                    <Text variant="caption" color="warningText" weight="bold" style={{ fontSize: 9 }}>Redeemed {order.loyaltyPointsRedeemed} Pts</Text>
                                  </View>
                                ) : order.loyaltyDiscount && order.loyaltyDiscount > 0 ? (
                                  <View bg="warningLight" paddingX="xs" paddingY="xs" rounded="xl">
                                    <Text variant="caption" color="warningText" weight="bold" style={{ fontSize: 9 }}>Saved {formatCurrency(order.loyaltyDiscount)}</Text>
                                  </View>
                                ) : order.cashbackRedeemed && order.cashbackRedeemed > 0 ? (
                                  <View bg="warningLight" paddingX="xs" paddingY="xs" rounded="xl">
                                    <Text variant="caption" color="warningText" weight="bold" style={{ fontSize: 9 }}>Used {formatCurrency(order.cashbackRedeemed)}</Text>
                                  </View>
                                ) : null}
                                {order.paymentMethod !== "loyalty" && (
                                  <View bg="successLight" paddingX="xs" paddingY="xs" rounded="xl">
                                    <Text variant="caption" color="successText" weight="bold" style={{ fontSize: 9 }}>
                                      {orgDetails?.loyaltyType === "stamps" ? "+1 Stamp"
                                        : orgDetails?.loyaltyType === "cashback" ? `+${formatCurrency(order.total * ((orgDetails.loyaltyCashbackRate || 0) / 100))}`
                                        : `+${Math.floor(order.total * (orgDetails?.loyaltyPointsRatio || 1))} Pts`} Earned
                                    </Text>
                                  </View>
                                )}
                              </View>
                            </View>
                          </View>
                        ))
                      )}
                    </Card>
                  </View>
                )}

                {activeDetailsTab === "book" && (
                  <View gap="md">
                    {(() => {
                      const currentBalance = selectedCustomer.creditBalance || 0;
                      const hasDebt = currentBalance > 0;
                      const walletCredit = currentBalance < 0 ? Math.abs(currentBalance) : 0;
                      const limitCap = selectedCustomer.creditLimit || 0;
                      
                      const cardBg = hasDebt 
                        ? (isDark ? "#2A1F0D" : "#FFFBEB") 
                        : (walletCredit > 0 ? (isDark ? "#062419" : "#F0FDF4") : (isDark ? "#111827" : "#F9FAFB"));
                      const cardBorderColor = hasDebt 
                        ? theme.warning 
                        : (walletCredit > 0 ? theme.success : theme.border);
                      const iconColor = hasDebt 
                        ? theme.warningText 
                        : (walletCredit > 0 ? theme.successText : theme.textSecondary);
                      const headerTitle = hasDebt 
                        ? "Credit Account Summary" 
                        : (walletCredit > 0 ? "Credit Wallet Summary" : "Credit Profile Status");

                      const limitBarPercent = hasDebt ? Math.min(100, (currentBalance / (limitCap || 1)) * 100) : 0;

                      return (
                        <Card border style={[styles.creditCard, { borderColor: cardBorderColor, backgroundColor: cardBg, gap: Spacing.xs }]}>
                          <View row align="center" gap="sm">
                            {hasDebt ? (
                              <CreditCard size={18} color={iconColor} />
                            ) : walletCredit > 0 ? (
                              <Sparkles size={18} color={iconColor} />
                            ) : (
                              <CreditCard size={18} color={iconColor} />
                            )}
                            <Text variant="bodySm" weight="bold" color="text">{headerTitle}</Text>
                          </View>
                          <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />
                          
                          <View row justify="space-between" align="center">
                            <Text variant="bodySm" color="textSecondary" weight="medium">Outstanding Debt:</Text>
                            <Text variant="body" weight="bold" color={hasDebt ? "warningText" : "textSecondary"} style={{ fontSize: 18 }}>
                              {formatCurrency(hasDebt ? currentBalance : 0)}
                            </Text>
                          </View>

                          {walletCredit > 0 && (
                            <View row justify="space-between" align="center" style={{ marginTop: 2 }}>
                              <Text variant="bodySm" color="textSecondary" weight="medium">Wallet Balance (Credit):</Text>
                              <Text variant="body" weight="bold" color="successText" style={{ fontSize: 18 }}>
                                {formatCurrency(walletCredit)}
                              </Text>
                            </View>
                          )}

                          <View row justify="space-between" align="center" style={{ marginTop: 2 }}>
                            <Text variant="caption" color="textSecondary" weight="medium">Allowable Limit Cap:</Text>
                            <Text variant="bodySm" weight="semibold">{formatCurrency(limitCap)}</Text>
                          </View>

                          <View style={styles.limitBarTrack}>
                            <View style={[styles.limitBarFill, { backgroundColor: hasDebt ? theme.warning : theme.success, width: `${limitBarPercent}%` }]} />
                          </View>
                        </Card>
                      );
                    })()}

                    <View row gap="sm" style={{ width: "100%", marginVertical: Spacing.xs }}>
                      <Button variant="solid" color="success" size="md" label="Repayment" style={{ flex: 1, height: 44, borderRadius: Radius.xl }} onPress={() => { setCreditPopupType("repayment"); setCreditPopupAmount(""); setCreditPopupOpen(true); }} />
                      <Button variant="solid" color="primary" size="md" label="Charge" style={{ flex: 1, height: 44, borderRadius: Radius.xl }} onPress={() => { setCreditPopupType("charge"); setCreditPopupAmount(""); setCreditPopupOpen(true); }} />
                      <Button variant="soft" color="neutral" size="md" label="Set Limit" style={{ flex: 1, height: 44, borderRadius: Radius.xl }} onPress={() => { setCreditPopupType("limit"); setCreditPopupAmount(selectedCustomer.creditLimit !== undefined ? String(selectedCustomer.creditLimit) : "0"); setCreditPopupOpen(true); }} />
                    </View>

                    <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
                      <Text variant="bodySm" weight="bold">Credit Adjustments Audit Trail</Text>
                      <View style={{ height: 1, backgroundColor: theme.border }} />
                      {!creditTransactions || creditTransactions.length === 0 ? (
                        <View centered style={{ paddingVertical: Spacing.md }}>
                          <Clock size={24} color={theme.textMuted} />
                          <Text variant="caption" color="textMuted" style={{ marginTop: Spacing.xs }}>No adjustments or repayments audited yet.</Text>
                        </View>
                      ) : (
                        creditTransactions.map((tx: any, index: number) => {
                          let typeColor: "primaryText" | "successText" | "warningText" | "textMuted" = "primaryText";
                          let prefix = "";
                          if (tx.type === "repayment") { typeColor = "successText"; prefix = "-"; }
                          else if (tx.type === "charge") { typeColor = "warningText"; prefix = "+"; }
                          else { typeColor = "textMuted"; }

                          return (
                            <View key={tx._id} style={{ borderBottomWidth: index === creditTransactions.length - 1 ? 0 : 1, borderBottomColor: theme.border, paddingBottom: index === creditTransactions.length - 1 ? 0 : Spacing.sm, marginBottom: index === creditTransactions.length - 1 ? 0 : Spacing.sm }}>
                              <View row justify="space-between" align="center">
                                <View row align="center" gap="xs">
                                  <Text variant="bodySm" weight="bold" style={{ color: typeColor }}>{tx.type === "limit_change" ? "LIMIT ADJUSTED" : tx.type.toUpperCase()}</Text>
                                  <Text variant="caption" color="textMuted">by {tx.cashierName}</Text>
                                </View>
                                <Text variant="bodySm" weight="bold" style={{ color: typeColor }}>{prefix} {formatCurrency(tx.amount)}</Text>
                              </View>
                              <View row justify="space-between" align="center" style={{ marginTop: 2 }}>
                                <Text variant="caption" color="textSecondary">{new Date(tx.timestamp).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</Text>
                                <Text variant="caption" color="textMuted">Balance: {formatCurrency(tx.previousBalance)} → {formatCurrency(tx.newBalance)}</Text>
                              </View>
                            </View>
                          );
                        })
                      )}
                    </Card>
                  </View>
                )}

                {activeDetailsTab === "vehicles" && (
                  <View gap="md">
                    <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
                      <View row align="center" justify="space-between" style={{ paddingBottom: Spacing.xs }}>
                        <Text variant="bodySm" weight="bold">Vehicles</Text>
                        <Button variant="soft" color="primary" size="sm" label="Add Vehicle" iconLeft={<Plus size={14} color={theme.primary} />} onPress={() => { setVehiclePlateInput(""); setVehicleModelInput(""); setVehiclePopupOpen(true); }} style={{ borderRadius: Radius.lg, height: 32 }} />
                      </View>
                      <View style={{ height: 1, backgroundColor: theme.border }} />
                      {editVehicles.length === 0 ? (
                        <View centered style={{ paddingVertical: Spacing.xl }}>
                          <History size={32} color={theme.textMuted} />
                          <Text variant="caption" color="textMuted" style={{ marginTop: Spacing.sm, textAlign: "center" }}>No vehicles registered yet.</Text>
                        </View>
                      ) : (
                        editVehicles.map((v, index) => (
                          <View key={v.plate} style={{ borderBottomWidth: index === editVehicles.length - 1 ? 0 : 1, borderBottomColor: theme.border, paddingVertical: Spacing.md }}>
                            <View row justify="space-between" align="center">
                              <Text variant="bodySm" weight="bold">{v.plate}</Text>
                              <TouchableOpacity activeOpacity={0.7} onPress={() => handleRemoveVehicleFromCustomer(v.plate)} style={{ backgroundColor: theme.errorLight, width: 28, height: 28, borderRadius: Radius.full, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border }}>
                                <Trash2 size={12} color={theme.error} />
                              </TouchableOpacity>
                            </View>
                            <View row justify="space-between" align="center" style={{ marginTop: 2 }}>
                              <Text variant="caption" color="textSecondary">{v.model || "Unknown Model"}</Text>

                            </View>
                          </View>
                        ))
                      )}
                    </Card>
                  </View>
                )}

                {activeDetailsTab === "info" && (
                  <View gap="md">
                    <View align="center" gap="xs" style={{ marginVertical: Spacing.xs }}>
                      {editPreviewUri ? (
                        <View relative style={{ width: 84, height: 84, borderRadius: 42, overflow: "hidden" }}>
                          <RNImage source={{ uri: editPreviewUri }} style={{ width: "100%", height: "100%" }} />
                          <TouchableOpacity onPress={selectCustomerPhoto} disabled={isUploading} style={{ position: "absolute", bottom: 0, width: "100%", height: 28, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" }}>
                            <Camera size={10} color="white" />
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <TouchableOpacity activeOpacity={0.8} onPress={selectCustomerPhoto} disabled={isUploading} style={{ width: 84, height: 84, borderRadius: 42, borderWidth: 1.5, borderColor: theme.primary, borderStyle: "dashed", backgroundColor: theme.panel, justifyContent: "center", alignItems: "center" }}>
                          {isUploading ? <ActivityIndicator size="small" color={theme.primary} /> : <><Camera size={20} color={theme.primary} /><Text variant="caption" style={{ fontSize: 8 }} color="primaryText">ADD PHOTO</Text></>}
                        </TouchableOpacity>
                      )}
                    </View>

                    <Input label="Customer Full Name" placeholder="e.g. Jack Ndlovu" value={editName} onChangeText={(val) => { setEditName(val); if (editErrors.name) setEditErrors(prev => ({ ...prev, name: "" })); }} error={editErrors.name} iconLeft={<User size={14} color={theme.textMuted} />} />
                    <PhoneInput label="Phone Number" value={editPhone} onChangeText={(formatted, raw, country) => { setEditPhone(formatted); setEditRawPhone(raw); setEditSelectedCountry(country); if (editErrors.phone) setEditErrors(prev => ({ ...prev, phone: "" })); }} error={editErrors.phone} />
                    <Input label="Email Address (Optional)" placeholder="e.g. jack@gmail.com" value={editEmail} onChangeText={setEditEmail} error={editErrors.email} keyboardType="email-address" autoCapitalize="none" iconLeft={<Mail size={14} color={theme.textMuted} />} />

                    <View row gap="sm" style={{ marginTop: Spacing.md }}>
                      <Button variant="solid" color="primary" loading={isSubmitting} iconLeft={<Save size={18} color="white" />} label="Save Profile Modifications" onPress={handleEditCustomer} style={{ flex: 1, height: 48, borderRadius: Radius.xl }} />
                    </View>
                  </View>
                )}
              </ScrollView>
            </KeyboardAvoidingView>
          )}

          {/* Credit Popup */}
          <Modal visible={creditPopupOpen} animationType="fade" transparent={true} onRequestClose={() => setCreditPopupOpen(false)}>
            <View flex style={{ backgroundColor: "rgba(0,0,0,0.5)", padding: Spacing.lg, justifyContent: "flex-start", alignItems: "center", paddingTop: Platform.OS === "ios" ? 120 : 80 }}>
              <Card border style={{ width: "100%", maxWidth: 380, padding: Spacing.lg, borderColor: theme.border, backgroundColor: theme.background, gap: Spacing.md }}>
                <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
                  <Text variant="body" weight="bold">
                    {creditPopupType === "repayment" ? "Record Debt Repayment" : creditPopupType === "charge" ? "Charge Credit Purchase" : "Adjust Credit Limit Cap"}
                  </Text>
                  <TouchableOpacity onPress={() => setCreditPopupOpen(false)}><X size={16} color={theme.textMuted} /></TouchableOpacity>
                </View>
                <View gap="xs">
                  <Input placeholder="Enter value in Rand" value={creditPopupAmount} onChangeText={setCreditPopupAmount} keyboardType="numeric" iconLeft={<Text variant="caption" weight="bold" color="textSecondary">R</Text>} autoFocus={true} />
                  {creditPopupType !== "limit" && (
                    <View row gap="xs" style={{ flexWrap: "wrap", marginTop: Spacing.xs }}>
                      {["50", "100", "200", "500"].map((preset) => (
                        <TouchableOpacity key={preset} activeOpacity={0.8} onPress={() => setCreditPopupAmount(preset)} style={{ paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderRadius: Radius.lg, borderWidth: 1.5, borderColor: theme.border, backgroundColor: theme.panel }}>
                          <Text variant="caption" weight="bold" color="textSecondary">+{formatCurrency(preset, { compact: true })}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
                <View row gap="sm" style={{ width: "100%", marginTop: Spacing.sm }}>
                  <Button variant="soft" color="neutral" label="Cancel" style={{ flex: 1, borderRadius: Radius.xl }} onPress={() => setCreditPopupOpen(false)} />
                  <Button variant="solid" color={creditPopupType === "repayment" ? "success" : "primary"} loading={isCreditPopupSubmitting} label="Confirm" style={{ flex: 2, borderRadius: Radius.xl }} onPress={handleSubmitCreditPopup} />
                </View>
              </Card>
            </View>
          </Modal>

          {/* Vehicle Popup */}
          <Modal visible={vehiclePopupOpen} animationType="fade" transparent={true} onRequestClose={() => setVehiclePopupOpen(false)}>
            <View flex style={{ backgroundColor: "rgba(0,0,0,0.5)", padding: Spacing.lg, justifyContent: "flex-start", alignItems: "center", paddingTop: Platform.OS === "ios" ? 120 : 80 }}>
              <Card border style={{ width: "100%", maxWidth: 380, padding: Spacing.lg, borderColor: theme.border, backgroundColor: theme.background, gap: Spacing.md }}>
                <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
                  <Text variant="body" weight="bold">Register Vehicle</Text>
                  <TouchableOpacity onPress={() => setVehiclePopupOpen(false)}><X size={16} color={theme.textMuted} /></TouchableOpacity>
                </View>
                <View gap="md">
                  <Input label="License Plate" placeholder="e.g. GP 452 GP" value={vehiclePlateInput} onChangeText={setVehiclePlateInput} autoCapitalize="characters" autoFocus={true} />
                  <Input label="Vehicle Model" placeholder="e.g. Toyota Hilux" value={vehicleModelInput} onChangeText={setVehicleModelInput} />
                </View>
                <View row gap="sm" style={{ width: "100%", marginTop: Spacing.sm }}>
                  <Button variant="soft" color="neutral" label="Cancel" style={{ flex: 1, borderRadius: Radius.xl }} onPress={() => setVehiclePopupOpen(false)} />
                  <Button variant="solid" color="primary" loading={isSubmitting} label="Confirm" style={{ flex: 2, borderRadius: Radius.xl }} onPress={async () => {
                    if (vehiclePlateInput.trim()) {
                      const plate = vehiclePlateInput.trim().toUpperCase();
                      const model = vehicleModelInput.trim();
                      const exists = editVehicles.some(v => v.plate.toUpperCase() === plate);
                      if (exists) {
                        showToast("Vehicle with this plate number already registered", "error");
                        return;
                      }
                      const updated = [...editVehicles, { plate, model }];
                      setEditVehicles(updated);
                      setVehiclePlateInput("");
                      setVehicleModelInput("");
                      setVehiclePopupOpen(false);
                      await saveVehiclesDirectly(updated);
                    } else {
                      showToast("Please enter a valid license plate", "error");
                    }
                  }} />
                </View>
              </Card>
            </View>
          </Modal>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  detailLoyaltyCard: {
    padding: Spacing.md,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: Radius.xl,
  },
  creditCard: {
    padding: Spacing.md,
    borderRadius: Radius["2xl"],
    borderWidth: 1.5,
    gap: Spacing.sm,
  },
  limitBarTrack: {
    width: "100%",
    height: 6,
    borderRadius: Radius.full,
    backgroundColor: "rgba(0,0,0,0.06)",
    marginTop: Spacing.xs,
    overflow: "hidden",
  },
  limitBarFill: {
    height: "100%",
    borderRadius: Radius.full,
  },
});
