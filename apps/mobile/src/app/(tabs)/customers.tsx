import React, { useState } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, Platform, ActivityIndicator, KeyboardAvoidingView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useMutation } from "convex/react";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";
import { setCachedData } from "@/lib/storage";
import { X, UserPlus, User, Search, Phone, Mail, Coins, Ticket, Sparkles, CreditCard, Save, Plus, ArrowUpRight } from "lucide-react-native";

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
import { BottomSheet } from "@/components/ui/BottomSheet";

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

  // Search State
  const [searchQuery, setSearchQuery] = useState("");

  // Add Customer Form States
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("+27"); // Prefilled South African prefix
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});

  // Credit Transaction States
  const [paymentAmount, setPaymentAmount] = useState("");
  const [limitAmount, setLimitAmount] = useState("");
  const [purchaseAmount, setPurchaseAmount] = useState("");
  const [isTransacting, setIsTransacting] = useState(false);

  const resetAddForm = () => {
    setName("");
    setPhone("+27");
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
    setDetailsModalOpen(true);
  };

  // Create Customer profile
  const handleCreateCustomer = async () => {
    if (!activeOrgId) {
      showToast("No active organisation selected", "error");
      return;
    }

    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = "Customer name is required";
    
    const phoneClean = phone.trim();
    if (phoneClean && phoneClean !== "+27" && phoneClean.length < 9) {
      nextErrors.phone = "Invalid phone number";
    }

    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = "Invalid email format";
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
      const payload = {
        organisationId: activeOrgId as any,
        name: name.trim(),
        phone: phoneClean !== "+27" ? phoneClean : undefined,
        email: email.trim() || undefined,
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
          phone: phoneClean !== "+27" ? phoneClean : undefined,
          email: email.trim() || undefined,
          loyaltyPoints: 0,
          loyaltyStamps: 0,
          cashbackBalance: 0,
          creditLimit: 0,
          creditBalance: 0,
        };

        const { setCachedData } = require("@/lib/storage");
        await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);

        showToast(`Customer ${name} registered locally (operating offline) 👥`, "success");
        setAddModalOpen(false);
        resetAddForm();
        return;
      }

      const res = await createCustomer(payload);
      if (res !== "queued_offline") {
        showToast(`Customer ${name} registered successfully`, "success");
      }
      setAddModalOpen(false);
      resetAddForm();
    } catch (err: any) {
      showToast(err.message || "Failed to register customer", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Update customer credit limit cap
  const handleUpdateCreditLimit = async () => {
    if (!selectedCustomer || !activeOrgId) return;

    const limitNum = parseFloat(limitAmount);
    if (isNaN(limitNum) || limitNum < 0) {
      showToast("Please enter a valid limit percentage or value", "error");
      return;
    }

    setIsTransacting(true);
    try {
      const payload = {
        organisationId: activeOrgId as any,
        customerId: selectedCustomer._id as any,
        creditLimit: limitNum,
      };

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("customer_credit_limit", "api.customers.updateCreditLimit", payload);

        // Optimistic local cache update
        const currentCustomers = customerList || [];
        const updatedCustomers = currentCustomers.map(c => {
          if (c._id === selectedCustomer._id) {
            return { ...c, creditLimit: limitNum };
          }
          return c;
        });

        const { setCachedData } = require("@/lib/storage");
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);

        setSelectedCustomer(prev => prev ? { ...prev, creditLimit: limitNum } : null);
        showToast(`Credit limit updated locally to R${limitNum.toFixed(2)} 💳`, "success");
        return;
      }

      const res = await updateCreditLimit(payload);
      if (res !== "queued_offline") {
        showToast(`Credit limit updated to R${limitNum.toFixed(2)}`, "success");
        setSelectedCustomer(prev => prev ? { ...prev, creditLimit: limitNum } : null);
      }
    } catch (err: any) {
      showToast(err.message || "Failed to update credit settings", "error");
    } finally {
      setIsTransacting(false);
    }
  };

  // Record outstanding debt payment
  const handleRecordPayment = async () => {
    if (!selectedCustomer || !activeOrgId) return;

    const payNum = parseFloat(paymentAmount);
    if (isNaN(payNum) || payNum <= 0) {
      showToast("Please enter a valid payment amount", "error");
      return;
    }

    setIsTransacting(true);
    try {
      const payload = {
        organisationId: activeOrgId as any,
        customerId: selectedCustomer._id as any,
        amount: payNum,
      };

      const currentDebt = selectedCustomer.creditBalance || 0;
      const newDebt = Math.max(0, currentDebt - payNum);

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("customer_repay", "api.customers.recordPayment", payload);

        // Optimistic local cache update
        const currentCustomers = customerList || [];
        const updatedCustomers = currentCustomers.map(c => {
          if (c._id === selectedCustomer._id) {
            return { ...c, creditBalance: newDebt };
          }
          return c;
        });

        const { setCachedData } = require("@/lib/storage");
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);

        setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
        showToast(`Payment of R${payNum.toFixed(2)} recorded locally 💵`, "success");
        setPaymentAmount("");
        return;
      }

      const res = await recordPayment(payload);
      if (res !== "queued_offline") {
        showToast(`Payment of R${payNum.toFixed(2)} recorded successfully`, "success");
        setPaymentAmount("");
        setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
      }
    } catch (err: any) {
      showToast(err.message || "Failed to record payment", "error");
    } finally {
      setIsTransacting(false);
    }
  };

  // Record simulated purchase on credit
  const handleRecordPurchase = async () => {
    if (!selectedCustomer || !activeOrgId) return;

    const purchaseNum = parseFloat(purchaseAmount);
    if (isNaN(purchaseNum) || purchaseNum <= 0) {
      showToast("Please enter a valid purchase amount", "error");
      return;
    }

    const currentDebt = selectedCustomer.creditBalance || 0;
    const newDebt = currentDebt + purchaseNum;
    const limit = selectedCustomer.creditLimit || 0;

    if (newDebt > limit) {
      showToast(`Transaction denied: Credit limit of R${limit.toFixed(2)} exceeded`, "error");
      return;
    }

    setIsTransacting(true);
    try {
      const payload = {
        organisationId: activeOrgId as any,
        customerId: selectedCustomer._id as any,
        amount: purchaseNum,
      };

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("customer_charge", "api.customers.adjustDebt", payload);

        // Optimistic local cache update
        const currentCustomers = customerList || [];
        const updatedCustomers = currentCustomers.map(c => {
          if (c._id === selectedCustomer._id) {
            return { ...c, creditBalance: newDebt };
          }
          return c;
        });

        const { setCachedData } = require("@/lib/storage");
        await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);

        setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
        showToast(`R${purchaseNum.toFixed(2)} credit purchase recorded locally 🛍️`, "success");
        setPurchaseAmount("");
        return;
      }

      const res = await adjustDebt(payload);
      if (res !== "queued_offline") {
        showToast(`R${purchaseNum.toFixed(2)} credit purchase recorded!`, "success");
        setPurchaseAmount("");
        setSelectedCustomer(prev => prev ? { ...prev, creditBalance: newDebt } : null);
      }
    } catch (err: any) {
      showToast(err.message || "Transaction denied: Credit limit exceeded", "error");
    } finally {
      setIsTransacting(false);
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
          <Text variant="caption" color="textSecondary">CRM & loyalty points</Text>
        </View>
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
              Add a customer profile to start tracking outstanding book credits.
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
                    <Avatar name={customer.name} size="md" />
                    
                    <View flex gap="xs">
                      <View row align="center" justify="space-between">
                        <Text variant="body" weight="bold" color="text">
                          {customer.name}
                        </Text>
                        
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

                      <View row align="center" justify="space-between" style={{ marginTop: 2 }}>
                        <View row align="center" gap="xs">
                          <Phone size={10} color={theme.textMuted} />
                          <Text variant="caption" color="textSecondary">
                            {customer.phone || "No phone linked"}
                          </Text>
                        </View>

                        {/* CRM Loyalty indicators */}
                        <View row gap="sm">
                          {customer.loyaltyStamps !== undefined && customer.loyaltyStamps > 0 && (
                            <View row align="center" gap="xs">
                              <Ticket size={10} color={theme.primary} />
                              <Text variant="caption" weight="semibold" style={{ fontSize: 10 }}>
                                {customer.loyaltyStamps} Stamps
                              </Text>
                            </View>
                          )}
                          {customer.loyaltyPoints !== undefined && customer.loyaltyPoints > 0 && (
                            <View row align="center" gap="xs">
                              <Coins size={10} color={theme.primary} />
                              <Text variant="caption" weight="semibold" style={{ fontSize: 10 }}>
                                {customer.loyaltyPoints} Pts
                              </Text>
                            </View>
                          )}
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

      {/* FAB Floating action button */}
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={handleOpenAdd}
        style={[styles.fab, { backgroundColor: theme.primary, shadowColor: theme.primary }]}
      >
        <Plus size={24} color="white" strokeWidth={3} />
      </TouchableOpacity>

      {/* Add Customer Overlay Modal Sheet using native Gorhom BottomSheet */}
      <BottomSheet
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        snapPoints={["50%", "90%"]}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ width: "100%", flex: 1 }}
        >
          {/* Overlay Header */}
          <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">Register Customer</Text>
              <Text variant="caption" color="textSecondary">Add new customer profile</Text>
            </View>
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={() => setAddModalOpen(false)}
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
          
          <ScrollView 
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl + 40 }}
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

            <Input
              label="Phone Number"
              placeholder="+27 82 123 4567"
              value={phone}
              onChangeText={(val) => {
                setPhone(val);
                if (addErrors.phone) setAddErrors(prev => ({ ...prev, phone: "" }));
              }}
              error={addErrors.phone}
              keyboardType="phone-pad"
              iconLeft={<Phone size={14} color={theme.textMuted} />}
              helperText="South African format prefilled (+27)"
            />

            <Input
              label="Email Address (Optional)"
              placeholder="e.g. jack@gmail.com"
              value={email}
              onChangeText={setEmail}
              error={addErrors.email}
              keyboardType="email-address"
              autoCapitalize="none"
              iconLeft={<Mail size={14} color={theme.textMuted} />}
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
        </KeyboardAvoidingView>
      </BottomSheet>

      <BottomSheet
        isOpen={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        snapPoints={["60%", "95%"]}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ width: "100%", flex: 1 }}
        >
          {selectedCustomer && (
            <>
              {/* Header info */}
              <View row align="center" justify="space-between" style={{ marginBottom: Spacing.sm, borderBottomColor: theme.border, borderBottomWidth: 1, paddingBottom: Spacing.sm }}>
                <View row align="center" gap="md">
                  <Avatar name={selectedCustomer.name} size="md" />
                  <View>
                    <Text variant="body" weight="bold">{selectedCustomer.name}</Text>
                    <Text variant="caption" color="textSecondary">{selectedCustomer.phone || "No phone linked"}</Text>
                  </View>
                </View>
                <TouchableOpacity 
                  activeOpacity={0.7}
                  onPress={() => setDetailsModalOpen(false)}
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
 
              {/* Content */}
              <ScrollView 
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl + 40 }}
                keyboardShouldPersistTaps="handled"
              >
                {/* Loyalty Stars Summary Box */}
                <View row gap="sm" style={{ width: "100%" }}>
                  <Card border style={[styles.detailLoyaltyCard, { flex: 1, borderColor: theme.border }]}>
                    <Coins size={16} color={theme.primary} />
                    <Text variant="caption" color="textSecondary">Points wallet</Text>
                    <Text variant="bodySm" weight="bold">{selectedCustomer.loyaltyPoints || 0} Pts</Text>
                  </Card>
                  <Card border style={[styles.detailLoyaltyCard, { flex: 1, borderColor: theme.border }]}>
                    <Ticket size={16} color={theme.primary} />
                    <Text variant="caption" color="textSecondary">Stamp count</Text>
                    <Text variant="bodySm" weight="bold">{selectedCustomer.loyaltyStamps || 0} Stars</Text>
                  </Card>
                  <Card border style={[styles.detailLoyaltyCard, { flex: 1, borderColor: theme.border }]}>
                    <Sparkles size={16} color={theme.primary} />
                    <Text variant="caption" color="textSecondary">Cashback</Text>
                    <Text variant="bodySm" weight="bold">R {(selectedCustomer.cashbackBalance || 0).toFixed(2)}</Text>
                  </Card>
                </View>
 
                {/* credit manager card (informal book account) */}
                <Card 
                  border 
                  style={[
                    styles.creditCard, 
                    { 
                      borderColor: (selectedCustomer.creditBalance || 0) > 0 ? theme.warning : theme.border,
                      backgroundColor: isDark ? "#2A1F0D" : "#FFFBEB" // Deep warning amber card bg
                    }
                  ]}
                >
                  <View row align="center" gap="sm">
                    <CreditCard size={18} color={theme.warningText} />
                    <Text variant="bodySm" weight="bold" color="text">Book Account</Text>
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
 
                {/* Actions Section inside drawer */}
                <View gap="md">
                  {/* 1. Record Debt payment */}
                  <View gap="xs">
                    <Text variant="bodySm" weight="medium" color="textSecondary">Record Repayment</Text>
                    <View row gap="sm">
                      <Input
                        placeholder="Amount e.g. 100"
                        value={paymentAmount}
                        onChangeText={setPaymentAmount}
                        keyboardType="numeric"
                        iconLeft={<Text variant="caption" weight="bold" color="textSecondary">R</Text>}
                        containerStyle={{ flex: 2 }}
                      />
                      <Button
                        variant="solid"
                        color="success"
                        loading={isTransacting}
                        label="Repay"
                        onPress={handleRecordPayment}
                        style={{ flex: 1, height: 48, borderRadius: Radius.xl }}
                      />
                    </View>
                  </View>
 
                  {/* 2. Record simulated purchase on credit */}
                  <View gap="xs">
                    <Text variant="bodySm" weight="medium" color="textSecondary">Record Credit Purchase</Text>
                    <View row gap="sm">
                      <Input
                        placeholder="Amount e.g. 50"
                        value={purchaseAmount}
                        onChangeText={setPurchaseAmount}
                        keyboardType="numeric"
                        iconLeft={<Text variant="caption" weight="bold" color="textSecondary">R</Text>}
                        containerStyle={{ flex: 2 }}
                      />
                      <Button
                        variant="solid"
                        color="primary"
                        loading={isTransacting}
                        iconRight={<ArrowUpRight size={14} color="white" />}
                        label="Charge"
                        onPress={handleRecordPurchase}
                        style={{ flex: 1, height: 48, borderRadius: Radius.xl }}
                      />
                    </View>
                  </View>
 
                  {/* 3. Increase Credit limit cap */}
                  <View gap="xs">
                    <Text variant="bodySm" weight="medium" color="textSecondary">Set Credit Limit</Text>
                    <View row gap="sm">
                      <Input
                        placeholder="Limit e.g. 500"
                        value={limitAmount}
                        onChangeText={setLimitAmount}
                        keyboardType="numeric"
                        iconLeft={<Text variant="caption" weight="bold" color="textSecondary">R</Text>}
                        containerStyle={{ flex: 2 }}
                      />
                      <Button
                        variant="soft"
                        color="neutral"
                        loading={isTransacting}
                        label="Set Limit"
                        onPress={handleUpdateCreditLimit}
                        style={{ flex: 1, height: 48, borderRadius: Radius.xl }}
                      />
                    </View>
                  </View>
                </View>
              </ScrollView>
            </>
          )}
        </KeyboardAvoidingView>
      </BottomSheet>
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
  fab: {
    position: "absolute",
    bottom: Spacing.xl + 60, // Lift FAB slightly to clear bottom navigation height
    right: Spacing.xl,
    width: 56,
    height: 56,
    borderRadius: Radius.full,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
    zIndex: 10,
  },
  detailLoyaltyCard: {
    padding: Spacing.sm + 2,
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
