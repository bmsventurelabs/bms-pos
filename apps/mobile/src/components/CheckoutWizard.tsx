import React, { useState, useEffect } from "react";
import { StyleSheet, TouchableOpacity, ScrollView, TextInput, ActivityIndicator, Modal, Platform, Linking, Share } from "react-native";
import { useQuery, useMutation } from "convex/react";
import { Search, Users, Landmark, CreditCard, DollarSign, Award, ChevronRight, CheckCircle2, Send, Mail, FileText, ArrowLeft, X, Check, Phone } from "lucide-react-native";

// UI System Components & Theme
import { View } from "./ui/View";
import { Text } from "./ui/Text";
import { Card } from "./ui/Card";
import { Input } from "./ui/Input";
import { Button } from "./ui/Button";
import { useToast } from "./ui/Toast";
import { useThemeColors } from "./ui/theme-provider";
import { Spacing, Radius, Shadows } from "./ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../convex/_generated/api";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";

interface Product {
  _id: string;
  name: string;
  price: number;
  cost?: number;
  type?: "product" | "service";
  addons?: string[];
}

interface CartItem {
  product: Product;
  qty: number;
  selectedAddons: string[];
  pricePaid: number;
}

interface Customer {
  _id: string;
  name: string;
  phone?: string;
  email?: string;
  loyaltyPoints?: number;
  loyaltyStamps?: number;
}

export interface CheckoutWizardProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  total: number;
  onComplete: () => void;
  existingOrderId?: string;
  tableId?: string;
}

export const CheckoutWizard: React.FC<CheckoutWizardProps> = ({
  isOpen,
  onClose,
  cart,
  total,
  onComplete,
  existingOrderId,
  tableId,
}) => {
  const theme = useThemeColors();
  const { showToast } = useToast();
  const { activeOrgId, activeOrg } = useOrganization();
  const { isOnline } = useConnection();
  const { addOfflineOrderToQueue } = useSync();

  // Queries & Mutations with offline AsyncStorage cache fallback
  const { data: customers, isOfflineData: isCustomersOffline } = useOfflineQuery<Customer[]>(
    api.customers.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:customers:${activeOrgId}`
  );

  const { mutate: createOrder } = useOfflineMutation(api.orders.create, {
    onOfflineQueue: async (args) => {
      const orderId = await addOfflineOrderToQueue(args);
      setGeneratedOrderId(orderId);
      showToast("Checkout completed! Order saved to local sync ledger.", "success");
      setStep(3);
    }
  });
  const { mutate: sendEmail } = useOfflineMutation(api.orders.sendEmailReceipt);
  const { mutate: checkoutTable } = useOfflineMutation(api.restaurant.checkoutTable);

  // Wizard Step State
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generatedOrderId, setGeneratedOrderId] = useState<string | null>(null);

  // Step 1: Customer Selection state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);

  // Step 2: Payment state
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "eft" | "loyalty">("cash");
  const [cashPaidText, setCashPaidText] = useState("");
  const cashPaid = parseFloat(cashPaidText) || 0;

  // Step 3: Receipt state
  const [emailInput, setEmailInput] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  // Reset states when opening/closing
  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setSelectedCustomer(null);
      setPaymentMethod("cash");
      setCashPaidText("");
      setSearchQuery("");
      setEmailInput("");
      setEmailSent(false);
      setGeneratedOrderId(null);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  // Set default customer email on Step 3
  useEffect(() => {
    if (step === 3 && selectedCustomer?.email) {
      setEmailInput(selectedCustomer.email);
    }
  }, [step, selectedCustomer]);

  // Filter customers list
  const filteredCustomers = customers?.filter(c => 
    c.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    (c.phone && c.phone.includes(searchQuery))
  );

  // Handle number keypad input
  const handleKeypadPress = (val: string) => {
    if (val === "C") {
      setCashPaidText("");
    } else if (val === "⌫") {
      setCashPaidText(prev => prev.slice(0, -1));
    } else {
      // Prevent multiple decimals
      if (val === "." && cashPaidText.includes(".")) return;
      // Limit to 2 decimal places
      if (cashPaidText.includes(".") && cashPaidText.split(".")[1].length >= 2) return;
      setCashPaidText(prev => prev + val);
    }
  };

  // Quick note chips adder
  const addQuickNote = (amount: number) => {
    setCashPaidText(prev => {
      const current = parseFloat(prev) || 0;
      return (current + amount).toFixed(0);
    });
  };

  // Submit Order Mutation
  const handleProcessCheckout = async () => {
    if (!activeOrgId) return;

    if (paymentMethod === "cash" && cashPaid < total) {
      showToast("Cash paid is insufficient", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      let orderId = "";
      const change = paymentMethod === "cash" ? Math.max(0, cashPaid - total) : 0;
      
      const orderItems = cart.map(item => ({
        productId: item.product._id as any,
        name: item.product.name,
        qty: item.qty,
        price: item.pricePaid,
        cost: item.product.cost,
        selectedAddons: item.selectedAddons.length > 0 ? item.selectedAddons : undefined,
      }));

      const orderPayload = {
        organisationId: activeOrgId as any,
        customerId: selectedCustomer ? (selectedCustomer._id as any) : undefined,
        items: orderItems,
        subtotal: total,
        discount: 0,
        total: total,
        paymentMethod: paymentMethod,
        amountPaid: paymentMethod === "cash" ? cashPaid : total,
        changeGiven: change,
        status: "paid" as const,
        localCreatedAt: Date.now(),
      };

      if (!isOnline) {
        if (existingOrderId && tableId) {
          throw new Error("Cannot checkout dining tables while offline");
        }
        orderId = await addOfflineOrderToQueue(orderPayload);
        setGeneratedOrderId(orderId);
        showToast("Checkout completed! Order saved to local sync ledger.", "success");
        setStep(3);
        return;
      }

      if (existingOrderId && tableId) {
        // If checking out an existing open dining tab order, call checkoutTable instead
        orderId = await checkoutTable({
          organisationId: activeOrgId as any,
          tableId: tableId as any,
          paymentMethod: paymentMethod,
          amountPaid: paymentMethod === "cash" ? cashPaid : total,
          changeGiven: change,
          customerId: selectedCustomer ? (selectedCustomer._id as any) : undefined,
        });
      } else {
        const res = await createOrder(orderPayload);
        if (res === "queued_offline") {
          return;
        }
        orderId = res;
      }

      setGeneratedOrderId(orderId);
      showToast("Transaction saved successfully", "success");
      setStep(3);
    } catch (e: any) {
      showToast(e.message || "Failed to record checkout", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Pre-formatted sales receipt for WhatsApp sharing
  const formatReceiptText = (): string => {
    const divider = "-----------------------------";
    const shopName = activeOrg?.name || "BMS POS Terminal";
    const itemsSection = cart
      .map(item => {
        let addonStr = "";
        if (item.selectedAddons && item.selectedAddons.length > 0) {
          addonStr = "\n  * Extras: " + item.selectedAddons.join(", ");
        }
        return `• ${item.product.name} x${item.qty}: R ${(item.pricePaid * item.qty).toFixed(2)}${addonStr}`;
      })
      .join("\n");

    const changeDetails = paymentMethod === "cash" 
      ? `\nCash Paid: R ${cashPaid.toFixed(2)}\nChange Given: R ${(cashPaid - total).toFixed(2)}`
      : "";

    const customerDetails = selectedCustomer 
      ? `\nCustomer: ${selectedCustomer.name}` 
      : "\nCustomer: Anonymous Cash Customer";

    return `=== ${shopName.toUpperCase()} ===\nSALES RECEIPT\nDate: ${new Date().toLocaleString()}\n${divider}${customerDetails}\n${divider}\nITEMS:\n${itemsSection}\n${divider}\nTOTAL DUE: R ${total.toFixed(2)}\nPayment: ${paymentMethod.toUpperCase()}${changeDetails}\n${divider}\nThank you for shopping with us!\n=============================`;
  };

  // WhatsApp Deep-Link trigger
  const handleShareWhatsApp = async () => {
    const text = formatReceiptText();
    const phoneSegment = selectedCustomer?.phone ? `&phone=${selectedCustomer.phone.replace(/[^\d+]/g, "")}` : "";
    const url = `https://wa.me/?text=${encodeURIComponent(text)}${phoneSegment}`;
    
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        // Fallback to standard share
        await Share.share({ message: text });
      }
    } catch (e) {
      await Share.share({ message: text });
    }
  };

  // Convex Email Dispatch Mutation Trigger
  const handleSendEmail = async () => {
    if (!generatedOrderId || !activeOrgId) return;
    if (!emailInput.trim()) {
      showToast("Please enter a valid email", "error");
      return;
    }

    setSendingEmail(true);
    try {
      await sendEmail({
        organisationId: activeOrgId as any,
        orderId: generatedOrderId as any,
        recipientEmail: emailInput.trim(),
      });
      setEmailSent(true);
      showToast("Receipt dispatched successfully", "success");
    } catch (e: any) {
      showToast(e.message || "Failed to send receipt email", "error");
    } finally {
      setSendingEmail(false);
    }
  };

  // Local PDF generation / Share mockup
  const handleLocalPDFShare = async () => {
    const text = formatReceiptText();
    try {
      await Share.share({
        title: "Sales Receipt PDF",
        message: text,
      });
    } catch (e) {
      showToast("Failed to compile receipt PDF", "error");
    }
  };

  // Calculations
  const changeDue = Math.max(0, cashPaid - total);
  const outstandingAmount = Math.max(0, total - cashPaid);

  return (
    <Modal
      visible={isOpen}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View 
          style={[
            styles.modalContent, 
            { 
              backgroundColor: theme.background,
              borderTopColor: theme.border,
            }
          ]}
        >
          {/* ========================================================
              STEP 1: CUSTOMER SELECTION
              ======================================================== */}
          {step === 1 && (
            <View flex style={{ paddingBottom: Spacing.md }}>
              <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md }}>
                <View>
                  <Text variant="h3" weight="bold">Step 1: Select Customer{isCustomersOffline ? " (Offline)" : ""}</Text>
                  <Text variant="caption" color="textSecondary">
                    Link order to CRM loyalty account or proceed as anonymous
                  </Text>
                </View>
                <TouchableOpacity 
                  activeOpacity={0.7} 
                  onPress={onClose}
                  style={[styles.closeButton, { backgroundColor: theme.panel, borderColor: theme.border }]}
                >
                  <X size={16} color={theme.text} />
                </TouchableOpacity>
              </View>

              {/* Search Bar */}
              <View 
                row 
                align="center" 
                bg="panel" 
                rounded="2xl" 
                paddingX="md" 
                style={{ height: 48, borderWidth: 1, borderColor: theme.border, marginBottom: Spacing.md }}
              >
                <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
                <TextInput
                  placeholder="Search customer by name or phone..."
                  placeholderTextColor={theme.textMuted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  style={{ flex: 1, color: theme.text, fontSize: 14 }}
                />
                {searchQuery ? (
                  <TouchableOpacity onPress={() => setSearchQuery("")}>
                    <X size={16} color={theme.textMuted} />
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* Customer Scroll List */}
              <ScrollView 
                showsVerticalScrollIndicator={false}
                style={{ flex: 1, maxHeight: 220 }}
                contentContainerStyle={{ gap: Spacing.sm }}
              >
                {customers === undefined ? (
                  <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: Spacing.lg }} />
                ) : filteredCustomers && filteredCustomers.length === 0 ? (
                  <View centered style={{ paddingVertical: Spacing.md }}>
                    <Text variant="caption" color="textMuted">No customers match search parameters.</Text>
                  </View>
                ) : (
                  filteredCustomers?.map((customer) => {
                    const isSelected = selectedCustomer?._id === customer._id;
                    return (
                      <TouchableOpacity
                        key={customer._id}
                        activeOpacity={0.8}
                        onPress={() => setSelectedCustomer(customer)}
                        style={[
                          styles.customerOptionCard,
                          {
                            borderColor: isSelected ? theme.primary : theme.border,
                            backgroundColor: isSelected ? theme.primaryLight : theme.surface,
                            borderWidth: isSelected ? 1.5 : 1
                          }
                        ]}
                      >
                        <View row justify="space-between" align="center">
                          <View gap="xs">
                            <Text variant="bodySm" weight="bold" color="text">
                              {customer.name}
                            </Text>
                            {customer.phone ? (
                              <View row align="center" gap="xs">
                                <Phone size={10} color={theme.textSecondary} />
                                <Text variant="caption" color="textSecondary">
                                  {customer.phone}
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <View row align="center" gap="sm">
                            {customer.loyaltyPoints !== undefined && (
                              <View bg="warningLight" paddingX="sm" paddingY="xs" rounded="full">
                                <Text variant="caption" weight="bold" color="warningText">
                                  {customer.loyaltyPoints} Pts
                                </Text>
                              </View>
                            )}
                            {isSelected && (
                              <View bg="primary" centered rounded="full" style={{ width: 18, height: 18 }}>
                                <Check size={10} color="white" />
                              </View>
                            )}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>

              {/* Action layout */}
              <View gap="sm" style={{ marginTop: Spacing.lg }}>
                <Button
                  size="lg"
                  variant="solid"
                  color="primary"
                  iconRight={<ChevronRight size={18} color="white" />}
                  label={selectedCustomer ? `Next: Charge ${selectedCustomer.name}` : "Anonymous Cash Customer"}
                  onPress={() => setStep(2)}
                  style={{ borderRadius: Radius.xl, height: 48 }}
                />
                
                {selectedCustomer && (
                  <Button
                    size="md"
                    variant="ghost"
                    color="error"
                    label="Deselect Customer"
                    onPress={() => setSelectedCustomer(null)}
                  />
                )}
              </View>
            </View>
          )}

          {/* ========================================================
              STEP 2: PAYMENT REGISTER & CALCULATIONS
              ======================================================== */}
          {step === 2 && (
            <View flex style={{ paddingBottom: Spacing.xs }}>
              <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md }}>
                <TouchableOpacity 
                  activeOpacity={0.7} 
                  onPress={() => setStep(1)}
                  style={{ flexDirection: "row", alignItems: "center" }}
                >
                  <ArrowLeft size={16} color={theme.text} />
                  <Text variant="bodySm" weight="semibold" style={{ marginLeft: 6 }}>Back</Text>
                </TouchableOpacity>
                <Text variant="body" weight="bold">Step 2: Collect Payment</Text>
                <TouchableOpacity 
                  activeOpacity={0.7} 
                  onPress={onClose}
                  style={[styles.closeButton, { backgroundColor: theme.panel, borderColor: theme.border }]}
                >
                  <X size={16} color={theme.text} />
                </TouchableOpacity>
              </View>

              {/* Total Card Display */}
              <Card shadow="sm" border style={{ padding: Spacing.md, borderColor: theme.border, marginBottom: Spacing.md }}>
                <View row justify="space-between" align="center">
                  <View>
                    <Text variant="caption" color="textSecondary" weight="semibold">TOTAL RETAIL DUE</Text>
                    <Text variant="h1" weight="bold" color="primaryText" style={{ marginTop: 2 }}>
                      R {total.toFixed(2)}
                    </Text>
                  </View>
                  {selectedCustomer && (
                    <View align="flex-end">
                      <Text variant="caption" color="textSecondary" weight="semibold">LINKED CUSTOMER</Text>
                      <View row align="center" gap="xs" style={{ marginTop: 2 }}>
                        <Users size={12} color={theme.successText} />
                        <Text variant="bodySm" weight="bold" color="successText">{selectedCustomer.name}</Text>
                      </View>
                    </View>
                  )}
                </View>
              </Card>

              {/* Payment Method Select Chips */}
              <View row gap="xs" style={{ marginBottom: Spacing.md }}>
                {(["cash", "card", "eft", "loyalty"] as const).map((method) => {
                  const isSelected = paymentMethod === method;
                  return (
                    <TouchableOpacity
                      key={method}
                      activeOpacity={0.8}
                      onPress={() => setPaymentMethod(method)}
                      style={[
                        styles.paymentChip,
                        {
                          borderColor: isSelected ? theme.primary : theme.border,
                          backgroundColor: isSelected ? theme.primary : theme.surface,
                        }
                      ]}
                    >
                      <View row align="center" gap="xs">
                        {method === "cash" && <DollarSign size={12} color={isSelected ? "white" : theme.text} />}
                        {method === "card" && <CreditCard size={12} color={isSelected ? "white" : theme.text} />}
                        {method === "eft" && <Landmark size={12} color={isSelected ? "white" : theme.text} />}
                        {method === "loyalty" && <Award size={12} color={isSelected ? "white" : theme.text} />}
                        <Text variant="caption" weight="bold" style={{ color: isSelected ? "white" : theme.text, textTransform: "uppercase" }}>
                          {method}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Dynamic Payment Details view */}
              <View style={{ flex: 1, minHeight: 220 }}>
                {paymentMethod === "cash" ? (
                  <View flex gap="md">
                    {/* Real-time cash note addition & green change display */}
                    <View row align="center" justify="space-between" style={{ paddingHorizontal: Spacing.xs }}>
                      <View>
                        <Text variant="caption" color="textMuted">CASH RECIEVED (RAND)</Text>
                        <TextInput
                          value={cashPaidText ? `R ${cashPaidText}` : "R 0"}
                          editable={false}
                          style={{ fontSize: 20, fontWeight: "700", color: theme.text, marginTop: 2 }}
                        />
                      </View>

                      {cashPaid >= total ? (
                        <View align="flex-end">
                          <Text variant="caption" color="successText" weight="bold">CHANGE DUE</Text>
                          <Text variant="h2" weight="bold" color="successText">
                            R {changeDue.toFixed(2)}
                          </Text>
                        </View>
                      ) : (
                        <View align="flex-end">
                          <Text variant="caption" color="error" weight="bold">OUTSTANDING</Text>
                          <Text variant="h2" weight="bold" color="error">
                            R {outstandingAmount.toFixed(2)}
                          </Text>
                        </View>
                      )}
                    </View>

                    {/* Quick Note Cash Adders */}
                    <View row gap="sm" style={{ paddingHorizontal: Spacing.xs }}>
                      {[50, 100, 200].map((note) => (
                        <TouchableOpacity
                          key={note}
                          activeOpacity={0.8}
                          onPress={() => addQuickNote(note)}
                          style={[styles.noteButton, { borderColor: theme.success, backgroundColor: theme.successLight }]}
                        >
                          <Text variant="bodySm" weight="bold" color="successText">+ R {note}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>

                    {/* 12-key Keypad */}
                    <View style={styles.keypadContainer}>
                      {[
                        ["1", "2", "3"],
                        ["4", "5", "6"],
                        ["7", "8", "9"],
                        [".", "0", "⌫"],
                      ].map((row, rIdx) => (
                        <View key={rIdx} row gap="xs" style={{ width: "100%", height: 38 }}>
                          {row.map((key) => (
                            <TouchableOpacity
                              key={key}
                              activeOpacity={0.7}
                              onPress={() => handleKeypadPress(key)}
                              style={[
                                styles.keypadButton, 
                                { 
                                  backgroundColor: theme.panel, 
                                  borderColor: theme.border 
                                }
                              ]}
                            >
                              <Text variant="body" weight="bold">{key}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      ))}
                    </View>
                  </View>
                ) : (
                  <View flex centered gap="sm" style={{ paddingVertical: Spacing.lg }}>
                    {paymentMethod === "card" && (
                      <>
                        <CreditCard size={32} color={theme.primary} />
                        <Text variant="body" weight="bold">Insert or Tap Card</Text>
                        <Text variant="caption" color="textSecondary" style={{ textAlign: "center", paddingHorizontal: Spacing.xl }}>
                          Instruct customer to tap or insert card into the connected Yoco payment terminal.
                        </Text>
                      </>
                    )}
                    {paymentMethod === "eft" && (
                      <>
                        <Landmark size={32} color={theme.primary} />
                        <Text variant="body" weight="bold">Electronic Funds Transfer</Text>
                        <Text variant="caption" color="textSecondary" style={{ textAlign: "center", paddingHorizontal: Spacing.xl }}>
                          Collect payment via instant EFT. Make sure to verify receipt in bank account before completing.
                        </Text>
                      </>
                    )}
                    {paymentMethod === "loyalty" && (
                      <>
                        <Award size={32} color={theme.warning} />
                        <Text variant="body" weight="bold">Redeem CRM Loyalty Account</Text>
                        {selectedCustomer ? (
                          <Text variant="caption" color="textSecondary" style={{ textAlign: "center", paddingHorizontal: Spacing.xl }}>
                            Paying with customer points/credit. Available loyalty points balance: {selectedCustomer.loyaltyPoints || 0} pts.
                          </Text>
                        ) : (
                          <Text variant="caption" color="error" style={{ textAlign: "center", paddingHorizontal: Spacing.xl }}>
                            No customer linked! Please go back and select a customer CRM account to redeem loyalty rewards.
                          </Text>
                        )}
                      </>
                    )}
                  </View>
                )}
              </View>

              {/* Action checkout button */}
              <View style={{ marginTop: Spacing.md }}>
                <Button
                  size="lg"
                  variant="solid"
                  color="success"
                  loading={isSubmitting}
                  disabled={paymentMethod === "cash" ? cashPaid < total : (paymentMethod === "loyalty" && !selectedCustomer)}
                  iconLeft={<Check size={18} color="white" />}
                  label={`Complete Sale: R ${total.toFixed(2)}`}
                  onPress={handleProcessCheckout}
                  style={{ borderRadius: Radius.xl, height: 48 }}
                />
              </View>
            </View>
          )}

          {/* ========================================================
              STEP 3: SUCCESS SPLASH & RECEIPT DISPATCH
              ======================================================== */}
          {step === 3 && (
            <View flex centered gap="md" style={{ paddingVertical: Spacing.md }}>
              <CheckCircle2 size={56} color={theme.success} style={{ marginBottom: Spacing.xs }} />
              
              <View align="center" gap="xs">
                <Text variant="h2" weight="bold" color="text">Sale Processed Successfully!</Text>
                <Text variant="caption" color="textSecondary">
                  Transaction details saved to Convex cloud records
                </Text>
              </View>

              {/* Subtotal details */}
              <Card shadow="sm" border style={{ padding: Spacing.md, width: "100%", borderColor: theme.border, gap: Spacing.xs }}>
                <View row justify="space-between">
                  <Text variant="caption" color="textSecondary">TRANSACTION ID</Text>
                  <Text variant="caption" weight="bold" color="textSecondary">
                    {generatedOrderId ? generatedOrderId.substring(0, 12) + "..." : "---"}
                  </Text>
                </View>
                <View row justify="space-between">
                  <Text variant="caption" color="textSecondary">TOTAL AMOUNT PAID</Text>
                  <Text variant="bodySm" weight="bold" color="primaryText">R {total.toFixed(2)}</Text>
                </View>
                {paymentMethod === "cash" && (
                  <View row justify="space-between">
                    <Text variant="caption" color="textSecondary">CHANGE DUE CASHIER</Text>
                    <Text variant="bodySm" weight="bold" color="successText">R {changeDue.toFixed(2)}</Text>
                  </View>
                )}
              </Card>

              {/* Three action receipt triggers */}
              <View gap="sm" style={{ width: "100%", marginTop: Spacing.sm }}>
                <Button
                  size="md"
                  variant="solid"
                  color="primary"
                  iconLeft={<Check size={16} color="white" />}
                  label="Send WhatsApp Receipt"
                  onPress={handleShareWhatsApp}
                  style={{ borderRadius: Radius.xl, height: 40 }}
                />

                {/* Email receipt sender */}
                <View row gap="xs" style={{ width: "100%" }}>
                  <Input
                    placeholder="customer@domain.co.za"
                    value={emailInput}
                    onChangeText={setEmailInput}
                    editable={isOnline && !emailSent && !sendingEmail}
                    containerStyle={{ flex: 1 }}
                  />
                  <Button
                    size="md"
                    variant="soft"
                    color={emailSent ? "success" : "primary"}
                    loading={sendingEmail}
                    disabled={!isOnline || emailSent || !emailInput.trim()}
                    iconLeft={emailSent ? <Check size={16} color={theme.success} /> : <Mail size={16} color={theme.primary} />}
                    label={!isOnline ? "Offline" : emailSent ? "Sent" : "Email"}
                    onPress={handleSendEmail}
                    style={{ borderRadius: Radius.xl, height: 40 }}
                  />
                </View>

                {!isOnline && (
                  <View padding="sm" bg="warningLight" rounded="lg" style={{ width: "100%" }}>
                    <Text variant="caption" color="warningText" style={{ textAlign: "center" }}>
                      ⚠️ Email receipts are disabled while operating offline. They will unlock once your sale synchronizes with the server.
                    </Text>
                  </View>
                )}

                <Button
                  size="md"
                  variant="soft"
                  color="secondary"
                  iconLeft={<FileText size={16} color={theme.secondary} />}
                  label="Print PDF Receipt"
                  onPress={handleLocalPDFShare}
                  style={{ borderRadius: Radius.xl, height: 40 }}
                />
              </View>

              <View style={{ height: 1, backgroundColor: theme.border, width: "100%", marginVertical: Spacing.xs }} />

              <Button
                size="lg"
                variant="solid"
                color="primary"
                label="Done & Open New Order"
                onPress={onComplete}
                style={{ width: "100%", borderRadius: Radius.xl, height: 48 }}
              />
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  modalContent: {
    width: "100%",
    height: "90%",
    borderTopLeftRadius: Radius["2xl"],
    borderTopRightRadius: Radius["2xl"],
    borderTopWidth: 1,
    padding: Spacing.lg,
  },
  closeButton: {
    width: 32, 
    height: 32, 
    borderRadius: Radius.full, 
    alignItems: "center", 
    justifyContent: "center",
    borderWidth: 1,
  },
  customerOptionCard: {
    padding: Spacing.md,
    borderRadius: Radius.xl,
    borderWidth: 1,
  },
  paymentChip: {
    flex: 1,
    borderRadius: Radius.xl,
    borderWidth: 1,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  noteButton: {
    flex: 1,
    borderRadius: Radius.xl,
    borderWidth: 1.5,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  keypadContainer: {
    width: "100%",
    gap: Spacing.xs,
  },
  keypadButton: {
    flex: 1,
    borderRadius: Radius.lg,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  }
});
