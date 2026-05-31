import React, { useState, useMemo } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform, ActivityIndicator, KeyboardAvoidingView, Modal, Image as RNImage } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useMutation } from "convex/react";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";
import { setCachedData } from "@/lib/storage";
import { X, UserPlus, User, Search, Phone, Mail, Coins, Ticket, Sparkles, CreditCard, Save, Plus, ArrowUpRight, Camera, Edit2, Trash2, Clock, History } from "lucide-react-native";
import * as ImagePicker from "expo-image-picker";

// UI System Components & Theme
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Avatar } from "@/components/ui/Avatar";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../../convex/_generated/api";
import { Tabs } from "@/components/ui/Tabs";
import { PhoneInput } from "@/components/ui/PhoneInput";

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
  
  // Offline and Sync hooks
  const { isOnline } = useConnection();
  const { addOfflineOpToQueue } = useSync();
  
  // Active tenant organization context
  const { activeOrgId } = useOrganization();

  // Queries & Mutations with offline AsyncStorage cache fallback
  const { data: customerList, isOfflineData: isCustomersOffline } = useOfflineQuery<Customer[]>(
    api.customers.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:customers:${activeOrgId}`
  );

  const orgDetails = useQuery(
    api.organisations.get,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
  );

  const ordersList = useQuery(
    api.orders.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any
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
          return {
            ...c,
            name: args.name,
            phone: args.phone,
            email: args.email,
            imageUrl: args.imageUrl,
            vehicles: args.vehicles,
          };
        }
        return c;
      }) as unknown as Customer[];
      await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
      setSelectedCustomer(prev => prev ? {
        ...prev,
        name: args.name,
        phone: args.phone,
        email: args.email,
        imageUrl: args.imageUrl,
        vehicles: args.vehicles,
      } : null);
    }
  });

  const { mutate: updateCreditLimit } = useOfflineMutation(api.customers.updateCreditLimit, {
    offlineOp: { type: "customer_credit_limit", mutationName: "api.customers.updateCreditLimit" },
    onOfflineQueue: async (args) => {
      const currentCustomers = customerList || [];
      const updatedCustomers = currentCustomers.map(c => {
        if (c._id === args.customerId) {
          return { ...c, creditLimit: args.creditLimit };
        }
        return c;
      }) as unknown as Customer[];
      await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
      setSelectedCustomer(prev => prev ? { ...prev, creditLimit: args.creditLimit } : null);
    }
  });

  const { mutate: recordPayment } = useOfflineMutation(api.customers.recordPayment, {
    offlineOp: { type: "customer_repay", mutationName: "api.customers.recordPayment" },
    onOfflineQueue: async (args) => {
      const currentCustomers = customerList || [];
      const targetCustomer = currentCustomers.find(c => c._id === args.customerId);
      if (targetCustomer) {
        const currentDebt = targetCustomer.creditBalance || 0;
        const newDebt = Math.max(0, currentDebt - args.amount);
        const updatedCustomers = currentCustomers.map(c => {
          if (c._id === args.customerId) {
            return { ...c, creditBalance: newDebt };
          }
          return c;
        }) as unknown as Customer[];
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
        setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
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
          if (c._id === args.customerId) {
            return { ...c, creditBalance: newDebt };
          }
          return c;
        }) as unknown as Customer[];
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
        setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
      }
    }
  });

  // Sub-modal overlay states
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [vehiclePopupOpen, setVehiclePopupOpen] = useState(false);

  // Edit Customer Modal Form States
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

  // Credit Popup Form States
  const [creditPopupOpen, setCreditPopupOpen] = useState(false);
  const [creditPopupType, setCreditPopupType] = useState<"charge" | "repayment" | "limit">("repayment");
  const [creditPopupAmount, setCreditPopupAmount] = useState("");
  const [isCreditPopupSubmitting, setIsCreditPopupSubmitting] = useState(false);

  // Credit audit timeline query
  const creditTransactions = useQuery(
    api.customers.listCreditTransactions,
    activeOrgId && selectedCustomer ? { organisationId: activeOrgId as any, customerId: selectedCustomer._id as any } : "skip" as any
  );

  // Customer loyalty orders query
  const customerOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    return (ordersList || []).filter((o: any) => o.customerId === selectedCustomer._id);
  }, [ordersList, selectedCustomer]);

  // Search State
  const [searchQuery, setSearchQuery] = useState("");

  // Add Customer Form States
  const [name, setName] = useState("");
  const [phone, setPhone] = useState(""); 
  const [rawPhone, setRawPhone] = useState("");
  const [selectedCountry, setSelectedCountry] = useState<any>({ code: "+27", flag: "🇿🇦", name: "South Africa" });
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});

  // Credit Transaction States
  const [paymentAmount, setPaymentAmount] = useState("");
  const [limitAmount, setLimitAmount] = useState("");
  const [purchaseAmount, setPurchaseAmount] = useState("");
  const [isTransacting, setIsTransacting] = useState(false);
  const [activeDetailsTab, setActiveDetailsTab] = useState<"loyalty" | "orders" | "book" | "vehicles" | "info">("loyalty");

  const resetAddForm = () => {
    setName("");
    setPhone("");
    setRawPhone("");
    setEmail("");
    setAddErrors({});
  };

  const handleOpenAdd = () => {
    resetAddForm();
    setAddModalOpen(true);
  };

  const handleOpenDetails = (customer: Customer) => {
    setSelectedCustomer(customer);
    setLimitAmount(customer.creditLimit !== undefined ? String(customer.creditLimit) : "0");
    setPaymentAmount("");
    setPurchaseAmount("");
    
    // Pre-populate edit states for the "Info" direct editing tab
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

  const handleOpenEdit = () => {
    setActiveDetailsTab("info");
  };

  const handleCloseDetails = () => {
    setDetailsModalOpen(false);
    setSelectedCustomer(null);
  };


  // Create Customer profile
  const handleCreateCustomer = async () => {
    if (!activeOrgId) {
      showToast("No active organisation selected", "error");
      return;
    }

    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = "Customer name is required";
    
    if (rawPhone.trim() && rawPhone.trim().length < 9) {
      nextErrors.phone = "Invalid phone number";
    }

    if (Object.keys(nextErrors).length > 0) {
      setAddErrors(nextErrors);
      showToast("Please fix the validation errors", "error");
      return;
    }

    setAddErrors({});
    setIsSubmitting(true);

    try {
      const tempCustomerId = `offline_cust_${Date.now()}`;
      const cleanRawPhone = rawPhone.trim();
      const phoneClean = cleanRawPhone
        ? (cleanRawPhone.startsWith("0") 
            ? `${selectedCountry.code}${cleanRawPhone.slice(1)}` 
            : `${selectedCountry.code}${cleanRawPhone}`)
        : undefined;

      const payload = {
        organisationId: activeOrgId as any,
        name: name.trim(),
        phone: phoneClean,
        tempCustomerId,
      };

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("customer_create", "api.customers.create", payload);

        // Optimistic local cache update
        const currentCustomers = customerList || [];
        const localCustomer = {
          _id: tempCustomerId,
          _creationTime: Date.now(),
          organisationId: activeOrgId,
          name: name.trim(),
          phone: phoneClean,
          loyaltyPoints: 0,
          loyaltyStamps: 0,
          cashbackBalance: 0,
          creditLimit: 0,
          creditBalance: 0,
        } as Customer;

        const { setCachedData } = require("@/lib/storage");
        await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);

        showToast(`Customer ${name} registered locally (operating offline) 👥`, "success");
        setAddModalOpen(false);
        resetAddForm();
        
        // Go straight to details for the offline customer
        handleOpenDetails(localCustomer);
        return;
      }

      const res = await createCustomer(payload);
      if (res !== "queued_offline" && typeof res === "string") {
        showToast(`Customer ${name} registered successfully`, "success");
        
        const localCustomer = {
          _id: res,
          _creationTime: Date.now(),
          organisationId: activeOrgId,
          name: name.trim(),
          phone: phoneClean,
          loyaltyPoints: 0,
          loyaltyStamps: 0,
          cashbackBalance: 0,
          creditLimit: 0,
          creditBalance: 0,
        } as Customer;
        
        setAddModalOpen(false);
        resetAddForm();
        
        // Go straight to details for the newly created customer
        handleOpenDetails(localCustomer);
      } else {
        setAddModalOpen(false);
        resetAddForm();
      }
    } catch (err: any) {
      showToast(err.message || "Failed to register customer", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit the popup credit forms (Charge, Repay, Limit)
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
        const payload = {
          organisationId: activeOrgId as any,
          customerId: selectedCustomer._id as any,
          creditLimit: amountNum,
        };
        if (!isOnline) {
          await addOfflineOpToQueue("customer_credit_limit", "api.customers.updateCreditLimit", payload);
          const currentCustomers = customerList || [];
          const updatedCustomers = currentCustomers.map(c => {
            if (c._id === selectedCustomer._id) return { ...c, creditLimit: amountNum };
            return c;
          });
          const { setCachedData } = require("@/lib/storage");
          await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
          setSelectedCustomer(prev => prev ? { ...prev, creditLimit: amountNum } : null);
          showToast(`Credit limit updated locally to R${amountNum.toFixed(2)} 💳`, "success");
        } else {
          await updateCreditLimit(payload);
          setSelectedCustomer(prev => prev ? { ...prev, creditLimit: amountNum } : null);
          showToast(`Credit limit updated to R${amountNum.toFixed(2)}`, "success");
        }
      } else if (creditPopupType === "repayment") {
        const payload = {
          organisationId: activeOrgId as any,
          customerId: selectedCustomer._id as any,
          amount: amountNum,
        };
        const currentDebt = selectedCustomer.creditBalance || 0;
        const newDebt = Math.max(0, currentDebt - amountNum);
        if (!isOnline) {
          await addOfflineOpToQueue("customer_repay", "api.customers.recordPayment", payload);
          const currentCustomers = customerList || [];
          const updatedCustomers = currentCustomers.map(c => {
            if (c._id === selectedCustomer._id) return { ...c, creditBalance: newDebt };
            return c;
          });
          const { setCachedData } = require("@/lib/storage");
          await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
          setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
          showToast(`Payment of R${amountNum.toFixed(2)} recorded locally 💵`, "success");
        } else {
          await recordPayment(payload);
          setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
          showToast(`Payment of R${amountNum.toFixed(2)} recorded successfully`, "success");
        }
      } else if (creditPopupType === "charge") {
        const currentDebt = selectedCustomer.creditBalance || 0;
        const newDebt = currentDebt + amountNum;
        const limit = selectedCustomer.creditLimit || 0;
        if (newDebt > limit) {
          showToast(`Transaction denied: Credit limit of R${limit.toFixed(2)} exceeded`, "error");
          setIsCreditPopupSubmitting(false);
          return;
        }
        const payload = {
          organisationId: activeOrgId as any,
          customerId: selectedCustomer._id as any,
          amount: amountNum,
        };
        if (!isOnline) {
          await addOfflineOpToQueue("customer_charge", "api.customers.adjustDebt", payload);
          const currentCustomers = customerList || [];
          const updatedCustomers = currentCustomers.map(c => {
            if (c._id === selectedCustomer._id) return { ...c, creditBalance: newDebt };
            return c;
          });
          const { setCachedData } = require("@/lib/storage");
          await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
          setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
          showToast(`R${amountNum.toFixed(2)} credit purchase recorded locally 🛍️`, "success");
        } else {
          await adjustDebt(payload);
          setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
          showToast(`R${amountNum.toFixed(2)} credit purchase recorded!`, "success");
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

  // Select custom customer profile photo using image picker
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
        headers: {
          "Content-Type": blob.type || "image/jpeg",
        },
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

  // Helper to save vehicle updates directly to backend database
  const saveVehiclesDirectly = async (updatedVehicles: { plate: string; model: string }[]) => {
    if (!selectedCustomer || !activeOrgId) return;
    setIsSubmitting(true);
    try {
      const cleanRawPhone = editRawPhone.trim();
      const phoneClean = cleanRawPhone
        ? (cleanRawPhone.startsWith("0") 
            ? `${editSelectedCountry.code}${cleanRawPhone.slice(1)}` 
            : `${editSelectedCountry.code}${cleanRawPhone}`)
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
        const updatedCustomers = currentCustomers.map(c => {
          if (c._id === selectedCustomer._id) {
            return {
              ...c,
              vehicles: updatedVehicles,
            };
          }
          return c;
        });
        const { setCachedData } = require("@/lib/storage");
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
        setSelectedCustomer(prev => prev ? {
          ...prev,
          vehicles: updatedVehicles,
        } : null);
        showToast("Vehicles list updated locally 🚗", "success");
      } else {
        await updateCustomer(payload);
        setSelectedCustomer(prev => prev ? {
          ...prev,
          vehicles: updatedVehicles,
        } : null);
        showToast("Vehicles list updated successfully", "success");
      }
    } catch (e: any) {
      showToast(e.message || "Failed to update vehicles list", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Add vehicles directly to customer profile
  const handleAddVehicleToCustomer = async (plate: string, model: string) => {
    if (!plate.trim()) return;
    const exists = editVehicles.some(v => v.plate.toUpperCase() === plate.trim().toUpperCase());
    if (exists) {
      showToast("Vehicle with this plate number already registered", "error");
      return;
    }
    const updated = [...editVehicles, { plate: plate.trim().toUpperCase(), model: model.trim() }];
    setEditVehicles(updated);
    await saveVehiclesDirectly(updated);
  };

  // Remove vehicle directly from customer profile
  const handleRemoveVehicleFromCustomer = async (plate: string) => {
    const updated = editVehicles.filter(v => v.plate.toUpperCase() !== plate.toUpperCase());
    setEditVehicles(updated);
    await saveVehiclesDirectly(updated);
  };

  // Handle Edit Customer profile submission
  const handleEditCustomer = async () => {
    if (!selectedCustomer || !activeOrgId) return;

    const nextErrors: Record<string, string> = {};
    if (!editName.trim()) nextErrors.name = "Customer name is required";
    if (editRawPhone.trim() && editRawPhone.trim().length < 9) {
      nextErrors.phone = "Invalid phone number";
    }
    if (editEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editEmail.trim())) {
      nextErrors.email = "Invalid email format";
    }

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
        ? (cleanRawPhone.startsWith("0") 
            ? `${editSelectedCountry.code}${cleanRawPhone.slice(1)}` 
            : `${editSelectedCountry.code}${cleanRawPhone}`)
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
          if (c._id === selectedCustomer._id) {
            return {
              ...c,
              name: editName.trim(),
              phone: phoneClean,
              email: editEmail.trim() || undefined,
              imageUrl: editImageUrl || undefined,
              vehicles: editVehicles,
              imageSignedUrl: editPreviewUri || undefined,
            };
          }
          return c;
        });
        const { setCachedData } = require("@/lib/storage");
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
        setSelectedCustomer(prev => prev ? {
          ...prev,
          name: editName.trim(),
          phone: phoneClean,
          email: editEmail.trim() || undefined,
          imageUrl: editImageUrl || undefined,
          vehicles: editVehicles,
          imageSignedUrl: editPreviewUri || undefined,
        } : null);
        showToast("Customer profile updated locally 👥", "success");
      } else {
        await updateCustomer(payload);
        setSelectedCustomer(prev => prev ? {
          ...prev,
          name: editName.trim(),
          phone: phoneClean,
          email: editEmail.trim() || undefined,
          imageUrl: editImageUrl || undefined,
          vehicles: editVehicles,
          imageSignedUrl: editPreviewUri || undefined,
        } : null);
        showToast("Customer profile updated successfully", "success");
      }
    } catch (e: any) {
      showToast(e.message || "Failed to update profile", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Search filter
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
      {/* Header bar */}
      <View 
        row 
        align="center" 
        justify="space-between" 
        paddingX="lg" 
        paddingY="md"
        border="bottom"
        style={{ height: 60, borderBottomColor: theme.border }}
      >
        <View>
          <View row align="center" gap="sm">
            <Text variant="h3" weight="bold">Customers</Text>
            {!isOnline && (
              <View 
                bg="warningLight" 
                paddingX="sm" 
                paddingY="xs" 
                rounded="full" 
                style={{ borderWidth: 1, borderColor: theme.warning }}
              >
                <Text variant="caption" weight="bold" color="warningText" style={{ fontSize: 9 }}>
                  Offline Mode ⚠️
                </Text>
              </View>
            )}
          </View>
        </View>
        <Button 
          variant="solid" 
          size="sm" 
          iconLeft={<Plus size={16} color="white" />}
          label="Add Customer"
          onPress={handleOpenAdd}
          style={{ borderRadius: Radius.xl }}
        />
      </View>

      {/* Search Input bar */}
      <View paddingX="lg" style={{ marginTop: Spacing.md }}>
        <Input
          placeholder="Search customer by name or phone..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          iconLeft={<Search size={16} color={theme.textMuted} />}
        />
      </View>

      {/* Main Customers List */}
      <ScrollView 
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: Spacing.lg, paddingBottom: Spacing.xl + 80, gap: Spacing.md }}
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
          filteredCustomers?.map((customer) => {
            const hasDebt = (customer.creditBalance || 0) > 0;
            const outstandingDebt = customer.creditBalance || 0;

            return (
              <TouchableOpacity
                key={customer._id}
                activeOpacity={0.8}
                onPress={() => handleOpenDetails(customer)}
              >
                <Card 
                  border 
                  style={[
                    styles.rosterCard, 
                    { 
                      borderColor: theme.border, 
                      backgroundColor: theme.surface 
                    }
                  ]}
                >
                  <View row align="center" gap="md" style={{ width: "100%" }}>
                    {customer.imageSignedUrl ? (
                      <RNImage
                        source={{ uri: customer.imageSignedUrl }}
                        style={{ width: 44, height: 44, borderRadius: 22 }}
                      />
                    ) : (
                      <Avatar name={customer.name} size="md" />
                    )}
                    
                    <View flex gap="xs">
                      <View row align="center" justify="space-between">
                        <Text variant="body" weight="bold" color="text" style={{ flex: 1, marginRight: Spacing.sm }}>
                          {customer.name}
                        </Text>
                        
                        <View row gap="xs" align="center">
                          {/* CRM Loyalty indicators top aligned */}
                          {orgDetails?.loyaltyType === "stamps" && customer.loyaltyStamps !== undefined && customer.loyaltyStamps > 0 && (
                            <View 
                              row 
                              align="center" 
                              gap="xs"
                              rounded="full"
                              paddingX="sm"
                              paddingY="xs"
                              bg="primaryLight"
                            >
                              <Ticket size={10} color={theme.primary} />
                              <Text variant="caption" weight="bold" style={{ color: theme.primaryText, fontSize: 10 }}>
                                {customer.loyaltyStamps} Stamps
                              </Text>
                            </View>
                          )}
                          {orgDetails?.loyaltyType === "points" && customer.loyaltyPoints !== undefined && customer.loyaltyPoints > 0 && (
                            <View 
                              row 
                              align="center" 
                              gap="xs"
                              rounded="full"
                              paddingX="sm"
                              paddingY="xs"
                              bg="primaryLight"
                            >
                              <Coins size={10} color={theme.primary} />
                              <Text variant="caption" weight="bold" style={{ color: theme.primaryText, fontSize: 10 }}>
                                {customer.loyaltyPoints} Pts
                              </Text>
                            </View>
                          )}
                          {orgDetails?.loyaltyType === "cashback" && customer.cashbackBalance !== undefined && customer.cashbackBalance > 0 && (
                            <View 
                              row 
                              align="center" 
                              gap="xs"
                              rounded="full"
                              paddingX="sm"
                              paddingY="xs"
                              bg="successLight"
                            >
                              <Sparkles size={10} color={theme.success} />
                              <Text variant="caption" weight="bold" style={{ color: theme.successText, fontSize: 10 }}>
                                R {customer.cashbackBalance.toFixed(2)}
                              </Text>
                            </View>
                          )}

                          {hasDebt && (
                            <View 
                              rounded="full" 
                              paddingX="sm" 
                              paddingY="xs"
                              bg="warningLight"
                            >
                              <Text variant="caption" weight="bold" style={{ color: theme.warningText, fontSize: 10 }}>
                                Owes R {outstandingDebt.toFixed(2)}
                              </Text>
                            </View>
                          )}
                        </View>
                      </View>

                      <View row align="center" justify="space-between" style={{ marginTop: 2 }}>
                        <View row align="center" gap="xs">
                          <Phone size={10} color={theme.textMuted} />
                          <Text variant="caption" color="textSecondary">
                            {customer.phone || "No phone linked"}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>
                </Card>
              </TouchableOpacity>
            )
          })
        )}
      </ScrollView>


      {/* Add Customer Overlay Modal using React Native Modal with premium PhoneInput */}
      {/* Add Customer Overlay Modal as a beautiful centered popup dialog */}
      <Modal
        visible={addModalOpen}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setAddModalOpen(false)}
        onDismiss={() => setAddModalOpen(false)}
      >
        <View 
          flex 
          centered 
          style={{ 
            backgroundColor: "rgba(0,0,0,0.5)", 
            padding: Spacing.lg 
          }}
        >
          <Card 
            border 
            style={{ 
              width: "100%", 
              maxWidth: 380, 
              padding: Spacing.lg, 
              borderColor: theme.border,
              backgroundColor: theme.background,
              gap: Spacing.md
            }}
          >
            {/* PopUp Header */}
            <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
              <View>
                <Text variant="body" weight="bold">Register Customer</Text>
              </View>
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => setAddModalOpen(false)}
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
            
            <ScrollView 
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: Spacing.md }}
              keyboardShouldPersistTaps="handled"
            >
              <Input
                label="Customer Full Name"
                placeholder="e.g. Jack Ndlovu"
                value={name}
                onChangeText={(val) => {
                  setName(val);
                  if (addErrors.name) setAddErrors(prev => ({ ...prev, name: "" }));
                }}
                error={addErrors.name}
                iconLeft={<User size={14} color={theme.textMuted} />}
                autoFocus={true}
              />

              <PhoneInput
                label="Phone Number"
                value={phone}
                onChangeText={(formatted, raw, country) => {
                  setPhone(formatted);
                  setRawPhone(raw);
                  setSelectedCountry(country);
                  if (addErrors.phone) setAddErrors(prev => ({ ...prev, phone: "" }));
                }}
                error={addErrors.phone}
              />

              <Button
                size="lg"
                variant="solid"
                color="primary"
                loading={isSubmitting}
                iconLeft={<Save size={18} color="white" />}
                label="Provision Customer Profile"
                onPress={handleCreateCustomer}
                style={{ borderRadius: Radius.xl, height: 48, marginTop: Spacing.sm }}
              />
            </ScrollView>
          </Card>
        </View>
      </Modal>

      {/* Customer Details Modal using React Native Modal with solid Tabs */}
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
              {/* Header info display with image & Edit action */}
              <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
                <View row align="center" gap="md">
                  {selectedCustomer.imageSignedUrl ? (
                    <RNImage
                      source={{ uri: selectedCustomer.imageSignedUrl }}
                      style={{ width: 48, height: 48, borderRadius: 24 }}
                    />
                  ) : (
                    <Avatar name={selectedCustomer.name} size="md" />
                  )}
                  <View>
                    <Text variant="h3" weight="bold">{selectedCustomer.name}</Text>
                    <Text variant="caption" color="textSecondary">{selectedCustomer.phone || "No phone linked"}</Text>
                  </View>
                </View>
                <View row align="center" gap="xs">
                  <TouchableOpacity 
                    activeOpacity={0.7}
                    onPress={handleCloseDetails}
                    style={{ 
                      backgroundColor: theme.panel, 
                      width: 32, 
                      height: 32, 
                      borderRadius: Radius.full, 
                      alignItems: "center", 
                      justifyContent: "center",
                      borderWidth: 1,
                      borderColor: theme.border
                    }}
                  >
                    <X size={16} color={theme.text} />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Tabs Navigation for Customer Details (without icons) */}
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
 
              {/* Content scroll area */}
              <ScrollView 
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}
                keyboardShouldPersistTaps="handled"
              >
                {activeDetailsTab === "loyalty" && (
                  <View gap="md">
                    {/* Customer Information Card */}
                    <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
                      <Text variant="bodySm" weight="bold">Customer Details</Text>
                      <View style={{ height: 1, backgroundColor: theme.border }} />
                      
                      <View row justify="space-between" align="center">
                        <Text variant="caption" color="textSecondary">Full Name</Text>
                        <Text variant="bodySm" weight="bold">{selectedCustomer.name}</Text>
                      </View>
                      
                      <View row justify="space-between" align="center">
                        <Text variant="caption" color="textSecondary">Phone Number</Text>
                        <Text variant="bodySm" weight="semibold">{selectedCustomer.phone || "No phone linked"}</Text>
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

                    {/* Loyalty Stars Summary Box: Show ONLY active loyalty type */}
                    <View row gap="sm" style={{ width: "100%" }}>
                      {(!orgDetails?.loyaltyType || orgDetails.loyaltyType === "points") && (
                        <Card border style={[styles.detailLoyaltyCard, { flex: 1, borderColor: theme.border, backgroundColor: theme.surface }]}>
                          <View bg="primaryLight" centered rounded="full" style={{ width: 44, height: 44, marginBottom: Spacing.xs }}>
                            <Coins size={22} color={theme.primary} />
                          </View>
                          <Text variant="caption" color="textSecondary" weight="medium">Points wallet</Text>
                          <Text variant="h3" weight="bold" color="primaryText">{selectedCustomer.loyaltyPoints || 0} Pts</Text>
                          <Text variant="caption" color="textMuted" style={{ textAlign: "center", marginTop: 4 }}>
                            Earned on purchases. Redeem points for service discounts.
                          </Text>
                        </Card>
                      )}
                      {orgDetails?.loyaltyType === "stamps" && (
                        <Card border style={[styles.detailLoyaltyCard, { flex: 1, borderColor: theme.border, backgroundColor: theme.surface }]}>
                          <View bg="primaryLight" centered rounded="full" style={{ width: 44, height: 44, marginBottom: Spacing.xs }}>
                            <Ticket size={22} color={theme.primary} />
                          </View>
                          <Text variant="caption" color="textSecondary" weight="medium">Stamp count</Text>
                          <Text variant="h3" weight="bold" color="primaryText">{selectedCustomer.loyaltyStamps || 0} Stamps</Text>
                          <Text variant="caption" color="textMuted" style={{ textAlign: "center", marginTop: 4 }}>
                            Collect stamps to get a free service reward.
                          </Text>
                        </Card>
                      )}
                      {orgDetails?.loyaltyType === "cashback" && (
                        <Card border style={[styles.detailLoyaltyCard, { flex: 1, borderColor: theme.border, backgroundColor: theme.surface }]}>
                          <View bg="primaryLight" centered rounded="full" style={{ width: 44, height: 44, marginBottom: Spacing.xs }}>
                            <Sparkles size={22} color={theme.primary} />
                          </View>
                          <Text variant="caption" color="textSecondary" weight="medium">Cashback balance</Text>
                          <Text variant="h3" weight="bold" color="successText">R {(selectedCustomer.cashbackBalance || 0).toFixed(2)}</Text>
                          <Text variant="caption" color="textMuted" style={{ textAlign: "center", marginTop: 4 }}>
                            Cash rewards credited. Use cashback balance during checkout.
                          </Text>
                        </Card>
                      )}
                    </View>

                    {/* Profile Summary Card for context */}
                    <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
                      <Text variant="bodySm" weight="bold">Loyalty Membership Summary</Text>
                      <View style={{ height: 1, backgroundColor: theme.border }} />
                      <View row justify="space-between" align="center">
                        <Text variant="caption" color="textSecondary">Active Loyalty System</Text>
                        <Text variant="bodySm" weight="bold" color="primaryText">
                          {orgDetails?.loyaltyType ? orgDetails.loyaltyType.toUpperCase() : "POINTS"}
                        </Text>
                      </View>
                    </Card>
                  </View>
                )}

                {activeDetailsTab === "orders" && (
                  <View gap="md">
                    {/* Customer loyalty orders & Visits history list */}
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
                          <View 
                            key={order._id} 
                            style={{ 
                              borderBottomWidth: index === customerOrders.length - 1 ? 0 : 1, 
                              borderBottomColor: theme.border, 
                              paddingVertical: Spacing.md 
                            }}
                          >
                            <View row justify="space-between" align="center">
                              <Text variant="bodySm" weight="bold">Order #{order._id.substring(order._id.length - 6).toUpperCase()}</Text>
                              <Text variant="bodySm" weight="bold" color="primaryText">R {order.total.toFixed(2)}</Text>
                            </View>
                            <View row justify="space-between" align="center" style={{ marginTop: 6 }}>
                              <Text variant="caption" color="textSecondary">
                                {new Date(order.localCreatedAt || order._creationTime).toLocaleString([], { dateStyle: "short", timeStyle: "short" })} • {order.paymentMethod ? order.paymentMethod.toUpperCase() : "N/A"}
                              </Text>
                              <View row gap="xs" align="center">
                                {/* Redeemed badges */}
                                {order.loyaltyPointsRedeemed && order.loyaltyPointsRedeemed > 0 ? (
                                  <View bg="warningLight" paddingX="xs" paddingY="xs" rounded="xl">
                                    <Text variant="caption" color="warningText" weight="bold" style={{ fontSize: 9 }}>
                                      Redeemed {order.loyaltyPointsRedeemed} Pts
                                    </Text>
                                  </View>
                                ) : order.loyaltyDiscount && order.loyaltyDiscount > 0 ? (
                                  <View bg="warningLight" paddingX="xs" paddingY="xs" rounded="xl">
                                    <Text variant="caption" color="warningText" weight="bold" style={{ fontSize: 9 }}>
                                      Saved R{order.loyaltyDiscount.toFixed(2)}
                                    </Text>
                                  </View>
                                ) : order.cashbackRedeemed && order.cashbackRedeemed > 0 ? (
                                  <View bg="warningLight" paddingX="xs" paddingY="xs" rounded="xl">
                                    <Text variant="caption" color="warningText" weight="bold" style={{ fontSize: 9 }}>
                                      Used R{order.cashbackRedeemed.toFixed(2)}
                                    </Text>
                                  </View>
                                ) : null}

                                {/* Earned badges */}
                                {order.paymentMethod !== "loyalty" && (
                                  <View bg="successLight" paddingX="xs" paddingY="xs" rounded="xl">
                                    <Text variant="caption" color="successText" weight="bold" style={{ fontSize: 9 }}>
                                      {orgDetails?.loyaltyType === "stamps" ? "+1 Stamp" 
                                        : orgDetails?.loyaltyType === "cashback" ? `+R ${(order.total * ((orgDetails.loyaltyCashbackRate || 0) / 100)).toFixed(2)}` 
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
                    {/* credit manager card (informal book account) */}
                    <Card 
                      border 
                      style={[
                        styles.creditCard, 
                        { 
                          borderColor: (selectedCustomer.creditBalance || 0) > 0 ? theme.warning : theme.border,
                          backgroundColor: isDark ? "#2A1F0D" : "#FFFBEB", // Deep warning amber card bg
                          gap: Spacing.xs
                        }
                      ]}
                    >
                      <View row align="center" gap="sm">
                        <CreditCard size={18} color={theme.warningText} />
                        <Text variant="bodySm" weight="bold" color="text">Credit Account Summary</Text>
                      </View>
  
                      <View style={{ height: 1, backgroundColor: theme.border, marginVertical: Spacing.xs }} />
  
                      {/* Credit calculations */}
                      <View row align="center" justify="space-between">
                        <Text variant="bodySm" color="textSecondary" weight="medium">Outstanding Debt:</Text>
                        <Text variant="body" weight="bold" color="warningText" style={{ fontSize: 18 }}>
                          R {(selectedCustomer.creditBalance || 0).toFixed(2)}
                        </Text>
                      </View>
                      <View row align="center" justify="space-between" style={{ marginTop: 2 }}>
                        <Text variant="caption" color="textSecondary" weight="medium">Allowable Limit Cap:</Text>
                        <Text variant="bodySm" weight="semibold">
                          R {(selectedCustomer.creditLimit || 0).toFixed(2)}
                        </Text>
                      </View>
  
                      {/* Progress bar representing debt vs limit */}
                      <View style={styles.limitBarTrack}>
                        <View 
                          style={[
                            styles.limitBarFill, 
                            { 
                              backgroundColor: theme.warning,
                              width: `${Math.min(100, (((selectedCustomer.creditBalance || 0) / (selectedCustomer.creditLimit || 1)) * 100))}%`
                            }
                          ]} 
                        />
                      </View>
                    </Card>
  
                    {/* Actions Buttons opening clean popup overlays */}
                    <View row gap="sm" style={{ width: "100%", marginVertical: Spacing.xs }}>
                      <Button
                        variant="solid"
                        color="success"
                        size="md"
                        label="Repayment"
                        style={{ flex: 1, height: 44, borderRadius: Radius.xl }}
                        onPress={() => {
                          setCreditPopupType("repayment");
                          setCreditPopupAmount("");
                          setCreditPopupOpen(true);
                        }}
                      />
                      <Button
                        variant="solid"
                        color="primary"
                        size="md"
                        label="Charge"
                        style={{ flex: 1, height: 44, borderRadius: Radius.xl }}
                        onPress={() => {
                          setCreditPopupType("charge");
                          setCreditPopupAmount("");
                          setCreditPopupOpen(true);
                        }}
                      />
                      <Button
                        variant="soft"
                        color="neutral"
                        size="md"
                        label="Set Limit"
                        style={{ flex: 1, height: 44, borderRadius: Radius.xl }}
                        onPress={() => {
                          setCreditPopupType("limit");
                          setCreditPopupAmount(selectedCustomer.creditLimit !== undefined ? String(selectedCustomer.creditLimit) : "0");
                          setCreditPopupOpen(true);
                        }}
                      />
                    </View>

                    {/* Chronological Audit Trail Timeline Ledger */}
                    <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}>
                      <Text variant="bodySm" weight="bold">Credit Adjustments Audit Trail</Text>
                      <View style={{ height: 1, backgroundColor: theme.border }} />
                      {!creditTransactions || creditTransactions.length === 0 ? (
                        <View centered style={{ paddingVertical: Spacing.md }}>
                          <Clock size={24} color={theme.textMuted} />
                          <Text variant="caption" color="textMuted" style={{ marginTop: Spacing.xs }}>
                            No adjustments or repayments audited yet.
                          </Text>
                        </View>
                      ) : (
                        creditTransactions.map((tx: any, index: number) => {
                          let typeColor: "primaryText" | "successText" | "warningText" | "textMuted" = "primaryText";
                          let prefix = "";
                          if (tx.type === "repayment") {
                            typeColor = "successText";
                            prefix = "-";
                          } else if (tx.type === "charge") {
                            typeColor = "warningText";
                            prefix = "+";
                          } else {
                            typeColor = "textMuted";
                          }

                          return (
                            <View 
                              key={tx._id} 
                              style={{ 
                                borderBottomWidth: index === creditTransactions.length - 1 ? 0 : 1, 
                                borderBottomColor: theme.border, 
                                paddingBottom: index === creditTransactions.length - 1 ? 0 : Spacing.sm, 
                                marginBottom: index === creditTransactions.length - 1 ? 0 : Spacing.sm 
                              }}
                            >
                              <View row justify="space-between" align="center">
                                <View row align="center" gap="xs">
                                  <Text variant="bodySm" weight="bold" style={{ color: typeColor }}>
                                    {tx.type === "limit_change" ? "LIMIT ADJUSTED" : tx.type.toUpperCase()}
                                  </Text>
                                  <Text variant="caption" color="textMuted">by {tx.cashierName}</Text>
                                </View>
                                <Text variant="bodySm" weight="bold" style={{ color: typeColor }}>
                                  {prefix} R {tx.amount.toFixed(2)}
                                </Text>
                              </View>
                              <View row justify="space-between" align="center" style={{ marginTop: 2 }}>
                                <Text variant="caption" color="textSecondary">
                                  {new Date(tx.timestamp).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}
                                </Text>
                                <Text variant="caption" color="textMuted">
                                  Balance: R {tx.previousBalance.toFixed(2)} → R {tx.newBalance.toFixed(2)}
                                </Text>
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
                    {/* Vehicles management sub-form section (Car Wash) */}
                    <Card 
                      border
                      style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm, backgroundColor: theme.surface }}
                    >
                      <View row align="center" justify="space-between" style={{ paddingBottom: Spacing.xs }}>
                        <Text variant="bodySm" weight="bold">Car Wash Vehicles Registry</Text>
                        <Button
                          variant="soft"
                          color="primary"
                          size="sm"
                          label="Add Vehicle"
                          iconLeft={<Plus size={14} color={theme.primary} />}
                          onPress={() => {
                            setVehiclePlateInput("");
                            setVehicleModelInput("");
                            setVehiclePopupOpen(true);
                          }}
                          style={{ borderRadius: Radius.lg, height: 32 }}
                        />
                      </View>
                      <View style={{ height: 1, backgroundColor: theme.border }} />

                      {/* List registered customer vehicles */}
                      {editVehicles.length === 0 ? (
                        <View centered style={{ paddingVertical: Spacing.xl }}>
                          <History size={32} color={theme.textMuted} />
                          <Text variant="caption" color="textMuted" style={{ marginTop: Spacing.sm, textAlign: "center" }}>
                            No vehicles registered yet.
                          </Text>
                        </View>
                      ) : (
                        editVehicles.map((v, index) => (
                          <View 
                            key={v.plate} 
                            style={{ 
                              borderBottomWidth: index === editVehicles.length - 1 ? 0 : 1, 
                              borderBottomColor: theme.border, 
                              paddingVertical: Spacing.md 
                            }}
                          >
                            <View row justify="space-between" align="center">
                              <Text variant="bodySm" weight="bold">{v.plate}</Text>
                              <TouchableOpacity 
                                activeOpacity={0.7}
                                onPress={() => handleRemoveVehicleFromCustomer(v.plate)}
                                style={{ 
                                  backgroundColor: theme.errorLight, 
                                  width: 28, 
                                  height: 28, 
                                  borderRadius: Radius.full, 
                                  alignItems: "center", 
                                  justifyContent: "center",
                                  borderWidth: 1,
                                  borderColor: theme.border
                                }}
                              >
                                <Trash2 size={12} color={theme.error} />
                              </TouchableOpacity>
                            </View>
                            <View row justify="space-between" align="center" style={{ marginTop: 2 }}>
                              <Text variant="caption" color="textSecondary">
                                {v.model || "Unknown Model"}
                              </Text>
                              <View bg="primaryLight" paddingX="xs" paddingY="xs" rounded="xl">
                                <Text variant="caption" color="primaryText" weight="bold" style={{ fontSize: 9 }}>
                                  Car Wash Registry
                                </Text>
                              </View>
                            </View>
                          </View>
                        ))
                      )}
                    </Card>
                  </View>
                )}

                {activeDetailsTab === "info" && (
                  <View gap="md">
                    {/* Profile Image selector & camera */}
                    <View align="center" gap="xs" style={{ marginVertical: Spacing.xs }}>
                      {editPreviewUri ? (
                        <View relative style={{ width: 84, height: 84, borderRadius: 42, overflow: "hidden" }}>
                          <RNImage
                            source={{ uri: editPreviewUri }}
                            style={{ width: "100%", height: "100%" }}
                          />
                          <TouchableOpacity
                            onPress={selectCustomerPhoto}
                            disabled={isUploading}
                            style={{
                              position: "absolute",
                              bottom: 0,
                              width: "100%",
                              height: 28,
                              backgroundColor: "rgba(0,0,0,0.6)",
                              alignItems: "center",
                              justifyContent: "center"
                            }}
                          >
                            <Camera size={10} color="white" />
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={selectCustomerPhoto}
                          disabled={isUploading}
                          style={{
                            width: 84,
                            height: 84,
                            borderRadius: 42,
                            borderWidth: 1.5,
                            borderColor: theme.primary,
                            borderStyle: "dashed",
                            backgroundColor: theme.panel,
                            justifyContent: "center",
                            alignItems: "center"
                          }}
                        >
                          {isUploading ? (
                            <ActivityIndicator size="small" color={theme.primary} />
                          ) : (
                            <>
                              <Camera size={20} color={theme.primary} />
                              <Text variant="caption" style={{ fontSize: 8 }} color="primaryText">ADD PHOTO</Text>
                            </>
                          )}
                        </TouchableOpacity>
                      )}
                    </View>

                    {/* Form Inputs */}
                    <Input
                      label="Customer Full Name"
                      placeholder="e.g. Jack Ndlovu"
                      value={editName}
                      onChangeText={(val) => {
                        setEditName(val);
                        if (editErrors.name) setEditErrors(prev => ({ ...prev, name: "" }));
                      }}
                      error={editErrors.name}
                      iconLeft={<User size={14} color={theme.textMuted} />}
                    />

                    <PhoneInput
                      label="Phone Number"
                      value={editPhone}
                      onChangeText={(formatted, raw, country) => {
                        setEditPhone(formatted);
                        setEditRawPhone(raw);
                        setEditSelectedCountry(country);
                        if (editErrors.phone) setEditErrors(prev => ({ ...prev, phone: "" }));
                      }}
                      error={editErrors.phone}
                    />

                    <Input
                      label="Email Address (Optional)"
                      placeholder="e.g. jack@gmail.com"
                      value={editEmail}
                      onChangeText={setEditEmail}
                      error={editErrors.email}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      iconLeft={<Mail size={14} color={theme.textMuted} />}
                    />

                    {/* Action buttons */}
                    <View row gap="sm" style={{ marginTop: Spacing.md }}>
                      <Button
                        variant="solid"
                        color="primary"
                        loading={isSubmitting}
                        iconLeft={<Save size={18} color="white" />}
                        label="Save Profile Modifications"
                        onPress={handleEditCustomer}
                        style={{ flex: 1, height: 48, borderRadius: Radius.xl }}
                      />
                    </View>
                  </View>
                )}
              </ScrollView>
            </KeyboardAvoidingView>
          )}

          {/* Credit PopUp Modal (Used for Charges, Repayments and Limits) nested inside Details Modal to present perfectly on iOS */}
          <Modal
            visible={creditPopupOpen}
            animationType="fade"
            transparent={true}
            onRequestClose={() => setCreditPopupOpen(false)}
          >
            <View 
              flex 
              centered 
              style={{ 
                backgroundColor: "rgba(0,0,0,0.5)", 
                padding: Spacing.lg 
              }}
            >
              <Card 
                border 
                style={{ 
                  width: "100%", 
                  maxWidth: 380, 
                  padding: Spacing.lg, 
                  borderColor: theme.border,
                  backgroundColor: theme.background,
                  gap: Spacing.md
                }}
              >
                {/* PopUp Header */}
                <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
                  <Text variant="body" weight="bold">
                    {creditPopupType === "repayment" ? "Record Debt Repayment" 
                      : creditPopupType === "charge" ? "Charge Credit Purchase" 
                      : "Adjust Credit Limit Cap"}
                  </Text>
                  <TouchableOpacity onPress={() => setCreditPopupOpen(false)}>
                    <X size={16} color={theme.textMuted} />
                  </TouchableOpacity>
                </View>

                {/* Input and quick buttons */}
                <View gap="xs">
                  <Input
                    placeholder="Enter value in Rand"
                    value={creditPopupAmount}
                    onChangeText={setCreditPopupAmount}
                    keyboardType="numeric"
                    iconLeft={<Text variant="caption" weight="bold" color="textSecondary">R</Text>}
                    autoFocus={true}
                  />
                  
                  {creditPopupType !== "limit" && (
                    <View row gap="xs" style={{ flexWrap: "wrap", marginTop: Spacing.xs }}>
                      {["50", "100", "200", "500"].map((preset) => (
                        <TouchableOpacity
                          key={preset}
                          activeOpacity={0.8}
                          onPress={() => setCreditPopupAmount(preset)}
                          style={{
                            paddingHorizontal: Spacing.md,
                            paddingVertical: Spacing.xs,
                            borderRadius: Radius.lg,
                            borderWidth: 1.5,
                            borderColor: theme.border,
                            backgroundColor: theme.panel
                          }}
                        >
                          <Text variant="caption" weight="bold" color="textSecondary">+R{preset}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>

                {/* Submitting button */}
                <View row gap="sm" style={{ width: "100%", marginTop: Spacing.sm }}>
                  <Button
                    variant="soft"
                    color="neutral"
                    label="Cancel"
                    style={{ flex: 1, borderRadius: Radius.xl }}
                    onPress={() => setCreditPopupOpen(false)}
                  />
                  <Button
                    variant="solid"
                    color={creditPopupType === "repayment" ? "success" : "primary"}
                    loading={isCreditPopupSubmitting}
                    label="Confirm"
                    style={{ flex: 2, borderRadius: Radius.xl }}
                    onPress={handleSubmitCreditPopup}
                  />
                </View>
              </Card>
            </View>
          </Modal>

          {/* Vehicle Popup Modal nested inside Details Modal to present perfectly on iOS */}
          <Modal
            visible={vehiclePopupOpen}
            animationType="fade"
            transparent={true}
            onRequestClose={() => setVehiclePopupOpen(false)}
          >
            <View 
              flex 
              centered 
              style={{ 
                backgroundColor: "rgba(0,0,0,0.5)", 
                padding: Spacing.lg 
              }}
            >
              <Card 
                border 
                style={{ 
                  width: "100%", 
                  maxWidth: 380, 
                  padding: Spacing.lg, 
                  borderColor: theme.border,
                  backgroundColor: theme.background,
                  gap: Spacing.md
                }}
              >
                {/* PopUp Header */}
                <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
                  <Text variant="body" weight="bold">Register Vehicle</Text>
                  <TouchableOpacity onPress={() => setVehiclePopupOpen(false)}>
                    <X size={16} color={theme.textMuted} />
                  </TouchableOpacity>
                </View>

                {/* Input Fields */}
                <View gap="md">
                  <Input
                    label="License Plate"
                    placeholder="e.g. GP 452 GP"
                    value={vehiclePlateInput}
                    onChangeText={setVehiclePlateInput}
                    autoCapitalize="characters"
                    autoFocus={true}
                  />
                  <Input
                    label="Vehicle Model"
                    placeholder="e.g. Toyota Hilux"
                    value={vehicleModelInput}
                    onChangeText={setVehicleModelInput}
                  />
                </View>

                {/* Submit / Cancel Buttons */}
                <View row gap="sm" style={{ width: "100%", marginTop: Spacing.sm }}>
                  <Button
                    variant="soft"
                    color="neutral"
                    label="Cancel"
                    style={{ flex: 1, borderRadius: Radius.xl }}
                    onPress={() => setVehiclePopupOpen(false)}
                  />
                  <Button
                    variant="solid"
                    color="primary"
                    loading={isSubmitting}
                    label="Confirm"
                    style={{ flex: 2, borderRadius: Radius.xl }}
                    onPress={async () => {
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
                    }}
                  />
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
  rosterCard: {
    padding: Spacing.md,
    borderRadius: Radius["2xl"],
    shadowColor: "#000000",
    shadowOpacity: 0.02,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  detailLoyaltyCard: {
    padding: Spacing.md,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: Radius.xl,
  },
  creditCard: {
    padding: Spacing.md,
    borderRadius: Radius.xs,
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
