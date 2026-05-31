import React, { useState, useEffect } from "react";
import { StyleSheet, TouchableOpacity, ScrollView, TextInput, ActivityIndicator, Platform, Linking, Share, Dimensions, Modal, Image } from "react-native";
import { useQuery, useMutation } from "convex/react";
import { Search, Users, UserPlus, Landmark, CreditCard, DollarSign, Award, ChevronRight, CheckCircle2, Send, Mail, FileText, ArrowLeft, X, Check, Phone, ShoppingCart, Trash2, Layers, ChevronUp, AlertTriangle, Package } from "lucide-react-native";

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
import { BottomSheet } from "./ui/BottomSheet";
import { Avatar } from "./ui/Avatar";

interface Product {
  _id: string;
  name: string;
  price: number;
  cost?: number;
  type?: "product" | "service";
  addons?: string[];
  imageUrl?: string;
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
  avatarUrl?: string;
  imageUrl?: string;
}

export interface CheckoutWizardProps {
  isOpen: boolean;
  onClose: () => void;
  cart: CartItem[];
  total: number;
  onComplete: () => void;
  existingOrderId?: string;
  tableId?: string;
  addToCart?: (product: Product, selectedAddons: string[], pricePaid: number) => void;
  removeFromCart?: (productId: string, selectedAddons: string[]) => void;
  deleteFromCart?: (productId: string, selectedAddons: string[]) => void;
  clearCart?: () => void;
}

export const CheckoutWizard: React.FC<CheckoutWizardProps> = ({
  isOpen,
  onClose,
  cart,
  total,
  onComplete,
  existingOrderId,
  tableId,
  addToCart,
  removeFromCart,
  deleteFromCart,
  clearCart,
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
      setStep(3);
    }
  });
  const { mutate: sendEmail } = useOfflineMutation(api.orders.sendEmailReceipt);
  const { mutate: checkoutTable } = useOfflineMutation(api.restaurant.checkoutTable);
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
        email: args.email,
        loyaltyPoints: 0,
        loyaltyStamps: 0,
        cashbackBalance: 0,
        creditLimit: 0,
        creditBalance: 0,
      } as unknown as Customer;
      
      const { setCachedData } = require("@/lib/storage");
      await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);
    }
  });
  const { addOfflineOpToQueue } = useSync();

  // Wizard Step State - 0 is Cart Review, 1 is Customer Selection, 2 is Payment, 3 is Receipts
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generatedOrderId, setGeneratedOrderId] = useState<string | null>(null);
  const [friendlyTxnId, setFriendlyTxnId] = useState<string | null>(null);

  const generateFriendlyTxnId = () => {
    const dateStr = new Date().toISOString().slice(2, 10).replace(/-/g, "");
    const randStr = Math.floor(1000 + Math.random() * 9000);
    return `TXN-${dateStr}-${randStr}`;
  };

  const handleClose = () => {
    if (step === 3) {
      onComplete();
    } else {
      onClose();
    }
  };

  // Step 1: Customer Selection & Inline Creation state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isRegisteringCustomer, setIsRegisteringCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("+27");
  const [newCustEmail, setNewCustEmail] = useState("");
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const [registerErrors, setRegisterErrors] = useState<Record<string, string>>({});

  // Step 2: Payment state
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "eft" | "credit_wallet">("cash");
  const [cashPaidText, setCashPaidText] = useState("");
  const [addedCashItems, setAddedCashItems] = useState<{ id: string; label: string; value: number }[]>([]);
  const cashPaid = (parseFloat(cashPaidText) || 0) + addedCashItems.reduce((sum, item) => sum + item.value, 0);

  // Split Payment and Loyalty Discount state
  const [isSplitPayment, setIsSplitPayment] = useState(false);
  const [splitPayments, setSplitPayments] = useState<{ method: "cash" | "card" | "eft" | "credit_wallet"; amount: number }[]>([]);
  const [applyLoyaltyDiscount, setApplyLoyaltyDiscount] = useState(false);
  const [customSplitAmountText, setCustomSplitAmountText] = useState("");

  const handleAddCashItem = (label: string, value: number) => {
    setAddedCashItems(prev => [...prev, { id: Math.random().toString(), label, value }]);
  };

  const handleRemoveCashItem = (id: string) => {
    setAddedCashItems(prev => prev.filter(item => item.id !== id));
  };

  // Step 3: Receipt state
  const [emailInput, setEmailInput] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);

  const [wizardError, setWizardError] = useState<string | null>(null);

  useEffect(() => {
    if (wizardError) {
      const timer = setTimeout(() => setWizardError(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [wizardError]);

  // Reset states when opening/closing
  useEffect(() => {
    if (isOpen) {
      setStep(0);
      setSelectedCustomer(null);
      setPaymentMethod("cash");
      setCashPaidText("");
      setAddedCashItems([]);
      setSearchQuery("");
      setEmailInput("");
      setEmailSent(false);
      setEmailModalOpen(false);
      setWizardError(null);
      setGeneratedOrderId(null);
      setFriendlyTxnId(null);
      setIsSubmitting(false);
      setIsRegisteringCustomer(false);
      setNewCustName("");
      setNewCustPhone("+27");
      setNewCustEmail("");
      setIsSplitPayment(false);
      setSplitPayments([]);
      setApplyLoyaltyDiscount(false);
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

  const handleRegisterCustomer = async () => {
    if (!activeOrgId) {
      showToast("No active organisation selected", "error");
      return;
    }

    const nextErrors: Record<string, string> = {};
    if (!newCustName.trim()) nextErrors.name = "Customer name is required";
    
    const phoneClean = newCustPhone.trim();
    if (phoneClean && phoneClean !== "+27" && phoneClean.length < 9) {
      nextErrors.phone = "Invalid phone number";
    }

    if (Object.keys(nextErrors).length > 0) {
      setRegisterErrors(nextErrors);
      showToast("Please fix the validation errors", "error");
      return;
    }

    setRegisterErrors({});
    setIsSavingCustomer(true);

    try {
      const tempCustomerId = `offline_cust_${Date.now()}`;
      const payload = {
        organisationId: activeOrgId as any,
        name: newCustName.trim(),
        phone: phoneClean !== "+27" ? phoneClean : undefined,
        tempCustomerId,
      };

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("customer_create", "api.customers.create", payload);

        // Optimistically update cache and local state
        const localCustomer: Customer = {
          _id: tempCustomerId,
          name: newCustName.trim(),
          phone: phoneClean !== "+27" ? phoneClean : undefined,
          loyaltyPoints: 0,
          loyaltyStamps: 0,
        };

        const currentCustomers = customers || [];
        const { setCachedData } = require("@/lib/storage");
        await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);

        showToast(`Customer ${newCustName.trim()} registered locally 👥`, "success");
        setSelectedCustomer(localCustomer);
        setIsRegisteringCustomer(false);
        setNewCustName("");
        setNewCustPhone("+27");
        return;
      }

      const res = await createCustomer(payload);
      if (res !== "queued_offline" && res) {
        showToast(`Customer ${newCustName.trim()} registered successfully`, "success");
        const newCustomer: Customer = {
          _id: res,
          name: newCustName.trim(),
          phone: phoneClean !== "+27" ? phoneClean : undefined,
          loyaltyPoints: 0,
          loyaltyStamps: 0,
        };
        setSelectedCustomer(newCustomer);
      }
      setIsRegisteringCustomer(false);
      setNewCustName("");
      setNewCustPhone("+27");
    } catch (err: any) {
      showToast(err.message || "Failed to register customer", "error");
    } finally {
      setIsSavingCustomer(false);
    }
  };

  // Submit Order Mutation
  const handleProcessCheckout = async () => {
    if (!activeOrgId) return;

    // Calculate loyalty redemption values
    let loyaltyDiscountAmount = 0;
    let pointsRedeemed = 0;
    let cashbackRedeemed = 0;

    if (selectedCustomer && applyLoyaltyDiscount) {
      if (activeOrg?.loyaltyType === "points") {
        const points = selectedCustomer.loyaltyPoints || 0;
        const ratio = activeOrg.loyaltyPointsRatio || 1;
        const pointsValue = points / ratio;
        loyaltyDiscountAmount = Math.min(total, pointsValue);
        pointsRedeemed = Math.floor(loyaltyDiscountAmount * ratio);
      } else if (activeOrg?.loyaltyType === "cashback") {
        const cashback = selectedCustomer.cashbackBalance || (selectedCustomer as any).cashbackBalance || 0;
        loyaltyDiscountAmount = Math.min(total, cashback);
        cashbackRedeemed = loyaltyDiscountAmount;
      }
    }

    const finalTotalDue = total - loyaltyDiscountAmount;

    // Construct payments list and calculate total paid
    let resolvedPayments: { method: "cash" | "card" | "eft" | "credit_wallet"; amount: number }[] = [];
    let calculatedAmountPaid = 0;
    let calculatedChange = 0;

    if (isSplitPayment) {
      resolvedPayments = splitPayments;
      calculatedAmountPaid = splitPayments.reduce((sum, p) => sum + p.amount, 0);
      calculatedChange = Math.max(0, calculatedAmountPaid - finalTotalDue);
      
      if (calculatedAmountPaid < finalTotalDue) {
        setWizardError("Total split payments are insufficient");
        return;
      }
    } else {
      // Single payment mode
      if (paymentMethod === "cash") {
        if (cashPaid < finalTotalDue) {
          setWizardError("Cash paid is insufficient");
          return;
        }
        resolvedPayments = [{ method: "cash", amount: cashPaid }];
        calculatedAmountPaid = cashPaid;
        calculatedChange = Math.max(0, cashPaid - finalTotalDue);
      } else {
        // card, eft, credit_wallet
        resolvedPayments = [{ method: paymentMethod, amount: finalTotalDue }];
        calculatedAmountPaid = finalTotalDue;
        calculatedChange = 0;
      }
    }

    setIsSubmitting(true);
    try {
      let orderId = "";
      const txnId = generateFriendlyTxnId();
      setFriendlyTxnId(txnId);
      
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
        discount: loyaltyDiscountAmount,
        total: finalTotalDue,
        paymentMethod: isSplitPayment ? "cash" as const : (paymentMethod === "credit_wallet" ? "loyalty" as const : paymentMethod),
        amountPaid: calculatedAmountPaid,
        changeGiven: calculatedChange,
        status: "paid" as const,
        localCreatedAt: Date.now(),
        payments: resolvedPayments,
        loyaltyDiscount: loyaltyDiscountAmount > 0 ? loyaltyDiscountAmount : undefined,
        loyaltyPointsRedeemed: pointsRedeemed > 0 ? pointsRedeemed : undefined,
        cashbackRedeemed: cashbackRedeemed > 0 ? cashbackRedeemed : undefined,
      };

      if (!isOnline) {
        if (existingOrderId && tableId) {
          throw new Error("Cannot checkout dining tables while offline");
        }
        
        // Deduct/Apply credit balance locally if offline and using credit wallet
        const creditPay = resolvedPayments.find(p => p.method === "credit_wallet");
        if (selectedCustomer && creditPay && creditPay.amount > 0) {
          const currentCustomers = customers || [];
          const updatedCustomers = currentCustomers.map(c => {
            if (c._id === selectedCustomer._id) {
              const currentDebt = c.creditBalance || 0;
              return { ...c, creditBalance: currentDebt + creditPay.amount };
            }
            return c;
          });
          const { setCachedData } = require("@/lib/storage");
          await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
        }

        // Deduct points/cashback locally if offline and using loyalty discount
        if (selectedCustomer && loyaltyDiscountAmount > 0) {
          const currentCustomers = customers || [];
          const updatedCustomers = currentCustomers.map(c => {
            if (c._id === selectedCustomer._id) {
              const currentPoints = c.loyaltyPoints || 0;
              const currentCashback = c.cashbackBalance || 0;
              return {
                ...c,
                loyaltyPoints: Math.max(0, currentPoints - pointsRedeemed),
                cashbackBalance: Math.max(0, currentCashback - cashbackRedeemed),
              };
            }
            return c;
          });
          const { setCachedData } = require("@/lib/storage");
          await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
        }

        orderId = await addOfflineOrderToQueue(orderPayload);
        setGeneratedOrderId(orderId);
        setStep(3);
        return;
      }

      if (existingOrderId && tableId) {
        orderId = await checkoutTable({
          organisationId: activeOrgId as any,
          tableId: tableId as any,
          paymentMethod: isSplitPayment ? "cash" as const : (paymentMethod === "credit_wallet" ? "loyalty" as const : paymentMethod),
          amountPaid: calculatedAmountPaid,
          changeGiven: calculatedChange,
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
      setStep(3);
    } catch (e: any) {
      setWizardError(e.message || "Failed to record checkout");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Pre-formatted sales receipt for WhatsApp sharing
  const formatReceiptText = (): string => {
    const divider = "-----------------------------";
    const shopName = activeOrg?.name || "BMS POS Terminal";
    const txnCodeLine = friendlyTxnId ? `Transaction Code: ${friendlyTxnId}\n` : "";
    const itemsSection = cart
      .map(item => {
        let addonStr = "";
        if (item.selectedAddons && item.selectedAddons.length > 0) {
          addonStr = "\n  * Extras: " + item.selectedAddons.join(", ");
        }
        return `• ${item.product.name} x${item.qty}: R ${(item.pricePaid * item.qty).toFixed(2)}${addonStr}`;
      })
      .join("\n");

    // Loyalty Discount calculations
    let loyaltyDiscountAmount = 0;
    let pointsRedeemed = 0;
    let cashbackRedeemed = 0;

    if (selectedCustomer && applyLoyaltyDiscount) {
      if (activeOrg?.loyaltyType === "points") {
        const points = selectedCustomer.loyaltyPoints || 0;
        const ratio = activeOrg.loyaltyPointsRatio || 1;
        const pointsValue = points / ratio;
        loyaltyDiscountAmount = Math.min(total, pointsValue);
        pointsRedeemed = Math.floor(loyaltyDiscountAmount * ratio);
      } else if (activeOrg?.loyaltyType === "cashback") {
        const cashback = selectedCustomer.cashbackBalance || (selectedCustomer as any).cashbackBalance || 0;
        loyaltyDiscountAmount = Math.min(total, cashback);
        cashbackRedeemed = loyaltyDiscountAmount;
      }
    }

    const finalTotalDue = total - loyaltyDiscountAmount;

    // Payment Section formatting
    let paymentDetailsText = "";
    if (isSplitPayment) {
      paymentDetailsText = "\nPAYMENTS (SPLIT):";
      for (const p of splitPayments) {
        paymentDetailsText += `\n  - ${p.method.toUpperCase().replace("_", " ")}: R ${p.amount.toFixed(2)}`;
      }
      const totalPaid = splitPayments.reduce((sum, p) => sum + p.amount, 0);
      if (totalPaid > finalTotalDue) {
        paymentDetailsText += `\nChange Given: R ${(totalPaid - finalTotalDue).toFixed(2)}`;
      }
    } else {
      const change = paymentMethod === "cash" ? Math.max(0, cashPaid - finalTotalDue) : 0;
      paymentDetailsText = `\nPayment Method: ${paymentMethod.toUpperCase().replace("_", " ")}`;
      if (paymentMethod === "cash") {
        paymentDetailsText += `\nCash Paid: R ${cashPaid.toFixed(2)}\nChange Given: R ${change.toFixed(2)}`;
      }
    }

    // Discounts section
    const discountText = loyaltyDiscountAmount > 0 
      ? `\nLOYALTY DISCOUNT: - R ${loyaltyDiscountAmount.toFixed(2)}` 
      : "";

    // CRM Loyalty Balance section
    let customerDetails = "\nCustomer: Anonymous Cash Customer";
    let loyaltyBalanceText = "";

    if (selectedCustomer) {
      customerDetails = `\nCustomer: ${selectedCustomer.name}`;
      if (selectedCustomer.phone) {
        customerDetails += ` (${selectedCustomer.phone})`;
      }

      if (activeOrg?.loyaltyType === "points") {
        // Calculate direct spending portion to earn new points
        let directSpend = finalTotalDue;
        if (isSplitPayment) {
          directSpend = splitPayments
            .filter((p) => p.method === "cash" || p.method === "card" || p.method === "eft")
            .reduce((sum, p) => sum + p.amount, 0);
        } else if (paymentMethod === "credit_wallet") {
          directSpend = 0;
        }

        const ratio = activeOrg.loyaltyPointsRatio || 1;
        const earnedPoints = Math.floor(directSpend * ratio);
        const newPoints = Math.max(0, (selectedCustomer.loyaltyPoints || 0) - pointsRedeemed + earnedPoints);
        
        loyaltyBalanceText = `\n${divider}\nLOYALTY ACCOUNT SUMMARY:\n  - Points Redeemed: ${pointsRedeemed} Pts\n  - Points Earned: ${earnedPoints} Pts\n  - Remaining Balance: ${newPoints} Pts`;
      } else if (activeOrg?.loyaltyType === "cashback") {
        // Cashback rate e.g. 5%
        const rate = activeOrg.loyaltyCashbackRate || 0;
        let directSpend = finalTotalDue;
        if (isSplitPayment) {
          directSpend = splitPayments
            .filter((p) => p.method === "cash" || p.method === "card" || p.method === "eft")
            .reduce((sum, p) => sum + p.amount, 0);
        } else if (paymentMethod === "credit_wallet") {
          directSpend = 0;
        }
        
        const earnedCashback = directSpend * (rate / 100);
        const currentCashback = selectedCustomer.cashbackBalance || (selectedCustomer as any).cashbackBalance || 0;
        const newCashback = Math.max(0, currentCashback - cashbackRedeemed + earnedCashback);

        loyaltyBalanceText = `\n${divider}\nLOYALTY ACCOUNT SUMMARY:\n  - Cashback Redeemed: R ${cashbackRedeemed.toFixed(2)}\n  - Cashback Earned: R ${earnedCashback.toFixed(2)}\n  - Remaining Balance: R ${newCashback.toFixed(2)}`;
      } else if (activeOrg?.loyaltyType === "stamps") {
        const goal = activeOrg.loyaltyStampsGoal || 10;
        const newStamps = ((selectedCustomer.loyaltyStamps || 0) + 1) % goal;
        
        loyaltyBalanceText = `\n${divider}\nLOYALTY ACCOUNT SUMMARY:\n  - Stamp Earned! ⭐️\n  - Stamps Balance: ${newStamps}/${goal} stamps`;
      }
    }

    return `=== ${shopName.toUpperCase()} ===\nSALES RECEIPT\nDate: ${new Date().toLocaleString()}\n${txnCodeLine}${divider}${customerDetails}${loyaltyBalanceText}\n${divider}\nITEMS:\n${itemsSection}\n${divider}${discountText}\nTOTAL DUE: R ${finalTotalDue.toFixed(2)}${paymentDetailsText}\n${divider}\nThank you for shopping with us!\n=============================`;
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
      setWizardError("Please enter a valid email");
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
    } catch (e: any) {
      setWizardError(e.message || "Failed to send receipt email");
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
      setWizardError("Failed to compile receipt PDF");
    }
  };

  // Calculations
  const changeDue = Math.max(0, cashPaid - total);
  const outstandingAmount = Math.max(0, total - cashPaid);

  const SCREEN_HEIGHT = Dimensions.get("window").height;
  const sheetHeight = SCREEN_HEIGHT * 0.82;

  const renderProgressBar = () => {
    return (
      <View row align="center" gap="sm" style={{ marginVertical: Spacing.sm, paddingHorizontal: Spacing.md }}>
        {[0, 1, 2, 3].map((s) => {
          const isActive = step >= s;
          let label = "";
          if (s === 0) label = "Order";
          else if (s === 1) label = "Customer";
          else if (s === 2) label = "Payment";
          else if (s === 3) label = "Success";

          return (
            <View key={s} flex style={{ gap: 4 }}>
              <View 
                style={{ 
                  height: 3, 
                  borderRadius: Radius.full, 
                  backgroundColor: isActive ? theme.primary : theme.border 
                }} 
              />
              <Text 
                variant="caption" 
                weight="bold" 
                color={isActive ? "primaryText" : "textMuted"} 
                style={{ fontSize: 9, textAlign: "center" }}
              >
                {label}
              </Text>
            </View>
          );
        })}
      </View>
    );
  };

  const renderFooter = (
    actionLabel: string, 
    onActionPress: () => void, 
    actionColor: "primary" | "success" | "secondary" = "primary",
    actionIconLeft?: React.ReactNode,
    actionIconRight?: React.ReactNode,
    actionDisabled?: boolean,
    actionLoading?: boolean
  ) => {
    return (
      <View row align="center" gap="sm" style={{ marginTop: Spacing.md }}>
        {/* Left Button: Back on step 1, 2; Close on step 0 */}
        {step > 0 ? (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => setStep((prev) => (prev - 1) as any)}
            style={[
              styles.iconFooterButton,
              { backgroundColor: theme.panel, borderColor: theme.border }
            ]}
          >
            <ArrowLeft size={18} color={theme.text} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={handleClose}
            style={[
              styles.iconFooterButton,
              { backgroundColor: theme.panel, borderColor: theme.border }
            ]}
          >
            <X size={18} color={theme.text} />
          </TouchableOpacity>
        )}

        {/* Middle Main Action Button */}
        <Button
          size="lg"
          variant="solid"
          color={actionColor}
          loading={actionLoading}
          disabled={actionDisabled}
          iconLeft={actionIconLeft}
          iconRight={actionIconRight}
          label={actionLabel}
          onPress={onActionPress}
          style={{ flex: 1, borderRadius: Radius.xl, height: 48 }}
        />

        {/* Right Button: Close on step 1, 2; None on step 0 */}
        {step > 0 && (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={handleClose}
            style={[
              styles.iconFooterButton,
              { backgroundColor: theme.panel, borderColor: theme.border }
            ]}
          >
            <X size={18} color={theme.text} />
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <Modal
      visible={isOpen}
      animationType="slide"
      transparent={false}
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <View flex style={{ backgroundColor: theme.background, padding: Spacing.lg, justifyContent: "space-between" }}>
        {/* ========================================================
            HEADER ROW: STEP PROGRESS
            ======================================================== */}
        <View row align="center" justify="center" style={{ marginBottom: Spacing.md, borderBottomColor: theme.border, borderBottomWidth: 0.5, paddingBottom: Spacing.sm }}>
          <View flex>
            {renderProgressBar()}
          </View>
        </View>

        <View flex style={{ flex: 1 }}>
          {wizardError && (
            <View 
              row 
              align="center" 
              gap="sm" 
              bg="errorLight" 
              padding="md" 
              rounded="lg" 
              style={{ 
                marginHorizontal: Spacing.xs, 
                marginBottom: Spacing.md, 
                borderWidth: 1, 
                borderColor: theme.error 
              }}
            >
              <AlertTriangle size={16} color={theme.error} />
              <Text variant="bodySm" weight="semibold" color="errorText" style={{ flex: 1 }}>
                {wizardError}
              </Text>
              <TouchableOpacity onPress={() => setWizardError(null)}>
                <X size={16} color={theme.errorText} />
              </TouchableOpacity>
            </View>
          )}
          {/* ========================================================
              STEP 0: ORDER REVIEW (CART ITEMS & INLINE TOTALS)
              ======================================================== */}
          {step === 0 && (
            <View flex style={{ justifyContent: "space-between", height: "100%" }}>
              <View flex style={{ flex: 1 }}>
                {cart.length === 0 ? (
                  <View flex centered gap="sm" style={{ paddingVertical: Spacing.xl * 2 }}>
                    <ShoppingCart size={40} color={theme.textMuted} />
                    <Text variant="body" weight="bold" color="textSecondary">Active Cart is Empty</Text>
                    <Text variant="caption" color="textMuted">Tap catalogue products/services on the index page to add them.</Text>
                  </View>
                ) : (
                  <ScrollView 
                    showsVerticalScrollIndicator={false}
                    style={{ flex: 1 }}
                    contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}
                  >
                    {cart.map((item, index) => (
                      <Card key={index} border style={{ padding: Spacing.md, borderColor: theme.border, backgroundColor: theme.surface }}>
                        <View row gap="md" align="center">
                          {/* Product Image or Placeholder */}
                          <View 
                            style={{ 
                              width: 48, 
                              height: 48, 
                              borderRadius: Radius.md, 
                              overflow: "hidden", 
                              backgroundColor: theme.panel,
                              alignItems: "center",
                              justifyContent: "center",
                              borderWidth: 0.5,
                              borderColor: theme.border
                            }}
                          >
                            {item.product.imageUrl ? (
                              <Image 
                                source={{ uri: item.product.imageUrl }} 
                                style={{ width: "100%", height: "100%" }} 
                                resizeMode="cover" 
                              />
                            ) : (
                              <Package size={20} color={theme.textMuted} />
                            )}
                          </View>

                          <View flex gap="xs">
                            {/* Row 1: Name (left) and Total Price (right) */}
                            <View row justify="space-between" align="center">
                              <View style={{ flex: 1, marginRight: Spacing.md }}>
                                <Text variant="bodySm" weight="bold" color="text" numberOfLines={1}>
                                  {item.product.name}
                                </Text>
                                
                                {/* Selected Modifiers tags */}
                                {item.selectedAddons.length > 0 && (
                                  <View row gap="xs" style={{ flexWrap: "wrap", marginTop: 2 }}>
                                    {item.selectedAddons.map((addon, aIdx) => (
                                      <View 
                                        key={aIdx} 
                                        row 
                                        align="center" 
                                        gap="xs" 
                                        bg="panel" 
                                        rounded="full" 
                                        paddingX="sm" 
                                        style={{ height: 16 }}
                                      >
                                        <Layers size={8} color={theme.textSecondary} />
                                        <Text variant="caption" color="textSecondary" style={{ fontSize: 8 }}>
                                          {addon}
                                        </Text>
                                      </View>
                                    ))}
                                  </View>
                                )}
                              </View>

                              <Text variant="bodySm" weight="bold" color="primaryText">
                                R {(item.pricePaid * item.qty).toFixed(2)}
                              </Text>
                            </View>

                            {/* Row 2: Unit Price (left) and Qty counter + Delete button (right) */}
                            <View row justify="space-between" align="center">
                              <Text variant="caption" color="textSecondary">
                                R {item.pricePaid.toFixed(2)} ea
                              </Text>

                              {/* Qty counter + Delete button */}
                              <View row align="center" gap="sm">
                                {/* Quantity counter container */}
                                <View row align="center" bg="panel" rounded="full" padding="xs" style={{ height: 32, alignItems: "center" }}>
                                  <TouchableOpacity 
                                    onPress={() => removeFromCart && removeFromCart(item.product._id, item.selectedAddons)}
                                    style={[styles.qtyButton, { backgroundColor: theme.surface, width: 24, height: 24 }]}
                                  >
                                    <Text variant="bodySm" weight="bold" color="text">-</Text>
                                  </TouchableOpacity>
                                  
                                  <Text variant="bodySm" weight="bold" style={{ marginHorizontal: Spacing.sm, minWidth: 14, textAlign: "center" }}>
                                    {item.qty}
                                  </Text>
                                  
                                  <TouchableOpacity 
                                    onPress={() => addToCart && addToCart(item.product, item.selectedAddons, item.pricePaid)}
                                    style={[styles.qtyButton, { backgroundColor: theme.surface, width: 24, height: 24 }]}
                                  >
                                    <Text variant="bodySm" weight="bold" color="text">+</Text>
                                  </TouchableOpacity>
                                </View>

                                {/* Remove item button icon next to it */}
                                <TouchableOpacity 
                                  onPress={() => deleteFromCart && deleteFromCart(item.product._id, item.selectedAddons)}
                                  style={{ 
                                    width: 32, 
                                    height: 32, 
                                    borderRadius: Radius.full, 
                                    backgroundColor: theme.errorLight, 
                                    alignItems: "center", 
                                    justifyContent: "center",
                                    borderWidth: 0.5,
                                    borderColor: theme.error
                                  }}
                                >
                                  <Trash2 size={12} color={theme.error} />
                                </TouchableOpacity>
                              </View>
                            </View>
                          </View>
                        </View>
                      </Card>
                    ))}

                    {/* Order total attached directly to contents inside ScrollView */}
                    <View gap="xs" style={{ marginTop: Spacing.md, borderTopColor: theme.border, borderTopWidth: 1, paddingTop: Spacing.md, paddingHorizontal: Spacing.xs }}>
                      <View row justify="space-between" align="center">
                        <Text variant="body" color="textSecondary">Cart Subtotal:</Text>
                        <Text variant="body" weight="semibold">R {total.toFixed(2)}</Text>
                      </View>
                      <View row justify="space-between" align="center">
                        <Text variant="body" color="textSecondary">Standard Discount:</Text>
                        <Text variant="body" weight="semibold" color="successText">- R 0.00</Text>
                      </View>
                      <View row justify="space-between" align="center" style={{ marginTop: Spacing.xs, borderTopColor: theme.border, borderTopWidth: 0.5, paddingTop: Spacing.xs }}>
                        <Text variant="h3" weight="bold">Total Amount due:</Text>
                        <Text variant="h2" weight="bold" color="successText">R {total.toFixed(2)}</Text>
                      </View>
                    </View>
                  </ScrollView>
                )}
              </View>

              {cart.length > 0 && (
                <View style={{ marginTop: Spacing.md }}>
                  {renderFooter(
                    "Proceed to Payment",
                    () => setStep(1),
                    "success",
                    <Check size={18} color="white" />
                  )}

                  {clearCart && (
                    <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={clearCart}
                      style={{ 
                        alignItems: "center", 
                        paddingVertical: Spacing.sm, 
                        marginTop: Spacing.xs 
                      }}
                    >
                      <Text variant="bodySm" weight="semibold" color="errorText">
                        Clear Order
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          )}

          {/* ========================================================
              STEP 1: CUSTOMER SELECTION (NO TITLE / DESCRIPTION)
              ======================================================== */}
          {step === 1 && (
            <View flex style={{ justifyContent: "space-between", height: "100%" }}>
              {isRegisteringCustomer ? (
                <ScrollView 
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  style={{ flex: 1 }}
                  contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}
                >
                  <Card border style={{ padding: Spacing.md, borderColor: theme.border, backgroundColor: theme.surface, gap: Spacing.md }}>
                    <View row justify="space-between" align="center">
                      <View>
                        <Text variant="body" weight="bold">Register New Customer</Text>
                        <Text variant="caption" color="textMuted">Add customer details inline</Text>
                      </View>
                      <TouchableOpacity onPress={() => setIsRegisteringCustomer(false)}>
                        <X size={16} color={theme.textMuted} />
                      </TouchableOpacity>
                    </View>

                    <View gap="md">
                      <Input
                        label="Customer Full Name"
                        placeholder="e.g. Jack Ndlovu"
                        value={newCustName}
                        onChangeText={(val) => {
                          setNewCustName(val);
                          if (registerErrors.name) setRegisterErrors(prev => ({ ...prev, name: "" }));
                        }}
                        error={registerErrors.name}
                        autoFocus={true}
                      />

                      <Input
                        label="Phone Number (Optional)"
                        placeholder="+27 82 123 4567"
                        value={newCustPhone}
                        onChangeText={(val) => {
                          setNewCustPhone(val);
                          if (registerErrors.phone) setRegisterErrors(prev => ({ ...prev, phone: "" }));
                        }}
                        error={registerErrors.phone}
                        keyboardType="phone-pad"
                      />

                      <View row gap="sm" style={{ marginTop: Spacing.sm }}>
                        <Button
                          size="md"
                          variant="outline"
                          label="Cancel"
                          onPress={() => setIsRegisteringCustomer(false)}
                          style={{ flex: 1, borderRadius: Radius.lg }}
                        />
                        <Button
                          size="md"
                          variant="solid"
                          color="primary"
                          loading={isSavingCustomer}
                          label="Save & Select"
                          onPress={handleRegisterCustomer}
                          style={{ flex: 1, borderRadius: Radius.lg }}
                        />
                      </View>
                    </View>
                  </Card>
                </ScrollView>
              ) : (
                <View flex style={{ flex: 1 }}>
                  {/* Search Bar & Header */}
                  <View row align="center" justify="space-between" style={{ marginBottom: Spacing.sm }}>
                    <Text variant="caption" color="textSecondary" weight="semibold">LINK CRM ACCOUNT</Text>
                    <TouchableOpacity 
                      activeOpacity={0.7}
                      onPress={() => {
                        setNewCustName("");
                        setNewCustPhone("+27");
                        setNewCustEmail("");
                        setRegisterErrors({});
                        setIsRegisteringCustomer(true);
                      }}
                      style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                    >
                      <UserPlus size={12} color={theme.primary} />
                      <Text variant="caption" weight="bold" color="primary">Register Customer</Text>
                    </TouchableOpacity>
                  </View>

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
                    style={{ flex: 1 }}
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
                            onPress={() => setSelectedCustomer(prev => prev?._id === customer._id ? null : customer)}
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
                              <View row align="center" gap="md" style={{ flex: 1 }}>
                                <Avatar
                                  source={customer.avatarUrl || (customer as any).imageUrl}
                                  name={customer.name}
                                  size="sm"
                                />
                                <View gap="xs" style={{ flex: 1 }}>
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
                </View>
              )}

              {/* Action layout */}
              <View style={{ marginTop: Spacing.md }}>
                {renderFooter(
                  selectedCustomer ? `Next: Charge ${selectedCustomer.name}` : "Anonymous Cash Customer",
                  () => setStep(2),
                  "primary",
                  undefined,
                  <ChevronRight size={18} color="white" />
                )}

                {/* Deselect Customer Button for consistency */}
                <TouchableOpacity
                  activeOpacity={0.7}
                  disabled={!selectedCustomer}
                  onPress={() => setSelectedCustomer(null)}
                  style={{ 
                    alignItems: "center", 
                    paddingVertical: Spacing.sm, 
                    marginTop: Spacing.xs,
                    opacity: selectedCustomer ? 1 : 0.4
                  }}
                >
                  <Text variant="bodySm" weight="semibold" color={selectedCustomer ? "errorText" : "textMuted"}>
                    Deselect Customer
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* ========================================================
              STEP 2: PAYMENT REGISTER (NO TITLE / DESCRIPTION)
              ======================================================== */}
          {step === 2 && (
            <View flex style={{ justifyContent: "space-between", height: "100%" }}>
              <View flex style={{ flex: 1 }}>
                <ScrollView 
                  showsVerticalScrollIndicator={false}
                  style={{ flex: 1 }}
                  contentContainerStyle={{ paddingBottom: Spacing.md }}
                >
                  {/* Unified Total & Loyalty Calculations */}
                  {(() => {
                    let pointsValue = 0;
                    let cashbackValue = 0;
                    let maxLoyaltyDiscountAvailable = 0;
                    
                    if (selectedCustomer) {
                      if (activeOrg?.loyaltyType === "points") {
                        const points = selectedCustomer.loyaltyPoints || 0;
                        const ratio = activeOrg.loyaltyPointsRatio || 1;
                        pointsValue = points / ratio;
                        maxLoyaltyDiscountAvailable = Math.min(total, pointsValue);
                      } else if (activeOrg?.loyaltyType === "cashback") {
                        cashbackValue = selectedCustomer.cashbackBalance || (selectedCustomer as any).cashbackBalance || 0;
                        maxLoyaltyDiscountAvailable = Math.min(total, cashbackValue);
                      }
                    }

                    const loyaltyDiscountAmount = applyLoyaltyDiscount ? maxLoyaltyDiscountAvailable : 0;
                    const finalTotalDue = total - loyaltyDiscountAmount;

                    const splitPaidSoFar = splitPayments.reduce((sum, p) => sum + p.amount, 0);
                    const remainingSplitDue = Math.max(0, finalTotalDue - splitPaidSoFar);
                    const splitChangeDue = Math.max(0, splitPaidSoFar - finalTotalDue);

                    const creditWalletCap = selectedCustomer ? Math.max(0, (selectedCustomer.creditLimit || 0) - (selectedCustomer.creditBalance || 0)) : 0;

                    const singleCashChangeDue = Math.max(0, cashPaid - finalTotalDue);
                    const singleCashOutstandingAmount = Math.max(0, finalTotalDue - cashPaid);

                    return (
                      <View gap="sm">
                        {/* Total Card Display */}
                        <Card shadow="sm" border style={{ padding: Spacing.md, borderColor: theme.border }}>
                          <View row justify="space-between" align="center">
                            <View gap="xs">
                              {loyaltyDiscountAmount > 0 && (
                                <View row align="center" gap="xs">
                                  <Text variant="caption" color="textSecondary" style={{ textDecorationLine: "line-through" }}>
                                    Retail: R {total.toFixed(2)}
                                  </Text>
                                  <View bg="warningLight" paddingX="sm" paddingY="2" rounded="full">
                                    <Text variant="caption" weight="bold" color="warningText" style={{ fontSize: 8 }}>
                                      Loyalty applied: -R {loyaltyDiscountAmount.toFixed(2)}
                                    </Text>
                                  </View>
                                </View>
                              )}
                              <Text variant="caption" color="textSecondary" weight="semibold">AMOUNT PAYABLE</Text>
                              <Text variant="h1" weight="bold" color="primaryText">
                                R {finalTotalDue.toFixed(2)}
                              </Text>
                            </View>
                            {selectedCustomer && (
                              <View row align="center" gap="sm">
                                <Avatar
                                  source={selectedCustomer.avatarUrl || (selectedCustomer as any).imageUrl}
                                  name={selectedCustomer.name}
                                  size="sm"
                                />
                                <View align="flex-start">
                                  <Text variant="caption" color="textSecondary" weight="semibold">LINKED CUSTOMER</Text>
                                  <Text variant="bodySm" weight="bold" color="successText">{selectedCustomer.name}</Text>
                                </View>
                              </View>
                            )}
                          </View>
                        </Card>

                        {/* CRM Optional Loyalty Discount callout */}
                        {selectedCustomer && (activeOrg?.loyaltyType === "points" || activeOrg?.loyaltyType === "cashback") && (
                          <Card 
                            border 
                            style={{ 
                              padding: Spacing.md, 
                              borderColor: theme.warning, 
                              backgroundColor: (applyLoyaltyDiscount && maxLoyaltyDiscountAvailable > 0) ? theme.warningLight : theme.panel,
                              gap: Spacing.xs 
                            }}
                          >
                            <View row align="center" justify="space-between">
                              <View row align="center" gap="sm">
                                <Award size={18} color={theme.warningText} />
                                <View>
                                  <Text variant="bodySm" weight="bold" color="text">CRM Loyalty Discount</Text>
                                  <Text variant="caption" color="textSecondary">
                                    {activeOrg?.loyaltyType === "points" 
                                      ? `Available: ${selectedCustomer?.loyaltyPoints || 0} Pts (R ${pointsValue.toFixed(2)})`
                                      : `Available Cashback: R ${(selectedCustomer?.cashbackBalance || 0).toFixed(2)}`
                                    }
                                  </Text>
                                </View>
                              </View>
                              
                              {maxLoyaltyDiscountAvailable > 0 ? (
                                <TouchableOpacity
                                  activeOpacity={0.8}
                                  onPress={() => setApplyLoyaltyDiscount(prev => !prev)}
                                  style={{
                                    flexDirection: "row",
                                    alignItems: "center",
                                    paddingHorizontal: Spacing.md,
                                    paddingVertical: Spacing.sm,
                                    borderRadius: Radius.lg,
                                    borderWidth: 1,
                                    borderColor: theme.warning,
                                    backgroundColor: applyLoyaltyDiscount ? theme.warning : theme.surface,
                                  }}
                                >
                                  {applyLoyaltyDiscount && <Check size={12} color="white" style={{ marginRight: 4 }} />}
                                  <Text variant="caption" weight="bold" style={{ color: applyLoyaltyDiscount ? "white" : theme.warningText }}>
                                    {applyLoyaltyDiscount ? "Applied" : "Apply Discount"}
                                  </Text>
                                </TouchableOpacity>
                              ) : (
                                <View
                                  style={{
                                    paddingHorizontal: Spacing.md,
                                    paddingVertical: Spacing.sm,
                                    borderRadius: Radius.lg,
                                    borderWidth: 1,
                                    borderColor: theme.border,
                                    backgroundColor: theme.surface,
                                  }}
                                >
                                  <Text variant="caption" weight="bold" style={{ color: theme.textSecondary }}>
                                    R 0.00 Available
                                  </Text>
                                </View>
                              )}
                            </View>
                          </Card>
                        )}

                        {/* Split Payment Switch Box */}
                        <Card border style={{ padding: Spacing.md, borderColor: theme.border, backgroundColor: theme.surface }}>
                          <View row justify="space-between" align="center">
                            <View>
                              <Text variant="bodySm" weight="bold">Split Payment Mode</Text>
                              <Text variant="caption" color="textSecondary">Pay using multiple cards/cash splits</Text>
                            </View>
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() => {
                                setIsSplitPayment(prev => !prev);
                                setSplitPayments([]);
                              }}
                              style={{
                                width: 50,
                                height: 28,
                                borderRadius: Radius.full,
                                backgroundColor: isSplitPayment ? theme.primary : theme.panel,
                                padding: 2,
                                justifyContent: "center",
                                alignItems: isSplitPayment ? "flex-end" : "flex-start",
                                borderWidth: 1,
                                borderColor: theme.border
                              }}
                            >
                              <View style={{ width: 22, height: 22, borderRadius: Radius.full, backgroundColor: "white", elevation: 2, shadowColor: "rgba(0,0,0,0.1)", shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.2, shadowRadius: 1 }} />
                            </TouchableOpacity>
                          </View>
                        </Card>

                        {/* ==========================================
                            SPLIT PAYMENT INTERFACE
                            ========================================== */}
                        {isSplitPayment ? (
                          <View gap="sm" style={{ marginTop: Spacing.xs }}>
                            {/* Splits status card */}
                            <Card border style={{ padding: Spacing.md, borderColor: theme.border, backgroundColor: theme.panel, gap: Spacing.xs }}>
                              <View row justify="space-between">
                                <Text variant="caption" color="textSecondary" weight="semibold">TOTAL PAYABLE:</Text>
                                <Text variant="caption" weight="bold">R {finalTotalDue.toFixed(2)}</Text>
                              </View>
                              <View row justify="space-between">
                                <Text variant="caption" color="textSecondary" weight="semibold">TOTAL PAID SO FAR:</Text>
                                <Text variant="caption" weight="bold" color="successText">R {splitPaidSoFar.toFixed(2)}</Text>
                              </View>
                              <View style={{ height: 1, backgroundColor: theme.border, my: 2 }} />
                              
                              {splitPaidSoFar >= finalTotalDue ? (
                                <View row justify="space-between">
                                  <Text variant="caption" color="successText" weight="bold">CHANGE DUE CASHIER:</Text>
                                  <Text variant="bodySm" weight="bold" color="successText">R {splitChangeDue.toFixed(2)}</Text>
                                </View>
                              ) : (
                                <View row justify="space-between">
                                  <Text variant="caption" color="error" weight="bold">OUTSTANDING AMOUNT:</Text>
                                  <Text variant="bodySm" weight="bold" color="error">R {remainingSplitDue.toFixed(2)}</Text>
                                </View>
                              )}
                            </Card>

                            {/* Added payments list */}
                            {splitPayments.length > 0 && (
                              <View style={{ paddingHorizontal: Spacing.xs }}>
                                <Text variant="caption" color="textMuted" weight="bold" style={{ marginBottom: 4 }}>ADDED PAYMENT PARTS:</Text>
                                <View gap="xs">
                                  {splitPayments.map((p, idx) => (
                                    <View key={idx} row justify="space-between" align="center" padding="sm" rounded="lg" style={{ backgroundColor: theme.surface, borderWidth: 0.5, borderColor: theme.border }}>
                                      <View row align="center" gap="sm">
                                        <CheckCircle2 size={14} color={theme.success} />
                                        <Text variant="bodySm" weight="bold">
                                          {p.method.toUpperCase().replace("_", " ")}
                                        </Text>
                                      </View>
                                      <View row align="center" gap="md">
                                        <Text variant="bodySm" weight="bold" color="primaryText">
                                          R {p.amount.toFixed(2)}
                                        </Text>
                                        <TouchableOpacity 
                                          onPress={() => setSplitPayments(prev => prev.filter((_, i) => i !== idx))}
                                          style={{ padding: 4, backgroundColor: theme.errorLight, borderRadius: Radius.full }}
                                        >
                                          <Trash2 size={12} color={theme.error} />
                                        </TouchableOpacity>
                                      </View>
                                    </View>
                                  ))}
                                </View>
                              </View>
                            )}

                            {/* Add Payment parts input & controls */}
                            {remainingSplitDue > 0 && (
                              <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm }}>
                                <Text variant="caption" color="textSecondary" weight="bold">ADD PAYMENT PART</Text>
                                <View row gap="sm" align="center">
                                  <Input
                                    placeholder={`Amount (e.g. ${remainingSplitDue.toFixed(2)})`}
                                    value={customSplitAmountText}
                                    onChangeText={setCustomSplitAmountText}
                                    keyboardType="numeric"
                                    style={{ flex: 1 }}
                                  />
                                  <TouchableOpacity 
                                    activeOpacity={0.7}
                                    onPress={() => setCustomSplitAmountText(remainingSplitDue.toFixed(2))}
                                    style={{ paddingHorizontal: Spacing.md, height: 40, backgroundColor: theme.panel, borderColor: theme.border, borderWidth: 1, borderRadius: Radius.lg, alignItems: "center", justifyContent: "center" }}
                                  >
                                    <Text variant="caption" weight="bold">Remaining</Text>
                                  </TouchableOpacity>
                                </View>

                                {/* Trigger buttons row */}
                                <View row gap="xs" style={{ flexWrap: "wrap", marginTop: 4 }}>
                                  {(["cash", "card", "eft"] as const).map((method) => (
                                    <TouchableOpacity
                                      key={method}
                                      activeOpacity={0.8}
                                      onPress={() => {
                                        const amt = parseFloat(customSplitAmountText) || remainingSplitDue;
                                        if (amt <= 0) return;
                                        const finalAmt = method === "cash" ? amt : Math.min(amt, remainingSplitDue);
                                        setSplitPayments(prev => [...prev, { method, amount: finalAmt }]);
                                        setCustomSplitAmountText("");
                                      }}
                                      style={{
                                        flex: 1,
                                        height: 36,
                                        borderRadius: Radius.lg,
                                        borderWidth: 1,
                                        borderColor: theme.primary,
                                        backgroundColor: theme.primaryLight,
                                        alignItems: "center",
                                        justifyContent: "center"
                                      }}
                                    >
                                      <Text variant="caption" weight="bold" color="primary" style={{ textTransform: "uppercase" }}>
                                        + {method}
                                      </Text>
                                    </TouchableOpacity>
                                  ))}

                                  {/* Credit Wallet Split option */}
                                  {selectedCustomer && (selectedCustomer.creditLimit || 0) > 0 && (
                                    <TouchableOpacity
                                      activeOpacity={0.8}
                                      disabled={creditWalletCap <= 0}
                                      onPress={() => {
                                        const amt = parseFloat(customSplitAmountText) || remainingSplitDue;
                                        if (amt <= 0) return;
                                        const finalAmt = Math.min(amt, remainingSplitDue, creditWalletCap);
                                        if (finalAmt <= 0) {
                                          setWizardError("Customer credit cap reached");
                                          return;
                                        }
                                        setSplitPayments(prev => [...prev, { method: "credit_wallet", amount: finalAmt }]);
                                        setCustomSplitAmountText("");
                                      }}
                                      style={{
                                        width: "100%",
                                        height: 36,
                                        borderRadius: Radius.lg,
                                        borderWidth: 1,
                                        borderColor: creditWalletCap > 0 ? theme.warning : theme.border,
                                        backgroundColor: creditWalletCap > 0 ? theme.warningLight : theme.panel,
                                        alignItems: "center",
                                        justifyContent: "center",
                                        marginTop: 4,
                                        opacity: creditWalletCap > 0 ? 1 : 0.5
                                      }}
                                    >
                                      <Text variant="caption" weight="bold" color={creditWalletCap > 0 ? "warningText" : "textMuted"} style={{ textTransform: "uppercase" }}>
                                        + Credit Wallet (R {creditWalletCap.toFixed(2)} remaining)
                                      </Text>
                                    </TouchableOpacity>
                                  )}
                                </View>
                              </Card>
                            )}
                          </View>
                        ) : (
                          /* ==========================================
                              SINGLE PAYMENT INTERFACE
                              ========================================== */
                          <View gap="sm" style={{ marginTop: Spacing.xs }}>
                            {/* Payment Method Select Chips */}
                            <View row gap="xs">
                              {(["cash", "card", "eft"] as const).map((method) => {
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
                                    <Text variant="caption" weight="bold" style={{ color: isSelected ? "white" : theme.text, textTransform: "uppercase" }}>
                                      {method}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}

                              {/* Single Credit Wallet Chip if customer credit active */}
                              {selectedCustomer && (selectedCustomer.creditLimit || 0) > 0 && (
                                <TouchableOpacity
                                  activeOpacity={0.8}
                                  onPress={() => setPaymentMethod("credit_wallet")}
                                  style={[
                                    styles.paymentChip,
                                    {
                                      borderColor: paymentMethod === "credit_wallet" ? theme.warning : theme.border,
                                      backgroundColor: paymentMethod === "credit_wallet" ? theme.warning : theme.surface,
                                      flex: 1.2
                                    }
                                  ]}
                                >
                                  <Text variant="caption" weight="bold" style={{ color: paymentMethod === "credit_wallet" ? "white" : theme.warningText, textTransform: "uppercase" }}>
                                    Credit Wallet
                                  </Text>
                                </TouchableOpacity>
                              )}
                            </View>

                            <View style={{ minHeight: 220, marginTop: Spacing.xs }}>
                              {paymentMethod === "cash" && (
                                <View flex gap="md">
                                  {/* Cash Details & Changes */}
                                  <View row align="center" justify="space-between" style={{ paddingHorizontal: Spacing.xs }}>
                                    <View style={{ flex: 1 }}>
                                      <Text variant="caption" color="textMuted">CASH RECEIVED (RAND)</Text>
                                      <View row align="center" gap="sm" style={{ marginTop: 2 }}>
                                        <Text style={{ fontSize: 20, fontWeight: "700", color: theme.text }}>
                                          R {cashPaid.toFixed(2)}
                                        </Text>
                                        {(cashPaidText !== "" || addedCashItems.length > 0) ? (
                                          <TouchableOpacity 
                                            onPress={() => {
                                              setCashPaidText("");
                                              setAddedCashItems([]);
                                            }}
                                            activeOpacity={0.7}
                                            style={{ 
                                              backgroundColor: theme.panel, 
                                              padding: 4, 
                                              borderRadius: Radius.full,
                                              borderWidth: 0.5,
                                              borderColor: theme.border,
                                              alignItems: "center",
                                              justifyContent: "center"
                                            }}
                                          >
                                            <X size={12} color={theme.textSecondary} />
                                          </TouchableOpacity>
                                        ) : null}
                                      </View>
                                    </View>

                                    {cashPaid >= finalTotalDue ? (
                                      <View align="flex-end">
                                        <Text variant="caption" color="successText" weight="bold">CHANGE DUE</Text>
                                        <Text variant="h2" weight="bold" color="successText">
                                          R {singleCashChangeDue.toFixed(2)}
                                        </Text>
                                      </View>
                                    ) : (
                                      <View align="flex-end">
                                        <Text variant="caption" color="error" weight="bold">OUTSTANDING</Text>
                                        <Text variant="h2" weight="bold" color="error">
                                          R {singleCashOutstandingAmount.toFixed(2)}
                                        </Text>
                                      </View>
                                    )}
                                  </View>

                                  {/* Note/Coin Quick Select */}
                                  <ScrollView 
                                    horizontal 
                                    showsHorizontalScrollIndicator={false}
                                    contentContainerStyle={{ gap: Spacing.xs, paddingHorizontal: Spacing.xs }}
                                    style={{ maxHeight: 36, marginVertical: Spacing.xs }}
                                  >
                                    {[
                                      { label: "R 200", val: 200 },
                                      { label: "R 100", val: 100 },
                                      { label: "R 50", val: 50 },
                                      { label: "R 20", val: 20 },
                                      { label: "R 10", val: 10 },
                                      { label: "R 5", val: 5 },
                                      { label: "R 2", val: 2 },
                                      { label: "R 1", val: 1 },
                                      { label: "50c", val: 0.5 },
                                      { label: "20c", val: 0.2 },
                                      { label: "10c", val: 0.1 },
                                    ].map((item) => {
                                      const isNote = item.val >= 10;
                                      return (
                                        <TouchableOpacity
                                          key={item.label}
                                          activeOpacity={0.8}
                                          onPress={() => handleAddCashItem(item.label, item.val)}
                                          style={{
                                            height: 32,
                                            paddingHorizontal: Spacing.md,
                                            borderRadius: isNote ? Radius.lg : Radius.full,
                                            borderWidth: 1,
                                            borderColor: isNote ? theme.success : theme.border,
                                            backgroundColor: isNote ? theme.successLight : theme.panel,
                                            alignItems: "center",
                                            justifyContent: "center"
                                          }}
                                        >
                                          <Text variant="bodySm" weight="bold" color={isNote ? "successText" : "text"}>
                                            {item.label}
                                          </Text>
                                        </TouchableOpacity>
                                      );
                                    })}
                                  </ScrollView>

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

                                  {/* Cash details tags */}
                                  {addedCashItems.length > 0 && (
                                    <View style={{ marginTop: Spacing.sm, paddingHorizontal: Spacing.xs }}>
                                      <View row gap="xs" style={{ flexWrap: "wrap", width: "100%" }}>
                                        {addedCashItems.map((item) => (
                                          <TouchableOpacity
                                            key={item.id}
                                            activeOpacity={0.7}
                                            onPress={() => handleRemoveCashItem(item.id)}
                                            style={{
                                              flexDirection: "row",
                                              alignItems: "center",
                                              backgroundColor: theme.successLight,
                                              borderColor: theme.success,
                                              borderWidth: 0.5,
                                              borderRadius: Radius.full,
                                              paddingHorizontal: Spacing.sm,
                                              height: 26,
                                              gap: 4,
                                              marginBottom: 4
                                            }}
                                          >
                                            <Text variant="caption" weight="bold" color="successText">
                                              {item.label}
                                            </Text>
                                            <X size={10} color={theme.successText} />
                                          </TouchableOpacity>
                                        ))}
                                      </View>
                                    </View>
                                  )}
                                </View>
                              )}

                              {paymentMethod === "card" && (
                                <View flex centered gap="sm" style={{ paddingVertical: Spacing.lg }}>
                                  <CreditCard size={32} color={theme.primary} />
                                  <Text variant="body" weight="bold">Insert or Tap Card</Text>
                                  <Text variant="caption" color="textSecondary" style={{ textAlign: "center", paddingHorizontal: Spacing.xl }}>
                                    Instruct customer to tap or insert card into the connected Yoco payment terminal.
                                  </Text>
                                </View>
                              )}

                              {paymentMethod === "eft" && (
                                <View flex centered gap="sm" style={{ paddingVertical: Spacing.lg }}>
                                  <Landmark size={32} color={theme.primary} />
                                  <Text variant="body" weight="bold">Electronic Funds Transfer</Text>
                                  <Text variant="caption" color="textSecondary" style={{ textAlign: "center", paddingHorizontal: Spacing.xl }}>
                                    Collect payment via instant EFT. Make sure to verify receipt in bank account before completing.
                                  </Text>
                                </View>
                              )}

                              {paymentMethod === "credit_wallet" && (
                                <View flex centered gap="sm" style={{ paddingVertical: Spacing.lg }}>
                                  <Award size={32} color={theme.warning} />
                                  <Text variant="body" weight="bold">Debit Customer Book Account</Text>
                                  {selectedCustomer ? (
                                    <View style={{ alignItems: "center", gap: 4 }}>
                                      <Text variant="caption" color="textSecondary" style={{ textAlign: "center", paddingHorizontal: Spacing.xl }}>
                                        Charging entire purchase total to **{selectedCustomer.name}**&apos;s book tab.
                                      </Text>
                                      <Text variant="bodySm" weight="bold" color="warningText" style={{ marginTop: Spacing.xs }}>
                                        Remaining Credit Wallet Cap: R {creditWalletCap.toFixed(2)}
                                      </Text>
                                    </View>
                                  ) : (
                                    <Text variant="caption" color="error" style={{ textAlign: "center", paddingHorizontal: Spacing.xl }}>
                                      No customer linked! Select a customer CRM account to use credit wallet features.
                                    </Text>
                                  )}
                                </View>
                              )}
                            </View>
                          </View>
                        )}
                      </View>
                    );
                  })()}
                </ScrollView>
              </View>

              {/* Action checkout button */}
              {(() => {
                let pointsValue = 0;
                let cashbackValue = 0;
                let maxLoyaltyDiscountAvailable = 0;
                
                if (selectedCustomer) {
                  if (activeOrg?.loyaltyType === "points") {
                    const points = selectedCustomer.loyaltyPoints || 0;
                    const ratio = activeOrg.loyaltyPointsRatio || 1;
                    pointsValue = points / ratio;
                    maxLoyaltyDiscountAvailable = Math.min(total, pointsValue);
                  } else if (activeOrg?.loyaltyType === "cashback") {
                    cashbackValue = selectedCustomer.cashbackBalance || (selectedCustomer as any).cashbackBalance || 0;
                    maxLoyaltyDiscountAvailable = Math.min(total, cashbackValue);
                  }
                }

                const loyaltyDiscountAmount = applyLoyaltyDiscount ? maxLoyaltyDiscountAvailable : 0;
                const finalTotalDue = total - loyaltyDiscountAmount;

                const splitPaidSoFar = splitPayments.reduce((sum, p) => sum + p.amount, 0);
                const creditWalletCap = selectedCustomer ? Math.max(0, (selectedCustomer.creditLimit || 0) - (selectedCustomer.creditBalance || 0)) : 0;

                let checkoutButtonDisabled = false;
                if (isSplitPayment) {
                  checkoutButtonDisabled = splitPaidSoFar < finalTotalDue;
                } else {
                  if (paymentMethod === "cash") {
                    checkoutButtonDisabled = cashPaid < finalTotalDue;
                  } else if (paymentMethod === "credit_wallet") {
                    checkoutButtonDisabled = !selectedCustomer || finalTotalDue > creditWalletCap;
                  }
                }

                return (
                  <View style={{ marginTop: Spacing.md }}>
                    {renderFooter(
                      `Complete Sale: R ${finalTotalDue.toFixed(2)}`,
                      handleProcessCheckout,
                      "success",
                      <Check size={18} color="white" />,
                      undefined,
                      checkoutButtonDisabled,
                      isSubmitting
                    )}

                    {!isSplitPayment && paymentMethod === "cash" && (
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => {
                          setCashPaidText("");
                          setAddedCashItems([]);
                        }}
                        style={{ 
                          alignItems: "center", 
                          paddingVertical: Spacing.sm, 
                          marginTop: Spacing.xs 
                        }}
                      >
                        <Text variant="bodySm" weight="semibold" color="errorText">
                          Clear Cash Selection
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })()}
            </View>
          )}

          {/* ========================================================
              STEP 3: SUCCESS SPLASH (NO DESCRIPTION)
              ======================================================== */}
          {step === 3 && (
            <View flex style={{ justifyContent: "space-between", height: "100%" }}>
              <ScrollView 
                showsVerticalScrollIndicator={false}
                style={{ flex: 1 }}
                contentContainerStyle={{ gap: Spacing.md, paddingVertical: Spacing.xs, alignItems: "center" }}
              >
                <CheckCircle2 size={56} color={theme.success} style={{ marginBottom: Spacing.xs, marginTop: Spacing.md }} />
                
                <View align="center" gap="xs">
                  <Text variant="h2" weight="bold" color="text">Sale Processed Successfully!</Text>
                </View>

                {/* Subtotal details */}
                <Card shadow="sm" border style={{ padding: Spacing.md, width: "100%", borderColor: theme.border, gap: Spacing.xs }}>
                  <View row justify="space-between">
                    <Text variant="caption" color="textSecondary">TRANSACTION ID</Text>
                    <Text variant="caption" weight="bold" color="textSecondary">
                      {friendlyTxnId || "---"}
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

                {/* Receipt share triggers */}
                <View row gap="sm" style={{ width: "100%", marginTop: Spacing.sm }}>
                  <Button
                    size="md"
                    variant="solid"
                    color="primary"
                    iconLeft={<Send size={16} color="white" />}
                    label="Send WhatsApp"
                    onPress={handleShareWhatsApp}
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
              </ScrollView>

              <View style={{ marginTop: Spacing.md }}>
                <View style={{ height: 1, backgroundColor: theme.border, width: "100%", marginBottom: Spacing.sm }} />
                <Button
                  size="lg"
                  variant="solid"
                  color="primary"
                  label="Done & Open New Order"
                  onPress={onComplete}
                  style={{ width: "100%", borderRadius: Radius.xl, height: 48 }}
                />
              </View>
            </View>
          )}
        </View>
      </View>

      {/* Email Input Popup Modal */}
      <Modal
        visible={emailModalOpen}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setEmailModalOpen(false)}
      >
        <View 
          centered 
          style={{ 
            flex: 1, 
            backgroundColor: "rgba(0, 0, 0, 0.5)",
            padding: Spacing.lg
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
            <View row justify="space-between" align="center">
              <Text variant="body" weight="bold">Email Receipt</Text>
              <TouchableOpacity onPress={() => setEmailModalOpen(false)}>
                <X size={16} color={theme.textMuted} />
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
  iconFooterButton: {
    width: 48,
    height: 48,
    borderRadius: Radius.xl,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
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
  },
  qtyButton: {
    width: 32, 
    height: 32, 
    borderRadius: Radius.full, 
    alignItems: "center", 
    justifyContent: "center",
    borderWidth: 0.5,
    borderColor: "rgba(0,0,0,0.05)",
  }
});
