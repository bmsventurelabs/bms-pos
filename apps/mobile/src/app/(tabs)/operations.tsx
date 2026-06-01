import React, { useState, useEffect, useMemo } from "react";
import { formatPhoneNumber, formatCurrency } from "@/lib/formatters";
import { StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Switch, Platform, TextInput, Modal, KeyboardAvoidingView } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation } from "convex/react";
import { 
  Calendar as CalendarIcon, Users, User, Phone, Layers, Award, Coffee, RefreshCw, 
  Car, Plus, Play, CheckCircle2, PackageCheck, X, Sparkles, Clock, FileText,
  ShoppingBag, ShoppingCart, MessageSquare, AlertCircle, MapPin, Truck, Check, HelpCircle, Package,
  Search, ArrowLeft, Settings
} from "lucide-react-native";

// UI System Components
import { View } from "@/components/ui/View";
import { Text } from "@/components/ui/Text";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useTheme, useThemeColors } from "@/components/ui/theme-provider";
import { Spacing, Radius } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { api } from "../../../../../convex/_generated/api";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Avatar } from "@/components/ui/Avatar";
import { Input } from "@/components/ui/Input";
import { CheckoutWizard } from "@/components/CheckoutWizard";
import { ProductCatalogSelector } from "@/components/ProductCatalogSelector";
import { RegisterCustomerModal } from "@/components/RegisterCustomerModal";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";
import { setCachedData } from "@/lib/storage";

// Helper utilities for vehicle formatting
const formatLicensePlate = (text: string): string => {
  const cleaned = text.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const chunks = cleaned.match(/.{1,2}/g);
  return chunks ? chunks.join(" ") : "";
};

const capitalizeWords = (str: string): string => {
  return str
    .split(" ")
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
};


export default function OperationsScreen() {
  const insets = useSafeAreaInsets();
  const theme = useThemeColors();
  const { isDark } = useTheme();
  const { showToast } = useToast();
  const { activeOrg, activeOrgId } = useOrganization();

  // Offline context hooks
  const { isOnline } = useConnection();
  const { addOfflineOpToQueue, addOfflineOrderToQueue, triggerManualSync } = useSync();

  const businessType = activeOrg?.businessType || "car wash"; // Fallback to car wash for testing

  // --- SQLite Cache-First queries using useOfflineQuery ---
  const { data: queueItems } = useOfflineQuery<any[]>(
    api.carWash.listQueue,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:carwash_queue:${activeOrgId}`
  );
  
  const { data: bays } = useOfflineQuery<any[]>(
    api.carWash.listBays,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:carwash_bays:${activeOrgId}`
  );

  const { data: members } = useOfflineQuery<any[]>(
    api.organisations.listMembers,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:members:${activeOrgId}`
  );

  const { data: productsList } = useOfflineQuery<any[]>(
    api.products.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:products:${activeOrgId}`
  );

  const { data: customers } = useOfflineQuery<any[]>(
    api.customers.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:customers:${activeOrgId}`
  );

  // --- Convex Hooks for Salon Scheduler ---
  const { data: salonBookings } = useOfflineQuery<any[]>(
    api.salon.listBookings,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:salon_bookings:${activeOrgId}`
  );

  // Mutations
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

  const { mutate: updateCustomer } = useOfflineMutation(api.customers.update, {
    offlineOp: { type: "customer_update", mutationName: "api.customers.update" },
    onOfflineQueue: async (args) => {
      const currentCustomers = customers || [];
      const updatedCustomers = currentCustomers.map(c => {
        if (c._id === args.customerId) {
          return { ...c, vehicles: args.vehicles };
        }
        return c;
      });
      await setCachedData(`cache:customers:${activeOrgId}`, updatedCustomers);
    }
  });

  const { mutate: addQueueItem } = useOfflineMutation(api.carWash.addQueueItem, {
    offlineOp: { type: "car_wash_add", mutationName: "api.carWash.addQueueItem" },
    onOfflineQueue: async (args) => {
      const currentQueue = queueItems || [];
      const localItem = {
        _id: `offline_vehicle_${Date.now()}`,
        organisationId: activeOrgId,
        vehiclePlate: args.vehiclePlate.trim().toUpperCase(),
        vehicleModel: args.vehicleModel.trim(),
        productId: args.productId,
        customerId: args.customerId || undefined,
        status: "queue",
        productName: productsList?.find((p: any) => p._id === args.productId)?.name || "Wash Service",
        productPrice: productsList?.find((p: any) => p._id === args.productId)?.price || 0,
        customerName: customers?.find((c: any) => c._id === args.customerId)?.name || undefined,
        washerName: "Unassigned",
        bayName: "Unassigned",
        localCreatedAt: Date.now()
      };
      await setCachedData(`cache:carwash_queue:${activeOrgId}`, [...currentQueue, localItem]);
    }
  });

  const { mutate: assignWasherAndBay } = useOfflineMutation(api.carWash.assignWasherAndBay, {
    offlineOp: { type: "car_wash_assign", mutationName: "api.carWash.assignWasherAndBay" },
    onOfflineQueue: async (args) => {
      const currentQueue = queueItems || [];
      const washerUser = members?.find((m: any) => m.userId === args.washerId);
      const bayItem = bays?.find((b: any) => b._id === args.bayId);
      
      const updatedQueue = currentQueue.map((item: any) => {
        if (item._id === args.queueItemId) {
          return {
            ...item,
            status: "progress",
            washerId: args.washerId,
            bayId: args.bayId,
            washerName: washerUser ? (washerUser.name || `${washerUser.firstName || ""} ${washerUser.lastName || ""}`.trim()) : "Washer",
            bayName: bayItem?.name || "Bay",
          };
        }
        return item;
      });
      await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);

      const currentBays = bays || [];
      const updatedBays = currentBays.map((b: any) => {
        if (b._id === args.bayId) {
          return { ...b, status: "occupied" };
        }
        return b;
      });
      await setCachedData(`cache:carwash_bays:${activeOrgId}`, updatedBays);
    }
  });

  const { mutate: updateStatus } = useOfflineMutation(api.carWash.updateStatus, {
    offlineOp: { type: "car_wash_status", mutationName: "api.carWash.updateStatus" },
    onOfflineQueue: async (args) => {
      const currentQueue = queueItems || [];
      const targetItem = currentQueue.find((item: any) => item._id === args.queueItemId);
      const updatedQueue = currentQueue.map((item: any) => {
        if (item._id === args.queueItemId) {
          return {
            ...item,
            status: args.status,
          };
        }
        return item;
      });
      await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);

      if (targetItem) {
        if (targetItem.status === "progress" && args.status !== "progress" && targetItem.bayId) {
          const currentBays = bays || [];
          const updatedBays = currentBays.map((b: any) => {
            if (b._id === targetItem.bayId) {
              return { ...b, status: "free" };
            }
            return b;
          });
          await setCachedData(`cache:carwash_bays:${activeOrgId}`, updatedBays);
        }

        if (args.status === "progress" && targetItem.bayId) {
          const currentBays = bays || [];
          const updatedBays = currentBays.map((b: any) => {
            if (b._id === targetItem.bayId) {
              return { ...b, status: "occupied" };
            }
            return b;
          });
          await setCachedData(`cache:carwash_bays:${activeOrgId}`, updatedBays);
        }
      }
    }
  });

  const { mutate: seedBays } = useOfflineMutation(api.carWash.seedBays);

  const { mutate: createSalonBooking } = useOfflineMutation(api.salon.createBooking, {
    offlineOp: { type: "salon_booking", mutationName: "api.salon.createBooking" },
    onOfflineQueue: async (args) => {
      const currentBookings = salonBookings || [];
      const stylistUser = members?.find((m: any) => m.userId === args.stylistId);
      
      const localBooking = {
        _id: `offline_booking_${Date.now()}`,
        organisationId: activeOrgId,
        customerId: args.customerId,
        productId: args.productId,
        stylistId: args.stylistId || undefined,
        bookingTime: args.bookingTime,
        durationMinutes: args.durationMinutes,
        status: "pending",
        notes: args.notes || undefined,
        customerName: customers?.find((c: any) => c._id === args.customerId)?.name || "Customer",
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
      const updatedBookings = currentBookings.map((b: any) => {
        if (b._id === args.bookingId) {
          return { ...b, status: args.status };
        }
        return b;
      });
      await setCachedData(`cache:salon_bookings:${activeOrgId}`, updatedBookings);
    }
  });

  const { mutate: assignSalonStylist } = useOfflineMutation(api.salon.assignStylist, {
    offlineOp: { type: "salon_assign", mutationName: "api.salon.assignStylist" },
    onOfflineQueue: async (args) => {
      const currentBookings = salonBookings || [];
      const stylistUser = members?.find((m: any) => m.userId === args.stylistId);
      const updatedBookings = currentBookings.map((b: any) => {
        if (b._id === args.bookingId) {
          return {
            ...b,
            stylistId: args.stylistId || undefined,
            stylistName: stylistUser ? (stylistUser.name || `${stylistUser.firstName || ""} ${stylistUser.lastName || ""}`.trim()) : "Unassigned"
          };
        }
        return b;
      });
      await setCachedData(`cache:salon_bookings:${activeOrgId}`, updatedBookings);
    }
  });

  // --- Convex Hooks for Restaurant ---
  const { data: restaurantTables } = useOfflineQuery<any[]>(
    api.restaurant.listTables,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:restaurant_tables:${activeOrgId}`
  );
  const { mutate: seedTables } = useOfflineMutation(api.restaurant.seedTables);
  const { mutate: startTab } = useOfflineMutation(api.restaurant.startTab);
  const { mutate: addItemsToTab } = useOfflineMutation(api.restaurant.addItemsToTab, {
    offlineOp: { type: "restaurant_add_items", mutationName: "api.restaurant.addItemsToTab" },
    onOfflineQueue: async (args) => {
      const currentTables = restaurantTables || [];
      const updatedTables = currentTables.map((t: any) => {
        if (t._id === args.tableId) {
          const existingItems = t.activeOrder?.items || [];
          const nextItems = [...existingItems];
          args.items.forEach((item: any) => {
            const match = nextItems.find((x: any) => x.productId === item.productId);
            if (match) {
              match.qty += item.qty;
            } else {
              nextItems.push({
                productId: item.productId,
                name: item.name,
                qty: item.qty,
                price: item.price,
                cost: item.cost,
              });
            }
          });

          const nextSubtotal = nextItems.reduce((sum, x) => sum + x.price * x.qty, 0);
          return {
            ...t,
            status: "occupied",
            activeOrder: {
              ...t.activeOrder,
              _id: t.activeOrder?._id || `offline_order_${Date.now()}`,
              organisationId: activeOrgId,
              tableId: t._id,
              items: nextItems,
              subtotal: nextSubtotal,
              discount: t.activeOrder?.discount || 0,
              total: nextSubtotal,
              customerId: args.customerId || undefined,
              customerName: customers?.find((c: any) => c._id === args.customerId)?.name || undefined,
            }
          };
        }
        return t;
      });
      await setCachedData(`cache:restaurant_tables:${activeOrgId}`, updatedTables);
    }
  });
  const { mutate: updateTableStatus } = useOfflineMutation(api.restaurant.updateTableStatus, {
    offlineOp: { type: "restaurant_table_status", mutationName: "api.restaurant.updateTableStatus" },
    onOfflineQueue: async (args) => {
      const currentTables = restaurantTables || [];
      const updatedTables = currentTables.map((t: any) => {
        if (t._id === args.tableId) {
          return {
            ...t,
            status: args.status,
            activeOrder: args.status === "free" ? undefined : t.activeOrder,
          };
        }
        return t;
      });
      await setCachedData(`cache:restaurant_tables:${activeOrgId}`, updatedTables);
    }
  });

  // --- Convex Hooks for Retail Order Manager ---
  const { data: ordersList } = useOfflineQuery<any[]>(
    api.orders.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:orders:${activeOrgId}`
  );
  const { mutate: createOnlineOrder } = useOfflineMutation(api.orders.createOnlineOrder);
  const { mutate: updateFulfillmentStatus } = useOfflineMutation(api.orders.updateFulfillmentStatus);
  const createOrder = useMutation(api.orders.create);

  // --- UI States for Checkout Wizard Integration ---
  const [genericCheckoutOpen, setGenericCheckoutOpen] = useState(false);
  const [genericCheckoutCart, setGenericCheckoutCart] = useState<any[]>([]);
  const [genericCheckoutTotal, setGenericCheckoutTotal] = useState(0);
  const [genericCheckoutCustomerId, setGenericCheckoutCustomerId] = useState<string | undefined>(undefined);
  const [genericCheckoutOrderId, setGenericCheckoutOrderId] = useState<string | undefined>(undefined);
  const [genericCheckoutStep, setGenericCheckoutStep] = useState<0 | 1 | 2 | 3>(0);
  const [genericOnCompleteCallback, setGenericOnCompleteCallback] = useState<(() => void) | null>(null);

  // Mark as Paid Checkbox toggles inside Action Sheets
  const [carWashMarkAsPaidToggled, setCarWashMarkAsPaidToggled] = useState(false);
  const [salonMarkAsPaidToggled, setSalonMarkAsPaidToggled] = useState(false);

  // --- UI States for Car Wash Workflow ---
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isActionModalOpen, setIsActionModalOpen] = useState(false);
  const [selectedQueueItem, setSelectedQueueItem] = useState<any>(null);

  // Multi-step Add Vehicle States
  const [addStep, setAddStep] = useState<1 | 2 | 3>(1);
  const [customerSearchQuery, setCustomerSearchQuery] = useState("");
  const [vehicleSearchQuery, setVehicleSearchQuery] = useState("");
  const [serviceSearchQuery, setServiceSearchQuery] = useState("");
  const [isRegisteringCustomer, setIsRegisteringCustomer] = useState(false);
  const [isRegisteringVehicle, setIsRegisteringVehicle] = useState(false);
  const [vehiclePlateInput, setVehiclePlateInput] = useState("");
  const [vehicleModelInput, setVehicleModelInput] = useState("");
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);

  // Form Field States
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [vehicleModel, setVehicleModel] = useState("");
  const [carWashSelectedItems, setCarWashSelectedItems] = useState<any[]>([]);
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

  // --- UI States for Restaurant Floor Grid & Dining Tabs ---
  const [isTableDrawerOpen, setIsTableDrawerOpen] = useState(false);
  const [isAddItemsOpen, setIsAddItemsOpen] = useState(false);
  const [isStatusSheetOpen, setIsStatusSheetOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [selectedTable, setSelectedTable] = useState<any>(null);
  
  // Selection states for adding items to tab
  const [draftOrderItems, setDraftOrderItems] = useState<Record<string, number>>({}); // productId -> qty
  const [draftCustomerId, setDraftCustomerId] = useState<string | null>(null);

  // State for Salon Booking step wizard
  const [bookingStep, setBookingStep] = useState<0 | 1 | 2 | 3>(0);

  // --- UI States for Retail Order Manager Workflow ---
  const [retailFilter, setRetailFilter] = useState<"all" | "whatsapp" | "ecommerce" | "marketplace">("all");
  const [isExternalOrderModalOpen, setIsExternalOrderModalOpen] = useState(false);
  const [isOrderDetailModalOpen, setIsOrderDetailModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<any>(null);

  // External Order Form States
  const [orderSource, setOrderSource] = useState<"whatsapp" | "ecommerce" | "marketplace">("whatsapp");
  const [orderCustomerId, setOrderCustomerId] = useState<string | null>(null);
  const [orderGuestName, setOrderGuestName] = useState("");
  const [orderItems, setOrderItems] = useState<Record<string, number>>({});
  const [orderNotes, setOrderNotes] = useState("");
  const [orderAddress, setOrderAddress] = useState("");
  const [orderPrepaid, setOrderPrepaid] = useState(false);
  const [orderPaymentMethod, setOrderPaymentMethod] = useState<"cash" | "card" | "eft" | "loyalty">("cash");

  const resetOrderForm = () => {
    setOrderSource("whatsapp");
    setOrderCustomerId(null);
    setOrderGuestName("");
    setOrderItems({});
    setOrderNotes("");
    setOrderAddress("");
    setOrderPrepaid(false);
    setOrderPaymentMethod("cash");
  };

  // Memoized online orders with client-resolved customer names and details
  const resolvedOrders = useMemo(() => {
    if (!ordersList) return [];
    return ordersList.map((order: any) => {
      const cust = customers?.find(c => c._id === order.customerId);
      return {
        ...order,
        customerName: cust?.name || order.guestName,
        customerPhone: cust?.phone,
      };
    });
  }, [ordersList, customers]);

  // Filtered list of online orders
  const onlineOrders = useMemo(() => {
    return resolvedOrders.filter((order: any) => {
      const isOnline = order.orderSource && order.orderSource !== "pos" && order.fulfillmentStatus;
      const sourceMatch = retailFilter === "all" || order.orderSource === retailFilter;
      return isOnline && sourceMatch && order.fulfillmentStatus !== "cancelled";
    });
  }, [resolvedOrders, retailFilter]);

  // Helper for age of order
  const getOrderAge = (localCreatedAt: number) => {
    const diff = Date.now() - localCreatedAt;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  };

  // Helper for channel display styling
  const getChannelConfig = (source: string) => {
    switch (source) {
      case "whatsapp":
        return {
          label: "WhatsApp",
          color: "#10B981",
          bgColor: isDark ? "#064E3B" : "#D1FAE5",
          textColor: isDark ? "#A7F3D0" : "#065F46",
          icon: <MessageSquare size={10} color={isDark ? "#A7F3D0" : "#065F46"} />,
        };
      case "ecommerce":
        return {
          label: "Online",
          color: "#6366F1",
          bgColor: isDark ? "#312E81" : "#E0E7FF",
          textColor: isDark ? "#C7D2FE" : "#3730A3",
          icon: <ShoppingCart size={10} color={isDark ? "#C7D2FE" : "#3730A3"} />,
        };
      case "marketplace":
        return {
          label: "Market",
          color: "#F59E0B",
          bgColor: isDark ? "#78350F" : "#FEF3C7",
          textColor: isDark ? "#FDE68A" : "#92400E",
          icon: <Package size={10} color={isDark ? "#FDE68A" : "#92400E"} />,
        };
      default:
        return {
          label: "POS Store",
          color: "#6B7280",
          bgColor: isDark ? "#374151" : "#F3F4F6",
          textColor: isDark ? "#D1D5DB" : "#374151",
          icon: <ShoppingBag size={10} color={isDark ? "#D1D5DB" : "#374151"} />,
        };
    }
  };

  // Create External Order Action
  const handleCreateExternalOrder = async () => {
    if (!activeOrgId) return;
    const itemEntries = Object.entries(orderItems);
    if (itemEntries.length === 0) {
      showToast("Please select at least one product", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const itemsList = itemEntries.map(([id, qty]) => {
        const prod = productsList?.find(p => p._id === id);
        return {
          productId: id as any,
          name: prod?.name || "Unknown Product",
          qty,
          price: prod?.price || 0,
          cost: prod?.cost,
        };
      });

      const subtotal = itemsList.reduce((sum, item) => sum + item.price * item.qty, 0);
      const discount = 0;
      const total = subtotal - discount;

      await createOnlineOrder({
        organisationId: activeOrgId as any,
        customerId: orderCustomerId as any || undefined,
        items: itemsList,
        subtotal,
        discount,
        total,
        paymentMethod: orderPrepaid ? orderPaymentMethod : "cash",
        amountPaid: orderPrepaid ? total : 0,
        changeGiven: 0,
        status: orderPrepaid ? "paid" : "open",
        orderSource: orderSource,
        fulfillmentStatus: "pending",
        deliveryAddress: orderAddress.trim() || undefined,
        notes: orderNotes.trim() || undefined,
      });

      showToast("External order logged successfully!", "success");
      setIsExternalOrderModalOpen(false);
      resetOrderForm();
    } catch (err: any) {
      showToast(err.message || "Failed to log external order", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Fulfillment transition
  const handleFulfillmentTransition = async (nextStatus: "pending" | "preparing" | "ready" | "shipped" | "completed" | "cancelled", markAsPaid?: boolean) => {
    if (!activeOrgId || !selectedOrder) return;

    setIsSubmitting(true);
    try {
      await updateFulfillmentStatus({
        organisationId: activeOrgId as any,
        orderId: selectedOrder._id,
        fulfillmentStatus: nextStatus,
        markAsPaid,
      });

      showToast(`Order status updated to ${nextStatus}`, "success");
      
      setSelectedOrder((prev: any) => {
        if (!prev) return null;
        return {
          ...prev,
          fulfillmentStatus: nextStatus,
          status: (nextStatus === "completed" && markAsPaid !== false) ? "paid" : prev.status,
        };
      });

      if (nextStatus === "completed" || nextStatus === "cancelled") {
        setIsOrderDetailModalOpen(false);
        setSelectedOrder(null);
      }
    } catch (err: any) {
      showToast(err.message || "Failed to update fulfillment status", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // WhatsApp Alert deep link
  const handleSendWhatsAppAlert = async () => {
    if (!selectedOrder) return;
    const phone = selectedOrder.customerPhone || "";
    if (!phone) {
      showToast("Customer has no registered phone number", "error");
      return;
    }

    const cleanPhone = phone.replace(/[^0-9+]/g, ""); // Keep only digits and +
    const shopName = activeOrg?.name || "BMS Retail";
    const orderNum = selectedOrder._id.substring(0, 6);
    const total = formatCurrency(selectedOrder.total);
    
    let statusText = "";
    let msgDetail = "";

    switch (selectedOrder.fulfillmentStatus) {
      case "pending":
        statusText = "PENDING 🕒";
        msgDetail = "We have received your order and our staff will begin preparing it shortly.";
        break;
      case "preparing":
        statusText = "PREPARING / PACKING 📦";
        msgDetail = "We are currently packing your ordered items with care.";
        break;
      case "ready":
        statusText = "READY FOR PICKUP 🛍️";
        msgDetail = "Your package is ready! Please visit our store to collect your items.";
        break;
      case "shipped":
        statusText = "OUT FOR DELIVERY 🚚";
        msgDetail = "Your package has been handed to our courier and is on its way to your address.";
        break;
      case "completed":
        statusText = "DELIVERED & COMPLETED ✅";
        msgDetail = "Your order has been successfully delivered and completed. Thank you for your support!";
        break;
      default:
        statusText = "CONFIRMED";
        msgDetail = "Thank you for shopping with us.";
    }

    const messageText = `Hi *${selectedOrder.customerName || "Customer"}*!\n\nThis is *${shopName}* notifying you that your Order *#${orderNum}* (Total: *${total}*) is now *${statusText}*.\n\n${msgDetail}\n\nThank you for choosing *${shopName}*!`;
    const encodedMsg = encodeURIComponent(messageText);
    const url = `whatsapp://send?phone=${cleanPhone}&text=${encodedMsg}`;

    try {
      const { Linking } = require("react-native");
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
        showToast("WhatsApp deep-link opened!", "success");
      } else {
        // Fallback to web WhatsApp if native app is not supported or present in emulator
        const webUrl = `https://wa.me/${cleanPhone.replace("+", "")}?text=${encodedMsg}`;
        await Linking.openURL(webUrl);
        showToast("Opening web WhatsApp fallback...", "success");
      }
    } catch (err) {
      showToast("Failed to open WhatsApp native app", "error");
    }
  };

  // --- POS Conversion Handlers ---
  const handleConvertCarWashToPosSale = () => {
    if (!selectedQueueItem) return;
    setIsActionModalOpen(false);
    
    const conversionPayload = {
      opsId: selectedQueueItem._id,
      businessType: "car wash",
      customerId: selectedQueueItem.customerId,
      items: [
        {
          productId: selectedQueueItem.productId,
          name: selectedQueueItem.productName,
          price: selectedQueueItem.productPrice,
          qty: 1,
          addons: []
        }
      ]
    };

    router.push({
      pathname: "/",
      params: {
        convertFromOps: JSON.stringify(conversionPayload)
      }
    });
  };

  const handleConvertSalonToPosSale = () => {
    if (!selectedBooking) return;
    setIsBookingActionOpen(false);
    
    const conversionPayload = {
      opsId: selectedBooking._id,
      businessType: "salon",
      customerId: selectedBooking.customerId,
      items: [
        {
          productId: selectedBooking.productId,
          name: selectedBooking.productName,
          price: selectedBooking.productPrice,
          qty: 1,
          addons: []
        }
      ]
    };

    router.push({
      pathname: "/",
      params: {
        convertFromOps: JSON.stringify(conversionPayload)
      }
    });
  };

  const handleConvertRestaurantToPosSale = () => {
    if (!selectedTable || !selectedTable.activeOrder) return;
    setIsTableDrawerOpen(false);
    
    const conversionPayload = {
      opsId: selectedTable._id,
      businessType: "restaurant",
      customerId: selectedTable.activeOrder.customerId,
      items: selectedTable.activeOrder.items.map((item: any) => ({
        productId: item.productId,
        name: item.name,
        price: item.price,
        cost: item.cost,
        qty: item.qty,
        addons: item.selectedAddons || []
      }))
    };

    router.push({
      pathname: "/",
      params: {
        convertFromOps: JSON.stringify(conversionPayload)
      }
    });
  };

  const handleConvertRetailToPosSale = () => {
    if (!selectedOrder) return;
    setIsOrderDetailModalOpen(false);
    
    const conversionPayload = {
      opsId: selectedOrder._id,
      businessType: "retail",
      customerId: selectedOrder.customerId,
      items: selectedOrder.items.map((item: any) => ({
        productId: item.productId,
        name: item.name,
        price: item.price,
        cost: item.cost,
        qty: item.qty,
        addons: item.selectedAddons || []
      }))
    };

    router.push({
      pathname: "/",
      params: {
        convertFromOps: JSON.stringify(conversionPayload)
      }
    });
  };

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
        } catch (err: any) {
          console.warn("Failed to auto-seed bays:", err);
        }
      };
      triggerSeed();
    }
  }, [businessType, activeOrgId, bays, isOnline]);

  // --- Auto-Seed Default Tables on Mount if Empty ---
  useEffect(() => {
    if (businessType === "restaurant" && activeOrgId && restaurantTables && restaurantTables.length === 0) {
      const triggerSeed = async () => {
        try {
          if (!isOnline) {
            const defaultTables = Array.from({ length: 8 }, (_, i) => ({
              _id: `local_table_${i + 1}_${activeOrgId}`,
              organisationId: activeOrgId,
              name: `Table ${i + 1}`,
              status: "free",
              capacity: 4,
            }));
            await setCachedData(`cache:restaurant_tables:${activeOrgId}`, defaultTables);
            showToast("Initialized standard dining tables locally (operating offline) 🍽️", "success");
            return;
          }
          await seedTables({ organisationId: activeOrgId as any });
          showToast("Initialized standard dining tables", "success");
        } catch (err: any) {
          console.warn("Failed to auto-seed restaurant tables:", err);
        }
      };
      triggerSeed();
    }
  }, [businessType, activeOrgId, restaurantTables, isOnline]);

  const handleRefresh = () => {
    triggerManualSync?.();
    showToast("Syncing operations board...", "success");
  };

  // --- Filter services from products catalog ---
  const services = productsList?.filter(p => p.type === "service" && !p.archived) || [];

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
    setAddStep(1);
    setCustomerSearchQuery("");
    setVehicleSearchQuery("");
    setServiceSearchQuery("");
    setIsRegisteringCustomer(false);
    setIsRegisteringVehicle(false);
    setVehiclePlateInput("");
    setVehicleModelInput("");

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
    const formattedPlate = formatLicensePlate(vehiclePlate);
    if (!formattedPlate) {
      showToast("License plate is required", "error");
      return;
    }
    const formattedModel = capitalizeWords(vehicleModel.trim());
    if (!formattedModel) {
      showToast("Vehicle model is required", "error");
      return;
    }
    if (carWashSelectedItems.length === 0) {
      showToast("Please select at least one wash service", "error");
      return;
    }

    const primaryItem = carWashSelectedItems[0];

    setIsSubmitting(true);
    try {
      const tempId = `offline_vehicle_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      const resolvedCustomerId = selectedCustomerId === "anonymous" ? undefined : (selectedCustomerId as any || undefined);
      const payload = {
        organisationId: activeOrgId as any,
        vehiclePlate: formattedPlate,
        vehicleModel: formattedModel,
        productId: primaryItem.product._id as any,
        customerId: resolvedCustomerId,
        tempId,
      };

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("car_wash_add", "api.carWash.addQueueItem", payload);
        
        // Optimistic local cache update
        const currentQueue = queueItems || [];
        const localItem = {
          _id: tempId,
          organisationId: activeOrgId,
          vehiclePlate: formattedPlate,
          vehicleModel: formattedModel,
          productId: primaryItem.product._id,
          customerId: resolvedCustomerId,
          status: "queue",
          productName: primaryItem.product.name,
          productPrice: primaryItem.pricePaid,
          customerName: resolvedCustomerId ? customers?.find(c => c._id === resolvedCustomerId)?.name : undefined,
          washerName: "Unassigned",
          bayName: "Unassigned",
          localCreatedAt: Date.now()
        };
        await setCachedData(`cache:carwash_queue:${activeOrgId}`, [...currentQueue, localItem]);
        
        showToast("Vehicle added to queue locally (operating offline) 🚗", "success");
        setIsAddModalOpen(false);
        setVehiclePlate("");
        setVehicleModel("");
        setCarWashSelectedItems([]);
        setSelectedCustomerId(null);
        return;
      }

      await addQueueItem(payload);
      showToast("Vehicle added to queue", "success");
      setIsAddModalOpen(false);
      setVehiclePlate("");
      setVehicleModel("");
      setCarWashSelectedItems([]);
      setSelectedCustomerId(null);
    } catch (err: any) {
      showToast(err.message || "Failed to add vehicle", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartPaymentForCarWash = (item: any) => {
    if (!activeOrgId || !item) return;
    
    // Check if there is an existing unpaid order linked
    const existingOrderId = item.orderId || undefined;

    setGenericCheckoutCart([
      {
        product: {
          _id: item.productId,
          name: item.productName,
          price: item.productPrice,
        },
        qty: 1,
        selectedAddons: [],
        pricePaid: item.productPrice
      }
    ]);
    setGenericCheckoutTotal(item.productPrice);
    setGenericCheckoutCustomerId(item.customerId || undefined);
    setGenericCheckoutOrderId(existingOrderId);
    setGenericCheckoutStep(2); // directly to Payment details keypad step 2
    
    setGenericOnCompleteCallback(() => async (orderId?: string) => {
      // update queue status to collected and link orderId!
      if (!isOnline) {
        await addOfflineOpToQueue("car_wash_status", "api.carWash.updateStatus", {
          organisationId: activeOrgId as any,
          queueItemId: item._id,
          status: "collected",
          orderId,
        });
        const currentQueue = queueItems || [];
        const updatedQueue = currentQueue.map((q: any) => {
          if (q._id === item._id) return { ...q, status: "collected", orderId };
          return q;
        });
        await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);
      } else {
        await updateStatus({
          organisationId: activeOrgId as any,
          queueItemId: item._id,
          status: "collected",
          orderId,
        });
      }
      showToast("Vehicle wash finalized & paid successfully! 🏁", "success");
    });

    setIsActionModalOpen(false);
    setGenericCheckoutOpen(true);
  };

  const handleCollectWithoutPaymentForCarWash = async (item: any) => {
    if (!activeOrgId || !item) return;
    setIsSubmitting(true);
    try {
      const orderItems = [
        {
          productId: item.productId,
          name: item.productName,
          qty: 1,
          price: item.productPrice,
          staffId: item.washerId || undefined,
        }
      ];

      const orderPayload = {
        organisationId: activeOrgId as any,
        customerId: item.customerId || undefined,
        items: orderItems,
        subtotal: item.productPrice,
        discount: 0,
        total: item.productPrice,
        paymentMethod: "cash" as const, // default placeholder
        amountPaid: 0, // collected without payment!
        changeGiven: 0,
        status: "open" as const, // unpaid!
        localCreatedAt: Date.now(),
      };

      // 1. Create unpaid transaction
      let orderId = "";
      if (!isOnline) {
        orderId = await addOfflineOrderToQueue(orderPayload);
        const currentOrders = ordersList || [];
        const localOrder = {
          _id: orderId,
          organisationId: activeOrgId,
          customerId: item.customerId,
          cashierId: "offline",
          items: orderItems,
          subtotal: item.productPrice,
          discount: 0,
          total: item.productPrice,
          paymentMethod: "cash",
          amountPaid: 0,
          changeGiven: 0,
          status: "open",
          localCreatedAt: Date.now()
        };
        await setCachedData(`cache:orders:${activeOrgId}`, [localOrder, ...currentOrders]);
      } else {
        const res = await createOrder(orderPayload);
        orderId = res;
      }

      // 2. Mark queue item as collected
      if (!isOnline) {
        await addOfflineOpToQueue("car_wash_status", "api.carWash.updateStatus", {
          organisationId: activeOrgId as any,
          queueItemId: item._id,
          status: "collected",
          orderId,
        });
        const currentQueue = queueItems || [];
        const updatedQueue = currentQueue.map((q: any) => {
          if (q._id === item._id) return { ...q, status: "collected", orderId };
          return q;
        });
        await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);
      } else {
        await updateStatus({
          organisationId: activeOrgId as any,
          queueItemId: item._id,
          status: "collected",
          orderId,
        });
      }

      showToast("Vehicle wash marked as collected without payment 👋", "success");
      setIsActionModalOpen(false);
    } catch (err: any) {
      showToast(err.message || "Failed to finalize wash", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartPaymentForSalon = (item: any) => {
    if (!activeOrgId || !item) return;

    const existingOrderId = item.orderId || undefined;

    setGenericCheckoutCart([
      {
        product: {
          _id: item.productId,
          name: item.productName,
          price: item.productPrice,
        },
        qty: 1,
        selectedAddons: [],
        pricePaid: item.productPrice
      }
    ]);
    setGenericCheckoutTotal(item.productPrice);
    setGenericCheckoutCustomerId(item.customerId || undefined);
    setGenericCheckoutOrderId(existingOrderId);
    setGenericCheckoutStep(2); // directly to Payment details step 2
    
    setGenericOnCompleteCallback(() => async (orderId?: string) => {
      // update booking status to completed and link orderId!
      if (!isOnline) {
        await addOfflineOpToQueue("salon_status", "api.salon.updateBookingStatus", {
          organisationId: activeOrgId as any,
          bookingId: item._id,
          status: "completed",
          orderId,
        });
        const currentBookings = salonBookings || [];
        const updatedBookings = currentBookings.map((b: any) => {
          if (b._id === item._id) return { ...b, status: "completed", orderId };
          return b;
        });
        await setCachedData(`cache:salon_bookings:${activeOrgId}`, updatedBookings);
      } else {
        await updateSalonBookingStatus({
          organisationId: activeOrgId as any,
          bookingId: item._id,
          status: "completed",
          orderId,
        });
      }
      showToast("Styling appointment paid & completed successfully! 🏁", "success");
    });

    setIsBookingActionOpen(false);
    setGenericCheckoutOpen(true);
  };

  const handleCollectWithoutPaymentForSalon = async (item: any) => {
    if (!activeOrgId || !item) return;
    setIsSubmitting(true);
    try {
      const orderItems = [
        {
          productId: item.productId,
          name: item.productName,
          qty: 1,
          price: item.productPrice,
          staffId: item.stylistId || undefined,
        }
      ];

      const orderPayload = {
        organisationId: activeOrgId as any,
        customerId: item.customerId || undefined,
        items: orderItems,
        subtotal: item.productPrice,
        discount: 0,
        total: item.productPrice,
        paymentMethod: "cash" as const, // default placeholder
        amountPaid: 0, // unpaid
        changeGiven: 0,
        status: "open" as const, // unpaid
        localCreatedAt: Date.now(),
      };

      // 1. Create unpaid transaction
      let orderId = "";
      if (!isOnline) {
        orderId = await addOfflineOrderToQueue(orderPayload);
        const currentOrders = ordersList || [];
        const localOrder = {
          _id: orderId,
          organisationId: activeOrgId,
          customerId: item.customerId,
          cashierId: "offline",
          items: orderItems,
          subtotal: item.productPrice,
          discount: 0,
          total: item.productPrice,
          paymentMethod: "cash",
          amountPaid: 0,
          changeGiven: 0,
          status: "open",
          localCreatedAt: Date.now()
        };
        await setCachedData(`cache:orders:${activeOrgId}`, [localOrder, ...currentOrders]);
      } else {
        const res = await createOrder(orderPayload);
        orderId = res;
      }

      // 2. Mark booking completed
      if (!isOnline) {
        await addOfflineOpToQueue("salon_status", "api.salon.updateBookingStatus", {
          organisationId: activeOrgId as any,
          bookingId: item._id,
          status: "completed",
          orderId,
        });
        const currentBookings = salonBookings || [];
        const updatedBookings = currentBookings.map((b: any) => {
          if (b._id === item._id) return { ...b, status: "completed", orderId };
          return b;
        });
        await setCachedData(`cache:salon_bookings:${activeOrgId}`, updatedBookings);
      } else {
        await updateSalonBookingStatus({
          organisationId: activeOrgId as any,
          bookingId: item._id,
          status: "completed",
          orderId,
        });
      }

      showToast("Appointment marked completed without payment 👋", "success");
      setIsBookingActionOpen(false);
    } catch (err: any) {
      showToast(err.message || "Failed to finalize appointment", "error");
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
      const payload = {
        organisationId: activeOrgId as any,
        queueItemId: selectedQueueItem._id as any,
        washerId: selectedWasherId as any,
        bayId: selectedBayId as any,
      };

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("car_wash_assign", "api.carWash.assignWasherAndBay", payload);

        // Optimistic local cache update for queue items
        const currentQueue = queueItems || [];
        const washerUser = members?.find(m => m.userId === selectedWasherId);
        const bayItem = bays?.find(b => b._id === selectedBayId);
        
        const updatedQueue = currentQueue.map(item => {
          if (item._id === selectedQueueItem._id) {
            return {
              ...item,
              status: "progress",
              washerId: selectedWasherId,
              bayId: selectedBayId,
              washerName: washerUser ? (washerUser.name || `${washerUser.firstName || ""} ${washerUser.lastName || ""}`.trim()) : "Washer",
              bayName: bayItem?.name || "Bay",
            };
          }
          return item;
        });

        await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);

        // Optimistic local cache update for bays
        const currentBays = bays || [];
        const updatedBays = currentBays.map(b => {
          if (b._id === selectedBayId) {
            return { ...b, status: "occupied" };
          }
          return b;
        });
        await setCachedData(`cache:carwash_bays:${activeOrgId}`, updatedBays);

        showToast("Wash started locally (operating offline) ⚡", "success");
        setIsAssignModalOpen(false);
        setSelectedQueueItem(null);
        setSelectedWasherId(null);
        setSelectedBayId(null);
        return;
      }

      await assignWasherAndBay(payload);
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
      const payload = {
        organisationId: activeOrgId as any,
        queueItemId: selectedQueueItem._id as any,
        status: newStatus,
      };

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("car_wash_status", "api.carWash.updateStatus", payload);

        // Optimistic local cache update for queue items
        const currentQueue = queueItems || [];
        const updatedQueue = currentQueue.map(item => {
          if (item._id === selectedQueueItem._id) {
            return {
              ...item,
              status: newStatus,
            };
          }
          return item;
        });

        await setCachedData(`cache:carwash_queue:${activeOrgId}`, updatedQueue);

        // If transitioning away from progress, mark the associated bay as free
        if (selectedQueueItem.status === "progress" && newStatus !== "progress" && selectedQueueItem.bayId) {
          const currentBays = bays || [];
          const updatedBays = currentBays.map(b => {
            if (b._id === selectedQueueItem.bayId) {
              return { ...b, status: "free" };
            }
            return b;
          });
          await setCachedData(`cache:carwash_bays:${activeOrgId}`, updatedBays);
        }

        // If transitioning back into progress, mark the associated bay as occupied
        if (newStatus === "progress" && selectedQueueItem.bayId) {
          const currentBays = bays || [];
          const updatedBays = currentBays.map(b => {
            if (b._id === selectedQueueItem.bayId) {
              return { ...b, status: "occupied" };
            }
            return b;
          });
          await setCachedData(`cache:carwash_bays:${activeOrgId}`, updatedBays);
        }

        showToast(
          newStatus === "completed" 
            ? "Wash marked as completed locally 🏁" 
            : newStatus === "collected"
              ? "Vehicle marked as collected locally 👋"
              : newStatus === "progress"
                ? "Vehicle marked in progress locally ⚡"
                : "Vehicle reverted to queue locally ⏳", 
          "success"
        );
        setIsActionModalOpen(false);
        setSelectedQueueItem(null);
        return;
      }

      await updateStatus(payload);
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
    setBookingStep(0);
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

      const tempId = `offline_booking_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      const payload = {
        organisationId: activeOrgId as any,
        customerId: bookingCustomerId as any,
        productId: bookingProductId as any,
        stylistId: bookingStylistId as any || undefined,
        bookingTime: bookingTime.getTime(),
        durationMinutes: bookingDuration,
        notes: bookingNotes.trim() || undefined,
        tempId,
      };

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("salon_booking", "api.salon.createBooking", payload);

        // Optimistic local cache update
        const currentBookings = salonBookings || [];
        const stylistUser = members?.find(m => m.userId === bookingStylistId);
        
        const localBooking = {
          _id: tempId,
          organisationId: activeOrgId,
          customerId: bookingCustomerId,
          productId: bookingProductId,
          stylistId: bookingStylistId || undefined,
          bookingTime: bookingTime.getTime(),
          durationMinutes: bookingDuration,
          status: "pending",
          notes: bookingNotes.trim() || undefined,
          customerName: customers?.find(c => c._id === bookingCustomerId)?.name || "Customer",
          customerPhone: customers?.find(c => c._id === bookingCustomerId)?.phone || "",
          productName: productsList?.find(p => p._id === bookingProductId)?.name || "Service",
          productPrice: productsList?.find(p => p._id === bookingProductId)?.price || 0,
          stylistName: stylistUser ? (stylistUser.name || `${stylistUser.firstName || ""} ${stylistUser.lastName || ""}`.trim()) : "Unassigned",
          localCreatedAt: Date.now()
        };

        await setCachedData(`cache:salon_bookings:${activeOrgId}`, [...currentBookings, localBooking]);

        showToast("Appointment booked locally (operating offline) 🗓️", "success");
        setIsBookModalOpen(false);
        setBookingCustomerId(null);
        setBookingProductId(null);
        setBookingStylistId(null);
        setBookingNotes("");
        return;
      }

      await createSalonBooking(payload);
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
      const payload = {
        organisationId: activeOrgId as any,
        bookingId: selectedBooking._id as any,
        status: newStatus,
      };

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("salon_status", "api.salon.updateBookingStatus", payload);

        // Optimistic local cache update
        const currentBookings = salonBookings || [];
        const updatedBookings = currentBookings.map(b => {
          if (b._id === selectedBooking._id) {
            return { ...b, status: newStatus };
          }
          return b;
        });
        await setCachedData(`cache:salon_bookings:${activeOrgId}`, updatedBookings);

        showToast(
          newStatus === "completed" 
            ? "Styling appointment marked as completed locally 🏁" 
            : "Appointment cancelled locally ❌", 
          "success"
        );
        setIsBookingActionOpen(false);
        setSelectedBooking(null);
        return;
      }

      await updateSalonBookingStatus(payload);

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
      const payload = {
        organisationId: activeOrgId as any,
        bookingId: selectedBooking._id as any,
        stylistId: stylistId as any || undefined,
      };

      if (!isOnline) {
        // Enqueue offline action
        await addOfflineOpToQueue("salon_assign", "api.salon.assignStylist", payload);

        // Optimistic local cache update
        const currentBookings = salonBookings || [];
        const stylistUser = members?.find(m => m.userId === stylistId);
        const updatedBookings = currentBookings.map(b => {
          if (b._id === selectedBooking._id) {
            return {
              ...b,
              stylistId: stylistId || undefined,
              stylistName: stylistUser ? (stylistUser.name || `${stylistUser.firstName || ""} ${stylistUser.lastName || ""}`.trim()) : "Unassigned"
            };
          }
          return b;
        });
        await setCachedData(`cache:salon_bookings:${activeOrgId}`, updatedBookings);

        showToast("Stylist assigned locally (operating offline) 👥", "success");
        setIsBookingActionOpen(false);
        setSelectedBooking(null);
        return;
      }

      await assignSalonStylist(payload);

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
    let badgeBg: string = "#000000";
    let badgeText: string = "white";
    let columnBg: string;
    let headerTextColor: string = theme.text;
    let emptyTextColor: string = theme.textMuted;
    
    if (status === "queue") {
      statusLabel = "QUEUE";
      columnBg = isDark ? "#334155" : "#E5E7EB";
      headerTextColor = theme.text;
      emptyTextColor = theme.textMuted;
    } else if (status === "progress") {
      statusLabel = "WASHING";
      columnBg = isDark ? "#7C2D12" : "#EA580C";
      headerTextColor = "white";
      emptyTextColor = "white";
    } else if (status === "completed") {
      statusLabel = "DONE";
      columnBg = isDark ? "#14532D" : "#16A34A";
      headerTextColor = "white";
      emptyTextColor = "white";
    } else if (status === "collected") {
      statusLabel = "COLLECTED";
      columnBg = isDark ? "#3B0764" : "#9333EA";
      headerTextColor = "white";
      emptyTextColor = "white";
    }

    return (
      <View 
        bg="panel" 
        rounded="2xl" 
        padding="md" 
        style={[
          styles.kanbanColumn,
          { backgroundColor: columnBg }
        ]}
      >
        {/* Column Header */}
        <View row align="center" justify="space-between" style={{ marginBottom: Spacing.md }}>
          <Text variant="bodySm" weight="bold" style={{ color: headerTextColor, paddingLeft: Spacing.xs }}>{title} ({items.length})</Text>
          <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: badgeBg }}>
            <Text variant="caption" weight="bold" style={{ fontSize: 9, color: badgeText, textTransform: "uppercase" }}>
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
              <Text variant="caption" style={{ color: emptyTextColor }}>No vehicles in this lane</Text>
            </View>
          ) : (
            items.map((item) => {
              const isActive = status === "progress";
              return (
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
                        borderColor: theme.border,
                        backgroundColor: theme.surface,
                        gap: Spacing.xs,
                      }}
                    >
                    <View row justify="space-between" align="center">
                      <Text variant="body" weight="bold">{item.vehiclePlate}</Text>
                      {isActive && (
                        <View rounded="full" style={{ width: 8, height: 8, backgroundColor: theme.primary }} />
                      )}
                    </View>
                    
                    <Text variant="bodySm" color="textSecondary">{item.vehicleModel}</Text>
                    
                    {item.customerName ? (
                      <Text variant="caption" color="primaryText" weight="semibold" style={{ marginTop: 2 }}>
                        👤 {item.customerName}
                      </Text>
                    ) : null}
                    
                    <Text variant="caption" weight="bold" color="primaryText" style={{ marginTop: 4 }}>
                      {item.productName} • {formatCurrency(item.productPrice)}
                    </Text>

                    {(item.washerName !== "Unassigned" || item.bayName !== "Unassigned") && (
                      <View row gap="sm" style={{ marginTop: Spacing.sm, flexWrap: "wrap" }}>
                        {item.washerName !== "Unassigned" && (
                          <View row align="center" gap="xs" bg="panel" rounded="full" paddingX="sm" paddingY="xs">
                            <Users size={10} color={theme.textSecondary} />
                            <Text variant="caption" color="textSecondary" style={{ fontSize: 9, fontWeight: "600" }}>
                              {item.washerName}
                            </Text>
                          </View>
                        )}
                        {item.bayName !== "Unassigned" && (
                          <View row align="center" gap="xs" bg="panel" rounded="full" paddingX="sm" paddingY="xs">
                            <Layers size={10} color={theme.textSecondary} />
                            <Text variant="caption" color="textSecondary" style={{ fontSize: 9, fontWeight: "600" }}>
                              {item.bayName}
                            </Text>
                          </View>
                        )}
                      </View>
                    )}
                  </Card>
                </TouchableOpacity>
              );
            })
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
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingVertical: 4 }}>
            {dateChips.map((chip, index) => {
              const isSelected = chip.date.toDateString() === selectedDate.toDateString();
              return (
                <TouchableOpacity
                  key={index}
                  activeOpacity={0.8}
                  onPress={() => setSelectedDate(chip.date)}
                  style={{
                    paddingHorizontal: Spacing.lg,
                    paddingVertical: Spacing.sm,
                    borderRadius: Radius.full,
                    borderWidth: isSelected ? 1.5 : 0,
                    borderColor: theme.primary,
                    backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                    alignItems: "center",
                    justifyContent: "center",
                    minWidth: 60,
                  }}
                >
                  <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textMuted"} style={{ fontSize: 9, textTransform: "uppercase" }}>
                    {chip.dayLabel}
                  </Text>
                  <Text variant="body" weight="bold" color={isSelected ? "primaryText" : "text"} style={{ marginTop: 2 }}>
                    {chip.dateLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Stylist horizontal chip filter */}
        <View paddingX="md" paddingY="sm" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, paddingVertical: 2 }}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setStylistFilter("all")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: Spacing.lg,
                paddingVertical: Spacing.sm,
                borderRadius: Radius.full,
                borderWidth: stylistFilter === "all" ? 1.5 : 0,
                borderColor: theme.primary,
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
                    paddingHorizontal: Spacing.lg,
                    paddingVertical: Spacing.sm,
                    borderRadius: Radius.full,
                    borderWidth: isSelected ? 1.5 : 0,
                    borderColor: theme.primary,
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
                            border
                            style={{ 
                              padding: Spacing.md, 
                              borderRadius: Radius.xl,
                              backgroundColor: theme.surface,
                              borderColor: theme.border,
                              gap: 2,
                            }}
                          >
                            <View row justify="space-between" align="center">
                              <Text variant="bodySm" weight="bold">{b.productName}</Text>
                              <View 
                                rounded="full" 
                                paddingX="sm" 
                                paddingY="xs" 
                                style={{ backgroundColor: "#000000" }}
                              >
                                <Text 
                                  variant="caption" 
                                  weight="bold" 
                                  style={{ fontSize: 8, color: "white" }}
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
                                <Text variant="caption" color="textSecondary" style={{ fontSize: 9, fontWeight: "600" }}>
                                  Stylist: {b.stylistName}
                                </Text>
                              </View>
                              <Text variant="caption" weight="bold" color="primaryText">
                                {formatCurrency(b.productPrice)} ({b.durationMinutes} mins)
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
  const renderRestaurantTables = () => {
    if (restaurantTables === undefined) {
      return (
        <View centered flex style={{ padding: Spacing.xl }}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>
            Loading dining floor plan...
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
        {/* Tables layout grid */}
        <View row gap="md" style={{ flexWrap: "wrap", justifyContent: "space-between", paddingBottom: Spacing.xl }}>
          {restaurantTables.map((table: any) => {
            const isFree = table.status === "free";
            const isOccupied = table.status === "occupied";
            const isBilling = table.status === "billing";
            const isDirty = table.status === "dirty";

            let borderColor: string = theme.border;
            let bgColor: string = theme.surface;
            let statusLabel: string = "FREE";
            let statusColor: string = "white";
            let statusBg: string = "#22C55E";
            let borderEnabled = true;

            if (isOccupied) {
              statusLabel = "DINING";
              statusBg = "#F97316";
            } else if (isBilling) {
              statusLabel = "BILLING";
              statusBg = "#000000";
            } else if (isDirty) {
              statusLabel = "DIRTY";
              statusBg = "#6B7280";
            }

            const itemsCount = table.activeOrder?.items?.reduce((sum: number, item: any) => sum + item.qty, 0) || 0;
            const totalAmount = table.activeOrder?.total || 0;

            return (
              <TouchableOpacity
                key={table._id}
                activeOpacity={0.8}
                onPress={() => {
                  setSelectedTable(table);
                  setIsTableDrawerOpen(true);
                }}
                style={{ width: "47%", marginBottom: Spacing.md }}
              >
                <Card 
                  shadow="sm" 
                  border={borderEnabled}
                  style={{ 
                    height: 124, 
                    padding: Spacing.md, 
                    borderRadius: Radius.xl,
                    justifyContent: "space-between",
                    borderColor: borderColor,
                    borderWidth: borderEnabled ? 1 : 0,
                    backgroundColor: bgColor,
                  }}
                >
                  <View row justify="space-between" align="center">
                    <Text variant="bodySm" weight="bold">{table.name}</Text>
                    <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: statusBg }}>
                      <Text variant="caption" weight="bold" style={{ fontSize: 8, color: statusColor, textTransform: "uppercase" }}>
                        {statusLabel}
                      </Text>
                    </View>
                  </View>
                  
                  <View style={{ gap: 2 }}>
                    {isFree && (
                      <>
                        <Text variant="bodySm" weight="bold" color="text">🍽️ Available</Text>
                        <Text variant="caption" color="textMuted" style={{ fontSize: 10 }}>Tap to seat guest</Text>
                      </>
                    )}
                    {isOccupied && (
                      <>
                        <Text variant="body" weight="bold" color="primaryText">{formatCurrency(totalAmount)}</Text>
                        <Text variant="caption" color="textSecondary" style={{ fontSize: 10 }}>{itemsCount} items ordered</Text>
                      </>
                    )}
                    {isBilling && (
                      <>
                        <Text variant="body" weight="bold" color="warningText">{formatCurrency(totalAmount)}</Text>
                        <Text variant="caption" color="warningText" weight="bold" style={{ fontSize: 10 }}>Pending cashout</Text>
                      </>
                    )}
                    {isDirty && (
                      <>
                        <Text variant="bodySm" weight="bold" color="textMuted">Needs cleaning</Text>
                        <Text variant="caption" color="textMuted" style={{ fontSize: 10 }}>Tap to make free</Text>
                      </>
                    )}
                  </View>
                </Card>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    );
  };

  // 4. RETAIL ORDER MANAGER RENDERER
  const renderRetailInfo = () => {
    if (ordersList === undefined || productsList === undefined) {
      return (
        <View centered flex style={{ padding: Spacing.xl }}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text variant="bodySm" color="textSecondary" style={{ marginTop: Spacing.sm }}>
            Loading online orders...
          </Text>
        </View>
      );
    }

    // Counts for stats
    const pCount = resolvedOrders.filter(o => o.orderSource && o.orderSource !== "pos" && o.fulfillmentStatus === "pending").length;
    const prCount = resolvedOrders.filter(o => o.orderSource && o.orderSource !== "pos" && o.fulfillmentStatus === "preparing").length;
    const rCount = resolvedOrders.filter(o => o.orderSource && o.orderSource !== "pos" && (o.fulfillmentStatus === "ready" || o.fulfillmentStatus === "shipped")).length;
    const cCount = resolvedOrders.filter(o => o.orderSource && o.orderSource !== "pos" && o.fulfillmentStatus === "completed" && isSameDay(o._creationTime, new Date())).length;

    // Filters lists for Kanban lanes
    const pendingOrders = onlineOrders.filter(o => o.fulfillmentStatus === "pending");
    const preparingOrders = onlineOrders.filter(o => o.fulfillmentStatus === "preparing");
    const readyOrders = onlineOrders.filter(o => o.fulfillmentStatus === "ready" || o.fulfillmentStatus === "shipped");
    const completedOrders = resolvedOrders.filter(o => {
      const isOnline = o.orderSource && o.orderSource !== "pos" && o.fulfillmentStatus === "completed";
      const sourceMatch = retailFilter === "all" || o.orderSource === retailFilter;
      return isOnline && sourceMatch;
    });

    const renderOrderCard = (order: any) => {
      const channel = getChannelConfig(order.orderSource);
      const isPaid = order.status === "paid";
      return (
        <TouchableOpacity
          key={order._id}
          activeOpacity={0.85}
          onPress={() => {
            setSelectedOrder(order);
            setIsOrderDetailModalOpen(true);
          }}
          style={{ marginBottom: Spacing.sm }}
        >
          <Card
            border
            shadow="sm"
            style={{
              padding: Spacing.md,
              borderRadius: Radius.xl,
              borderColor: theme.border,
              backgroundColor: theme.surface,
              gap: Spacing.xs,
            }}
          >
            {/* Card Header */}
            <View row align="center" justify="space-between">
              <View row align="center" gap="xs" rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: channel.bgColor }}>
                {channel.icon}
                <Text variant="caption" weight="bold" style={{ fontSize: 9, color: channel.textColor }}>
                  {channel.label}
                </Text>
              </View>
              <View row align="center" gap="xs">
                <Clock size={10} color={theme.textMuted} />
                <Text variant="caption" color="textMuted" style={{ fontSize: 9 }}>
                  {getOrderAge(order.localCreatedAt)}
                </Text>
              </View>
            </View>

            {/* Card Body */}
            <View style={{ marginVertical: 2 }}>
              <View row align="center" gap="xs" style={{ marginBottom: 4 }}>
                <User size={12} color={theme.textSecondary} />
                <Text variant="bodySm" weight="bold">
                  {order.customerName || "Anonymous Customer"}
                </Text>
              </View>
              <View style={{ marginTop: 2, gap: 1 }}>
                {order.items.map((item: any, idx: number) => (
                  <Text key={idx} variant="caption" color="textSecondary" numberOfLines={1}>
                    {item.qty}x {item.name}
                  </Text>
                ))}
              </View>
            </View>

            {/* Divider */}
            <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 2 }} />

            {/* Card Footer */}
            <View row align="center" justify="space-between">
              <Text variant="bodySm" weight="bold" color="primaryText">
                {formatCurrency(order.total)}
              </Text>
              <View 
                rounded="full" 
                paddingX="sm" 
                paddingY="xs" 
                style={{ backgroundColor: isPaid ? theme.successLight : theme.warningLight }}
              >
                <Text variant="caption" weight="bold" style={{ fontSize: 8, color: isPaid ? theme.successText : theme.warningText }}>
                  {isPaid ? "PAID" : "UNPAID"}
                </Text>
              </View>
            </View>
          </Card>
        </TouchableOpacity>
      );
    };

    const renderRetailKanbanColumn = (title: string, list: any[], icon: React.ReactNode, borderThemeColor: string) => {
      let columnBg: string;
      if (borderThemeColor === theme.border) {
        columnBg = isDark ? "#1E293B" : "#64748B";
      } else if (borderThemeColor === "#6366F1") {
        columnBg = isDark ? "#1E1B4B" : "#6366F1";
      } else if (borderThemeColor === "#F59E0B") {
        columnBg = isDark ? "#451A03" : "#D97706";
      } else {
        columnBg = isDark ? "#064E3B" : "#059669";
      }
      return (
      <View style={[styles.kanbanColumn, { marginRight: Spacing.xs }]}>
        <Card
          border
          style={{
            flex: 1,
            backgroundColor: columnBg,
            borderColor: theme.border,
            borderRadius: Radius.xl,
            padding: Spacing.sm,
          }}
        >
          {/* Column Header */}
          <View row align="center" justify="space-between" style={{ paddingHorizontal: Spacing.xs, paddingBottom: Spacing.sm, borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: Spacing.md }}>
            <View row align="center" gap="xs">
              {React.cloneElement(icon, { color: "white" })}
              <Text variant="bodySm" weight="bold" style={{ color: "white" }}>{title}</Text>
            </View>
            <View rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: "#000000" }}>
              <Text variant="caption" weight="bold" style={{ fontSize: 9, color: "white" }}>{list.length}</Text>
            </View>
          </View>

          {/* Cards List */}
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Spacing.md }}>
            {list.length > 0 ? (
              list.map(order => renderOrderCard(order))
            ) : (
              <View centered style={{ paddingVertical: Spacing.xl, opacity: 0.5 }}>
                <Text variant="caption" style={{ color: "white" }}>No orders in this stage</Text>
              </View>
            )}
          </ScrollView>
        </Card>
      </View>
    );
    };

    return (
      <View flex style={{ height: "100%" }}>
        {/* Statistics Metric Bar */}
        <View paddingX="md" paddingY="sm" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.sm, paddingVertical: 2 }}>
            {/* Stat Card: Pending */}
            <Card border={false} style={{ width: 135, padding: Spacing.sm, borderRadius: Radius.lg, backgroundColor: isDark ? "#1E293B" : "#F1F5F9", flexDirection: "row", alignItems: "center", gap: Spacing.xs }}>
              <View centered rounded="full" style={{ width: 24, height: 24, backgroundColor: isDark ? "#384252" : "#E2E8F0" }}>
                <Clock size={12} color={theme.textSecondary} />
              </View>
              <View>
                <Text variant="caption" style={{ fontSize: 8 }} color="textSecondary" weight="medium">PENDING</Text>
                <Text variant="bodySm" weight="bold">{pCount}</Text>
              </View>
            </Card>

            {/* Stat Card: Preparing */}
            <Card border={false} style={{ width: 135, padding: Spacing.sm, borderRadius: Radius.lg, backgroundColor: isDark ? "#312E81" : "#EEF2FF", flexDirection: "row", alignItems: "center", gap: Spacing.xs }}>
              <View centered rounded="full" style={{ width: 24, height: 24, backgroundColor: isDark ? "#3730A3" : "#E0E7FF" }}>
                <Layers size={12} color="#6366F1" />
              </View>
              <View>
                <Text variant="caption" style={{ fontSize: 8 }} color="textSecondary" weight="medium">PACKING</Text>
                <Text variant="bodySm" weight="bold">{prCount}</Text>
              </View>
            </Card>

            {/* Stat Card: Ready */}
            <Card border={false} style={{ width: 135, padding: Spacing.sm, borderRadius: Radius.lg, backgroundColor: isDark ? "#78350F" : "#FEF3C7", flexDirection: "row", alignItems: "center", gap: Spacing.xs }}>
              <View centered rounded="full" style={{ width: 24, height: 24, backgroundColor: isDark ? "#92400E" : "#FDE68A" }}>
                <Truck size={12} color="#F59E0B" />
              </View>
              <View>
                <Text variant="caption" style={{ fontSize: 8 }} color="textSecondary" weight="medium">READY/SHIPPED</Text>
                <Text variant="bodySm" weight="bold">{rCount}</Text>
              </View>
            </Card>

            {/* Stat Card: Completed Today */}
            <Card border={false} style={{ width: 135, padding: Spacing.sm, borderRadius: Radius.lg, backgroundColor: isDark ? "#064E3B" : "#ECFDF5", flexDirection: "row", alignItems: "center", gap: Spacing.xs }}>
              <View centered rounded="full" style={{ width: 24, height: 24, backgroundColor: isDark ? "#065F46" : "#D1FAE5" }}>
                <CheckCircle2 size={12} color="#10B981" />
              </View>
              <View>
                <Text variant="caption" style={{ fontSize: 8 }} color="textSecondary" weight="medium">DELIVERED TODAY</Text>
                <Text variant="bodySm" weight="bold">{cCount}</Text>
              </View>
            </Card>
          </ScrollView>
        </View>

        {/* Channels filter pills */}
        <View paddingX="md" paddingY="sm" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, backgroundColor: theme.surface }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingVertical: 2 }}>
            {/* Filter: All */}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setRetailFilter("all")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: Spacing.lg,
                paddingVertical: Spacing.sm,
                borderRadius: Radius.full,
                borderWidth: retailFilter === "all" ? 1.5 : 0,
                borderColor: theme.primary,
                backgroundColor: retailFilter === "all" ? theme.primaryLight : theme.panel,
                gap: Spacing.xs,
              }}
            >
              <ShoppingBag size={14} color={retailFilter === "all" ? theme.primary : theme.textSecondary} />
              <Text variant="caption" weight="bold" color={retailFilter === "all" ? "primaryText" : "textSecondary"}>
                All Channels
              </Text>
            </TouchableOpacity>

            {/* Filter: WhatsApp */}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setRetailFilter("whatsapp")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: Spacing.lg,
                paddingVertical: Spacing.sm,
                borderRadius: Radius.full,
                borderWidth: retailFilter === "whatsapp" ? 1.5 : 0,
                borderColor: "#10B981",
                backgroundColor: retailFilter === "whatsapp" ? (isDark ? "#064E3B" : "#D1FAE5") : theme.panel,
                gap: Spacing.xs,
              }}
            >
              <MessageSquare size={14} color={retailFilter === "whatsapp" ? (isDark ? "#A7F3D0" : "#065F46") : theme.textSecondary} />
              <Text variant="caption" weight="bold" style={{ color: retailFilter === "whatsapp" ? (isDark ? "#A7F3D0" : "#065F46") : theme.textSecondary }}>
                WhatsApp
              </Text>
            </TouchableOpacity>

            {/* Filter: eCommerce */}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setRetailFilter("ecommerce")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: Spacing.lg,
                paddingVertical: Spacing.sm,
                borderRadius: Radius.full,
                borderWidth: retailFilter === "ecommerce" ? 1.5 : 0,
                borderColor: "#6366F1",
                backgroundColor: retailFilter === "ecommerce" ? (isDark ? "#312E81" : "#E0E7FF") : theme.panel,
                gap: Spacing.xs,
              }}
            >
              <ShoppingCart size={14} color={retailFilter === "ecommerce" ? (isDark ? "#C7D2FE" : "#3730A3") : theme.textSecondary} />
              <Text variant="caption" weight="bold" style={{ color: retailFilter === "ecommerce" ? (isDark ? "#C7D2FE" : "#3730A3") : theme.textSecondary }}>
                Online
              </Text>
            </TouchableOpacity>

            {/* Filter: Marketplace */}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setRetailFilter("marketplace")}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: Spacing.lg,
                paddingVertical: Spacing.sm,
                borderRadius: Radius.full,
                borderWidth: retailFilter === "marketplace" ? 1.5 : 0,
                borderColor: "#F59E0B",
                backgroundColor: retailFilter === "marketplace" ? (isDark ? "#78350F" : "#FEF3C7") : theme.panel,
                gap: Spacing.xs,
              }}
            >
              <Package size={14} color={retailFilter === "marketplace" ? (isDark ? "#FDE68A" : "#92400E") : theme.textSecondary} />
              <Text variant="caption" weight="bold" style={{ color: retailFilter === "marketplace" ? (isDark ? "#FDE68A" : "#92400E") : theme.textSecondary }}>
                Market
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {/* Horizontal Kanban Columns */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ padding: Spacing.md, gap: Spacing.md }}
          style={{ flex: 1 }}
        >
          {renderRetailKanbanColumn("New / Pending", pendingOrders, <Clock size={14} color={theme.textSecondary} />, theme.border)}
          {renderRetailKanbanColumn("Preparing", preparingOrders, <Layers size={14} color="#6366F1" />, "#6366F1")}
          {renderRetailKanbanColumn("Ready / Dispatched", readyOrders, <Truck size={14} color="#F59E0B" />, "#F59E0B")}
          {renderRetailKanbanColumn("Completed", completedOrders, <CheckCircle2 size={14} color="#10B981" />, "#10B981")}
        </ScrollView>
      </View>
    );
  };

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
        <View row align="center" gap="sm">
          <Text variant="body" weight="bold">
            {businessType === "car wash" ? "Car Wash Board" : businessType === "salon" ? "Salon Scheduler" : businessType === "restaurant" ? "Dining Floor" : "Online Orders"}
          </Text>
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
        <View row align="center" gap="sm">
          {businessType === "car wash" && (
            <Button 
              variant="solid" 
              size="sm" 
              iconLeft={<Plus size={14} color="white" />}
              label="Add Vehicle" 
              onPress={handleOpenAddVehicle}
              style={{ borderRadius: Radius.xl }}
            />
          )}
          {businessType === "retail" && (
            <Button 
              variant="solid" 
              size="sm" 
              iconLeft={<Plus size={14} color="white" />}
              label="New Order" 
              onPress={() => setIsExternalOrderModalOpen(true)}
              style={{ borderRadius: Radius.xl }}
            />
          )}
          <TouchableOpacity onPress={handleRefresh}
            style={{
              backgroundColor: theme.primaryLight,
              width: 34,
              height: 34,
              borderRadius: Radius.full,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: theme.primary
            }}
          >
            <RefreshCw size={16} color={theme.primary} />
          </TouchableOpacity>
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

      {renderContent()}

      {/* =======================================================
          A. BottomSheet Overlay: Add Vehicle to Queue (Car Wash)
          ======================================================= */}
      <BottomSheet
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        snapPoints={["75%", "90%"]}
      >
        <View flex style={{ minHeight: 400, justifyContent: "space-between", paddingBottom: Spacing.xl }}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md }}>
            {/* Header */}
            <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
              <View>
                <Text variant="body" weight="bold">Add Vehicle - Step {addStep} of 3</Text>
                <Text variant="caption" color="textSecondary">
                  {addStep === 1 && "Identify or register the customer"}
                  {addStep === 2 && "Select or register the vehicle"}
                  {addStep === 3 && "Select wash service from catalog"}
                </Text>
              </View>
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => setIsAddModalOpen(false)}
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

            {/* STEP 1: CUSTOMER SELECTION */}
            {addStep === 1 && (
              <View gap="md">
                {/* Customer Search & Create */}
                <View row align="center" gap="sm">
                  <View 
                    row 
                    align="center" 
                    bg="panel" 
                    rounded="2xl" 
                    paddingX="md" 
                    style={{ flex: 1, height: 48, borderWidth: 1, borderColor: theme.border }}
                  >
                    <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
                    <TextInput
                      placeholder="Search customer by name/phone..."
                      placeholderTextColor={theme.textMuted}
                      value={customerSearchQuery}
                      onChangeText={setCustomerSearchQuery}
                      style={{ flex: 1, color: theme.text, fontSize: 14 }}
                    />
                    {customerSearchQuery ? (
                      <TouchableOpacity onPress={() => setCustomerSearchQuery("")}>
                        <X size={16} color={theme.textMuted} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => setIsRegisteringCustomer(true)}
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: Radius.xl,
                      backgroundColor: theme.primary,
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    <Plus size={20} color="white" />
                  </TouchableOpacity>
                </View>

                {/* Anonymous Cash Option */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    setSelectedCustomerId("anonymous");
                    showToast("Anonymous Cash Customer selected", "info");
                  }}
                  style={{
                    padding: Spacing.md,
                    borderRadius: Radius.xl,
                    borderWidth: 1.5,
                    borderColor: selectedCustomerId === "anonymous" ? theme.primary : theme.border,
                    backgroundColor: selectedCustomerId === "anonymous" ? theme.primaryLight : theme.panel,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: Spacing.sm
                  }}
                >
                  <Users size={16} color={selectedCustomerId === "anonymous" ? theme.primary : theme.textSecondary} />
                  <Text variant="bodySm" weight="bold" color={selectedCustomerId === "anonymous" ? "primaryText" : "textSecondary"}>
                    Anonymous Cash Customer
                  </Text>
                </TouchableOpacity>

                {/* Filter and render customers */}
                <View gap="xs">
                  <Text variant="caption" weight="bold" color="textSecondary">Registered Customers:</Text>
                  {customers === undefined ? (
                    <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: Spacing.lg }} />
                  ) : (
                    (() => {
                      const filtered = customers?.filter(c =>
                        c.name.toLowerCase().includes(customerSearchQuery.toLowerCase()) ||
                        (c.phone && c.phone.includes(customerSearchQuery))
                      ) || [];
                      
                      if (filtered.length === 0) {
                        return (
                          <View padding="md" bg="panel" rounded="xl" style={{ alignItems: "center" }}>
                            <Text variant="caption" color="textMuted">No customers registered yet</Text>
                          </View>
                        );
                      }

                      return (
                        <View gap="xs">
                          {filtered.slice(0, 5).map((cust: any) => {
                            const isSelected = selectedCustomerId === cust._id;
                            return (
                              <TouchableOpacity
                                key={cust._id}
                                activeOpacity={0.8}
                                onPress={() => {
                                  setSelectedCustomerId(cust._id);
                                  // Prefill vehicle search if they have vehicles
                                  const currentVehicles = cust.vehicles || [];
                                  if (currentVehicles.length > 0) {
                                    setVehiclePlate(currentVehicles[0].plate);
                                    setVehicleModel(currentVehicles[0].model);
                                  } else {
                                    setVehiclePlate("");
                                    setVehicleModel("");
                                  }
                                }}
                                style={{
                                  padding: Spacing.md,
                                  borderRadius: Radius.xl,
                                  borderWidth: 1.5,
                                  borderColor: isSelected ? theme.primary : theme.border,
                                  backgroundColor: isSelected ? theme.primaryLight : theme.surface,
                                  flexDirection: "row",
                                  alignItems: "center",
                                  justifyContent: "space-between"
                                }}
                              >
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
                    })()
                  )}
                </View>

                <Button
                  variant="solid"
                  color="primary"
                  size="lg"
                  label="Next: Select Vehicle"
                  disabled={!selectedCustomerId}
                  onPress={() => setAddStep(2)}
                  style={{ borderRadius: Radius.xl, marginTop: Spacing.md }}
                />
              </View>
            )}

            {/* STEP 2: VEHICLE SELECTION */}
            {addStep === 2 && (
              <View gap="md">
                {/* Vehicle Search & Create */}
                <View row align="center" gap="sm">
                  <View 
                    row 
                    align="center" 
                    bg="panel" 
                    rounded="2xl" 
                    paddingX="md" 
                    style={{ flex: 1, height: 48, borderWidth: 1, borderColor: theme.border }}
                  >
                    <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
                    <TextInput
                      placeholder="Search vehicle plate or model..."
                      placeholderTextColor={theme.textMuted}
                      value={vehicleSearchQuery}
                      onChangeText={setVehicleSearchQuery}
                      style={{ flex: 1, color: theme.text, fontSize: 14 }}
                    />
                    {vehicleSearchQuery ? (
                      <TouchableOpacity onPress={() => setVehicleSearchQuery("")}>
                        <X size={16} color={theme.textMuted} />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => {
                      setVehiclePlateInput("");
                      setVehicleModelInput("");
                      setIsRegisteringVehicle(true);
                    }}
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: Radius.xl,
                      backgroundColor: theme.primary,
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    <Plus size={20} color="white" />
                  </TouchableOpacity>
                </View>

                {/* Display selected vehicle */}
                {vehiclePlate ? (
                  <Card border bg="successLight" style={{ padding: Spacing.md, borderColor: theme.success, gap: 2 }}>
                    <Text variant="caption" weight="bold" color="successText">Selected Vehicle:</Text>
                    <Text variant="bodySm" weight="bold">{vehiclePlate}</Text>
                    <Text variant="caption" color="textSecondary">{vehicleModel}</Text>
                  </Card>
                ) : null}

                {/* Linked Vehicles Scroll List */}
                <View gap="xs">
                  <Text variant="caption" weight="bold" color="textSecondary">Available Vehicles:</Text>
                  {(() => {
                    const selectedCustObj = selectedCustomerId && selectedCustomerId !== "anonymous"
                      ? customers?.find(c => c._id === selectedCustomerId)
                      : null;
                    const linkedVehicles = selectedCustObj?.vehicles || [];
                    const filtered = linkedVehicles.filter((v: any) =>
                      v.plate.toLowerCase().includes(vehicleSearchQuery.toLowerCase()) ||
                      v.model.toLowerCase().includes(vehicleSearchQuery.toLowerCase())
                    );

                    if (filtered.length === 0) {
                      return (
                        <View padding="md" bg="panel" rounded="xl" style={{ alignItems: "center", gap: 4 }}>
                          <Car size={24} color={theme.textMuted} />
                          <Text variant="caption" color="textMuted">No linked vehicles found</Text>
                          <Text variant="caption" color="textMuted" style={{ fontSize: 9, textAlign: "center" }}>
                            Click the &apos;+&apos; button next to search to add a vehicle to this customer profile.
                          </Text>
                        </View>
                      );
                    }

                    return (
                      <View gap="xs">
                        {filtered.map((v: any, index: number) => {
                          const isSelected = vehiclePlate.toUpperCase() === v.plate.toUpperCase();
                          return (
                            <TouchableOpacity
                              key={index}
                              activeOpacity={0.8}
                              onPress={() => {
                                setVehiclePlate(v.plate);
                                setVehicleModel(v.model);
                                showToast(`Vehicle ${v.plate} selected`, "info");
                              }}
                              style={{
                                padding: Spacing.md,
                                borderRadius: Radius.xl,
                                borderWidth: 1.5,
                                borderColor: isSelected ? theme.primary : theme.border,
                                backgroundColor: isSelected ? theme.primaryLight : theme.surface,
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "space-between"
                              }}
                            >
                              <View>
                                <Text variant="bodySm" weight="bold">🚗 {v.plate}</Text>
                                <Text variant="caption" color="textSecondary">{v.model}</Text>
                              </View>
                              {isSelected && <Check size={16} color={theme.primary} />}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    );
                  })()}
                </View>

                {/* Back / Next buttons */}
                <View row gap="sm" style={{ marginTop: Spacing.md }}>
                  <Button
                    variant="soft"
                    color="neutral"
                    size="lg"
                    label="Back"
                    onPress={() => setAddStep(1)}
                    style={{ flex: 1, borderRadius: Radius.xl }}
                  />
                  <Button
                    variant="solid"
                    color="primary"
                    size="lg"
                    label="Next: Select Service"
                    disabled={!vehiclePlate || !vehicleModel}
                    onPress={() => setAddStep(3)}
                    style={{ flex: 2, borderRadius: Radius.xl }}
                  />
                </View>
              </View>
            )}

            {/* STEP 3: SERVICE SELECTION */}
            {addStep === 3 && (
              <View gap="md">
                {/* Search Service input */}
                <View 
                  row 
                  align="center" 
                  bg="panel" 
                  rounded="2xl" 
                  paddingX="md" 
                  style={{ height: 48, borderWidth: 1, borderColor: theme.border }}
                >
                  <Search size={18} color={theme.textMuted} style={{ marginRight: Spacing.sm }} />
                  <TextInput
                    placeholder="Search wash service..."
                    placeholderTextColor={theme.textMuted}
                    value={serviceSearchQuery}
                    onChangeText={setServiceSearchQuery}
                    style={{ flex: 1, color: theme.text, fontSize: 14 }}
                  />
                  {serviceSearchQuery ? (
                    <TouchableOpacity onPress={() => setServiceSearchQuery("")}>
                      <X size={16} color={theme.textMuted} />
                    </TouchableOpacity>
                  ) : null}
                </View>

                {/* Selected service summary */}
                {selectedProductId ? (
                  (() => {
                    const svcObj = services.find((s: any) => s._id === selectedProductId);
                    if (!svcObj) return null;
                    return (
                      <Card border bg="successLight" style={{ padding: Spacing.md, borderColor: theme.success }}>
                        <Text variant="caption" weight="bold" color="successText">Selected Service:</Text>
                        <Text variant="bodySm" weight="bold" style={{ marginTop: 2 }}>{svcObj.name} ({formatCurrency(svcObj.price)})</Text>
                      </Card>
                    );
                  })()
                ) : null}

                {/* Services list */}
                <View gap="xs">
                  <Text variant="caption" weight="bold" color="textSecondary">Services Catalog:</Text>
                  {services.length === 0 ? (
                    <View padding="md" bg="panel" rounded="xl" style={{ alignItems: "center" }}>
                      <Text variant="caption" color="warningText" weight="medium">
                        ⚠️ No services configured. Please seed products catalog.
                      </Text>
                    </View>
                  ) : (
                    (() => {
                      const filtered = services.filter(s =>
                        s.name.toLowerCase().includes(serviceSearchQuery.toLowerCase())
                      );

                      if (filtered.length === 0) {
                        return (
                          <View padding="md" bg="panel" rounded="xl" style={{ alignItems: "center" }}>
                            <Text variant="caption" color="textMuted">No matching services found</Text>
                          </View>
                        );
                      }

                      return (
                        <View gap="xs">
                          {filtered.map((svc: any) => {
                            const isSelected = selectedProductId === svc._id;
                            return (
                              <TouchableOpacity
                                key={svc._id}
                                activeOpacity={0.8}
                                onPress={() => setSelectedProductId(svc._id)}
                                style={{
                                  padding: Spacing.md,
                                  borderRadius: Radius.xl,
                                  borderWidth: 1.5,
                                  borderColor: isSelected ? theme.primary : theme.border,
                                  backgroundColor: isSelected ? theme.primaryLight : theme.surface,
                                  flexDirection: "row",
                                  alignItems: "center",
                                  justifyContent: "space-between"
                                }}
                              >
                                <View>
                                  <Text variant="bodySm" weight="bold">{svc.name}</Text>
                                  <Text variant="caption" color="textSecondary">{formatCurrency(svc.price)}</Text>
                                </View>
                                {isSelected && <Check size={16} color={theme.primary} />}
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      );
                    })()
                  )}
                </View>

                {/* Back / Submit buttons */}
                <View row gap="sm" style={{ marginTop: Spacing.md }}>
                  <Button
                    variant="soft"
                    color="neutral"
                    size="lg"
                    label="Back"
                    onPress={() => setAddStep(2)}
                    style={{ flex: 1, borderRadius: Radius.xl }}
                  />
                  <Button
                    variant="solid"
                    color="success"
                    size="lg"
                    label="Add Vehicle to Queue"
                    loading={isSubmitting}
                    disabled={!selectedProductId}
                    onPress={handleAddVehicle}
                    style={{ flex: 2, borderRadius: Radius.xl }}
                  />
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </BottomSheet>

      {/* Reusable Customer Registration Popup Modal */}
      <RegisterCustomerModal
        isOpen={isRegisteringCustomer}
        onClose={() => setIsRegisteringCustomer(false)}
        onSubmit={async (name, phone) => {
          setIsSavingCustomer(true);
          try {
            const tempCustomerId = `offline_cust_${Date.now()}`;
            const payload = {
              organisationId: activeOrgId as any,
              name,
              phone,
              tempCustomerId,
            };
            if (!isOnline) {
              await addOfflineOpToQueue("customer_create", "api.customers.create", payload);
              const localCustomer = {
                _id: tempCustomerId,
                name,
                phone,
                loyaltyPoints: 0,
                loyaltyStamps: 0,
              };
              const currentCustomers = customers || [];
              await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);
              setSelectedCustomerId(tempCustomerId);
              setIsRegisteringCustomer(false);
              showToast(`Customer ${name} registered locally 👥`, "success");
            } else {
              const res = await createCustomer(payload);
              if (res) {
                setSelectedCustomerId(res);
                setIsRegisteringCustomer(false);
                showToast(`Customer ${name} registered successfully`, "success");
              }
            }
          } catch (err: any) {
            showToast(err.message || "Failed to register customer", "error");
          } finally {
            setIsSavingCustomer(false);
          }
        }}
        isSubmitting={isSavingCustomer}
      />

      {/* Nested Register Vehicle Popup Modal */}
      <Modal
        visible={isRegisteringVehicle}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setIsRegisteringVehicle(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
        >
          <View 
            flex 
            centered 
            style={{ 
              backgroundColor: "rgba(0,0,0,0.5)", 
              padding: Spacing.lg,
              paddingBottom: 120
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
                <TouchableOpacity 
                  activeOpacity={0.7}
                  onPress={() => setIsRegisteringVehicle(false)}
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

              {/* Input Fields */}
              <View gap="md">
                <Input
                  label="License Plate"
                  placeholder="e.g. GP 452 GP"
                  value={vehiclePlateInput}
                  onChangeText={(val) => setVehiclePlateInput(formatLicensePlate(val))}
                  autoCapitalize="characters"
                  autoFocus={true}
                />
                <Input
                  label="Vehicle Model"
                  placeholder="e.g. Toyota Hilux"
                  value={vehicleModelInput}
                  onChangeText={(val) => setVehicleModelInput(capitalizeWords(val))}
                />
              </View>

              {/* Submit / Cancel Buttons */}
              <View row gap="sm" style={{ width: "100%", marginTop: Spacing.sm }}>
                <Button
                  variant="soft"
                  color="neutral"
                  label="Cancel"
                  style={{ flex: 1, borderRadius: Radius.xl }}
                  onPress={() => setIsRegisteringVehicle(false)}
                />
                <Button
                  variant="solid"
                  color="primary"
                  loading={isSubmitting}
                  label="Confirm"
                  style={{ flex: 2, borderRadius: Radius.xl }}
                  onPress={async () => {
                    const plate = formatLicensePlate(vehiclePlateInput);
                    if (!plate) {
                      showToast("Please enter a valid license plate", "error");
                      return;
                    }
                    const model = capitalizeWords(vehicleModelInput.trim());
                    if (!model) {
                      showToast("Please enter a vehicle model", "error");
                      return;
                    }

                    // Save vehicle plate and model to state
                    setVehiclePlate(plate);
                    setVehicleModel(model);
                    setVehiclePlateInput("");
                    setVehicleModelInput("");
                    setIsRegisteringVehicle(false);

                    // If a registered customer is selected, automatically add the vehicle to their profile in the database!
                    if (selectedCustomerId && selectedCustomerId !== "anonymous") {
                      try {
                        const customerObj = customers?.find(c => c._id === selectedCustomerId);
                        const currentVehicles = customerObj?.vehicles || [];
                        const exists = currentVehicles.some((v: any) => formatLicensePlate(v.plate) === plate);
                        if (!exists) {
                          const updatedVehicles = [...currentVehicles, { plate, model }];
                          
                          const payload = {
                            organisationId: activeOrgId as any,
                            customerId: selectedCustomerId as any,
                            name: customerObj.name,
                            phone: customerObj.phone,
                            email: customerObj.email,
                            vehicles: updatedVehicles
                          };

                          await updateCustomer(payload);
                          showToast(`Vehicle ${plate} registered & linked to ${customerObj.name}!`, "success");
                        }
                      } catch (err: any) {
                        console.warn("Failed to automatically link vehicle:", err);
                      }
                    } else {
                      showToast(`Vehicle ${plate} set for anonymous checkout!`, "success");
                    }
                  }}
                />
              </View>
            </Card>
          </View>
        </KeyboardAvoidingView>
      </Modal>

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
            </View>
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={() => setIsAssignModalOpen(false)}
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
                {selectedQueueItem.productName} • {formatCurrency(selectedQueueItem.productPrice)}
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
        snapPoints={["55%", "80%"]}
      >
        <View gap="md">
          {/* Header */}
          <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">Wash Actions</Text>
            </View>
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={() => setIsActionModalOpen(false)}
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
                iconLeft={<ShoppingCart size={18} color="white" />}
                label="Complete Payment"
                loading={isSubmitting}
                onPress={() => handleStartPaymentForCarWash(selectedQueueItem)}
                style={{ borderRadius: Radius.xl }}
              />

              <Button 
                variant="soft"
                color="success"
                size="lg"
                iconLeft={<PackageCheck size={18} color={theme.successText} />}
                label="Collect without Payment"
                loading={isSubmitting}
                onPress={() => handleCollectWithoutPaymentForCarWash(selectedQueueItem)}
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
            <View centered padding="lg" gap="sm">
              <Sparkles size={32} color={theme.textMuted} />
              <Text variant="body" weight="bold" color="textSecondary">
                Wash Handover Archive
              </Text>
              <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                This vehicle has been fully washed and collected.
              </Text>
              {(() => {
                const order = ordersList?.find(o => o._id === selectedQueueItem.orderId);
                const isUnpaid = order ? order.status === "open" : true;
                if (isUnpaid) {
                  return (
                    <Button 
                      variant="solid"
                      color="primary"
                      size="md"
                      iconLeft={<ShoppingCart size={16} color="white" />}
                      label="Make Payment"
                      loading={isSubmitting}
                      onPress={() => handleStartPaymentForCarWash(selectedQueueItem)}
                      style={{ borderRadius: Radius.xl, marginTop: Spacing.xs, width: "100%" }}
                    />
                  );
                }
                return (
                  <Text variant="caption" color="successText" weight="bold">
                    ✅ Paid successfully
                  </Text>
                );
              })()}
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
        <View flex style={{ height: "100%", gap: Spacing.sm }}>
          {/* Header */}
          <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.xs }}>
            <View>
              <Text variant="body" weight="bold">Book Appointment</Text>
            </View>
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={() => setIsBookModalOpen(false)}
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

          {/* Wizard Steps indicator */}
          <View row align="center" gap="sm" style={{ marginVertical: Spacing.xs, paddingHorizontal: Spacing.xs }}>
            {([0, 1, 2, 3] as const).map((s) => {
              const isActive = bookingStep >= s;
              let label = "";
              if (s === 0) label = "Customer";
              else if (s === 1) label = "Service";
              else if (s === 2) label = "Details";
              else if (s === 3) label = "Summary";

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

          <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}>
            {bookingStep === 0 && (
              <View gap="md">
                {/* Select Customer Chips */}
                <Text variant="bodySm" weight="bold">Attach Customer Profile</Text>
                {customers && customers.length > 0 ? (
                  <View style={{ flexWrap: "wrap", flexDirection: "row", gap: Spacing.xs }}>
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
                            👤 {cust.name} ({formatPhoneNumber(cust.phone)})
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : (
                  <View padding="md" bg="panel" rounded="xl" border style={{ borderColor: theme.border }}>
                    <Text variant="caption" color="textMuted">
                      No customers registered in CRM yet. Please add a customer first!
                    </Text>
                  </View>
                )}
              </View>
            )}

            {bookingStep === 1 && (
              <View gap="md">
                {/* Select Salon Service Chips */}
                <Text variant="bodySm" weight="bold">Select Styling Service</Text>
                {services.length === 0 ? (
                  <View padding="md" bg="panel" rounded="xl" border style={{ borderColor: theme.border }}>
                    <Text variant="caption" color="warningText" weight="medium">
                      ⚠️ No styling services configured inside the catalog. Please add some first!
                    </Text>
                  </View>
                ) : (
                  <View style={{ flexWrap: "wrap", flexDirection: "row", gap: Spacing.xs }}>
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
                            {svc.name} ({formatCurrency(svc.price)})
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            )}

            {bookingStep === 2 && (
              <View gap="md">
                {/* Assign Stylist (Team member list) */}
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

                {/* Booking Duration picker row */}
                <Text variant="bodySm" weight="bold" style={{ marginTop: Spacing.xs }}>Styling Duration</Text>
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

                <Input 
                  label="Appointment Notes"
                  placeholder="e.g. Needs extra conditioner or requested senior stylist"
                  value={bookingNotes}
                  onChangeText={setBookingNotes}
                  iconLeft={<FileText size={14} color={theme.textMuted} />}
                  style={{ marginTop: Spacing.xs }}
                />
              </View>
            )}

            {bookingStep === 3 && (
              <View gap="md">
                <Text variant="bodySm" weight="bold">Confirm Booking Summary</Text>
                <Card border bg="panel" style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.xs }}>
                  <Text variant="caption" color="textMuted" weight="bold">CUSTOMER:</Text>
                  <Text variant="bodySm" weight="bold">
                    👤 {customers?.find(c => c._id === bookingCustomerId)?.name || "Guest Customer"}
                  </Text>
                  <Text variant="caption" color="textMuted" weight="bold" style={{ marginTop: Spacing.xs }}>SERVICE & PRICE:</Text>
                  <Text variant="bodySm" weight="bold">
                    ✂️ {services?.find(s => s._id === bookingProductId)?.name || "Styling Service"} • {formatCurrency(services?.find(s => s._id === bookingProductId)?.price || 0)}
                  </Text>
                  <Text variant="caption" color="textMuted" weight="bold" style={{ marginTop: Spacing.xs }}>STYLIST & DURATION:</Text>
                  <Text variant="bodySm" weight="bold">
                    💆 {members?.find(m => m.userId === bookingStylistId)?.name || "Unassigned"} ({bookingDuration} Mins)
                  </Text>
                  {bookingNotes ? (
                    <>
                      <Text variant="caption" color="textMuted" weight="bold" style={{ marginTop: Spacing.xs }}>NOTES:</Text>
                      <Text variant="bodySm" style={{ fontStyle: "italic" }}>"{bookingNotes}"</Text>
                    </>
                  ) : null}
                </Card>

                <Button 
                  variant="solid"
                  color="primary"
                  size="lg"
                  label="Create Booking"
                  loading={isSubmitting}
                  onPress={handleCreateBooking}
                  style={{ borderRadius: Radius.xl, marginTop: Spacing.sm }}
                />
              </View>
            )}
          </ScrollView>

          {/* Footer Controls */}
          <View row gap="sm" style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: Spacing.md }}>
            {bookingStep > 0 ? (
              <Button
                variant="soft"
                color="neutral"
                size="md"
                label="Back"
                onPress={() => setBookingStep(prev => (prev - 1) as any)}
                style={{ flex: 1, borderRadius: Radius.xl }}
              />
            ) : (
              <Button
                variant="soft"
                color="neutral"
                size="md"
                label="Close"
                onPress={() => setIsBookModalOpen(false)}
                style={{ flex: 1, borderRadius: Radius.xl }}
              />
            )}

            {bookingStep < 3 && (
              <Button
                variant="solid"
                color="primary"
                size="md"
                label="Next"
                disabled={(bookingStep === 0 && !bookingCustomerId) || (bookingStep === 1 && !bookingProductId)}
                onPress={() => setBookingStep(prev => (prev + 1) as any)}
                style={{ flex: 2, borderRadius: Radius.xl }}
              />
            )}
          </View>
        </View>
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
            </View>
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={() => setIsBookingActionOpen(false)}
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
                iconLeft={<ShoppingCart size={18} color="white" />}
                label="Complete & Pay"
                loading={isSubmitting}
                onPress={() => handleStartPaymentForSalon(selectedBooking)}
                style={{ borderRadius: Radius.xl }}
              />

              <Button 
                variant="soft"
                color="success"
                size="lg"
                iconLeft={<PackageCheck size={18} color={theme.successText} />}
                label="Complete without Payment"
                loading={isSubmitting}
                onPress={() => handleCollectWithoutPaymentForSalon(selectedBooking)}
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

          {selectedBooking && selectedBooking.status === "completed" && (
            <View centered padding="lg" gap="sm">
              <Sparkles size={32} color={theme.textMuted} />
              <Text variant="body" weight="bold" color="textSecondary">
                Appointment Handover Archive
              </Text>
              <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                This styling service has been completed.
              </Text>
              {(() => {
                const order = ordersList?.find(o => o._id === selectedBooking.orderId);
                const isUnpaid = order ? order.status === "open" : true;
                if (isUnpaid) {
                  return (
                    <Button 
                      variant="solid"
                      color="primary"
                      size="md"
                      iconLeft={<ShoppingCart size={16} color="white" />}
                      label="Make Payment"
                      loading={isSubmitting}
                      onPress={() => handleStartPaymentForSalon(selectedBooking)}
                      style={{ borderRadius: Radius.xl, marginTop: Spacing.xs, width: "100%" }}
                    />
                  );
                }
                return (
                  <Text variant="caption" color="successText" weight="bold">
                    ✅ Paid successfully
                  </Text>
                );
              })()}
            </View>
          )}

          {selectedBooking && selectedBooking.status === "cancelled" && (
            <View centered padding="lg">
              <Sparkles size={32} color={theme.textMuted} />
              <Text variant="body" weight="bold" color="textSecondary" style={{ marginTop: Spacing.sm }}>
                Historical Appointment Details
              </Text>
              <Text variant="caption" color="textMuted" style={{ textAlign: "center", marginTop: 2 }}>
                This appointment is currently cancelled.
              </Text>
            </View>
          )}
        </View>
      </BottomSheet>

      {/* =======================================================
          F. BottomSheet Overlay: Restaurant Table Dining Tab Drawer
          ======================================================= */}
      <BottomSheet
        isOpen={isTableDrawerOpen}
        onClose={() => {
          setIsTableDrawerOpen(false);
          setSelectedTable(null);
        }}
        snapPoints={["60%", "85%"]}
      >
        {selectedTable && (
          <View gap="md">
            {/* Header */}
            <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
              <View>
                <Text variant="body" weight="bold">{selectedTable.name} Tab Details</Text>
              </View>
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => {
                  setIsTableDrawerOpen(false);
                  setSelectedTable(null);
                }}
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

            {/* Content Based on Status */}
            {selectedTable.status === "free" ? (
              <View centered padding="xl" gap="sm">
                <Coffee size={36} color={theme.textMuted} />
                <Text variant="body" weight="bold" color="textSecondary">Table is Vacant</Text>
                <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                  Start a new dining tab for this table by adding items from the menu.
                </Text>
                <Button
                  variant="solid"
                  color="primary"
                  size="md"
                  label="Open Dining Tab & Add Items"
                  onPress={() => {
                    setDraftOrderItems({});
                    setDraftCustomerId(null);
                    setIsAddItemsOpen(true);
                  }}
                  style={{ borderRadius: Radius.xl, marginTop: Spacing.md, width: "100%" }}
                />
              </View>
            ) : selectedTable.status === "dirty" ? (
              <View centered padding="xl" gap="sm">
                <Sparkles size={36} color={theme.textMuted} />
                <Text variant="body" weight="bold" color="textSecondary">Table is Dirty</Text>
                <Text variant="caption" color="textMuted" style={{ textAlign: "center" }}>
                  This table is dirty. Clear and sanitize it to make it available for new guests.
                </Text>
                <Button
                  variant="solid"
                  color="success"
                  size="md"
                  label="Mark as Clean & Vacant"
                  loading={isSubmitting}
                  onPress={async () => {
                    setIsSubmitting(true);
                    try {
                      await updateTableStatus({
                        organisationId: activeOrgId as any,
                        tableId: selectedTable._id as any,
                        status: "free",
                      });
                      showToast("Table cleared and marked as Vacant!", "success");
                      setIsTableDrawerOpen(false);
                      setSelectedTable(null);
                    } catch (e: any) {
                      showToast(e.message || "Failed to update table status", "error");
                    } finally {
                      setIsSubmitting(false);
                    }
                  }}
                  style={{ borderRadius: Radius.xl, marginTop: Spacing.md, width: "100%" }}
                />
              </View>
            ) : (
              /* Occupied or Billing: Show Tab Items */
              <View gap="md">
                <Text variant="bodySm" weight="bold">Tab Items</Text>
                
                {(!selectedTable.activeOrder || !selectedTable.activeOrder.items || selectedTable.activeOrder.items.length === 0) ? (
                  <View padding="md" bg="panel" rounded="xl" centered>
                    <Text variant="caption" color="textMuted">No items added to this tab yet.</Text>
                  </View>
                ) : (
                  <ScrollView style={{ maxHeight: 200 }} showsVerticalScrollIndicator={false}>
                    <View gap="xs">
                      {selectedTable.activeOrder.items.map((item: any, idx: number) => (
                        <View key={idx} row justify="space-between" align="center" paddingY="xs" style={{ borderBottomWidth: 1, borderBottomColor: theme.border }}>
                          <View>
                            <Text variant="bodySm" weight="semibold">{item.name}</Text>
                            {item.selectedAddons && item.selectedAddons.length > 0 ? (
                              <Text variant="caption" color="textMuted">
                                + {item.selectedAddons.join(", ")}
                              </Text>
                            ) : null}
                          </View>
                          <Text variant="bodySm" weight="bold">
                            {item.qty} x {formatCurrency(item.price)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                )}

                {/* Subtotal Display */}
                {selectedTable.activeOrder && (
                  <Card bg="panel" style={{ padding: Spacing.md, gap: 4 }}>
                    <View row justify="space-between">
                      <Text variant="caption" color="textSecondary">SUBTOTAL</Text>
                      <Text variant="bodySm" weight="bold">{formatCurrency(selectedTable.activeOrder.subtotal)}</Text>
                    </View>
                    <View row justify="space-between">
                      <Text variant="caption" color="textSecondary">DISCOUNT</Text>
                      <Text variant="bodySm" weight="bold">{formatCurrency(selectedTable.activeOrder.discount)}</Text>
                    </View>
                    <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 2 }} />
                    <View row justify="space-between">
                      <Text variant="bodySm" weight="bold" color="primaryText">TOTAL DUE</Text>
                      <Text variant="body" weight="bold" color="primaryText">
                        {formatCurrency(selectedTable.activeOrder.total)}
                      </Text>
                    </View>
                    {selectedTable.activeOrder.customerName && (
                      <View row align="center" gap="xs" style={{ marginTop: 4 }}>
                        <Users size={12} color={theme.primary} />
                        <Text variant="caption" color="textSecondary" weight="medium">
                          Linked Customer: {selectedTable.activeOrder.customerName}
                        </Text>
                      </View>
                    )}
                  </Card>
                )}

                {/* Action buttons */}
                <View gap="sm" style={{ marginTop: Spacing.sm }}>
                  <Button
                    variant="solid"
                    color="primary"
                    size="lg"
                    iconLeft={<Plus size={18} color="white" />}
                    label="Add Items to Tab"
                    onPress={() => {
                      setDraftOrderItems({});
                      setDraftCustomerId(selectedTable.activeOrder?.customerId || null);
                      setIsAddItemsOpen(true);
                    }}
                    style={{ borderRadius: Radius.xl }}
                  />

                  <View row gap="sm">
                    <Button
                      variant="soft"
                      color="secondary"
                      size="lg"
                      label={selectedTable.status === "billing" ? "Set Occupied" : "Print Bill / Set Billing"}
                      onPress={async () => {
                        const newStatus = (selectedTable.status === "billing" ? "occupied" : "billing") as "free" | "occupied" | "dirty" | "billing";
                        const payload = {
                          organisationId: activeOrgId as any,
                          tableId: selectedTable._id as any,
                          status: newStatus,
                        };
                        try {
                          if (!isOnline) {
                            await addOfflineOpToQueue("restaurant_table_status", "api.restaurant.updateTableStatus", payload);
                            const currentTables = restaurantTables || [];
                            const updatedTables = currentTables.map(t => {
                              if (t._id === selectedTable._id) {
                                return { ...t, status: newStatus };
                              }
                              return t;
                            });
                            await setCachedData(`cache:restaurant_tables:${activeOrgId}`, updatedTables);
                            showToast(`Table status changed to ${newStatus.toUpperCase()} locally 🍽️`, "success");
                            setIsTableDrawerOpen(false);
                            setSelectedTable(null);
                            return;
                          }
                          await updateTableStatus(payload);
                          showToast(`Table status changed to ${newStatus.toUpperCase()}`, "success");
                          setIsTableDrawerOpen(false);
                          setSelectedTable(null);
                        } catch (e: any) {
                          showToast(e.message || "Failed to update table status", "error");
                        }
                      }}
                      style={{ flex: 1, borderRadius: Radius.xl }}
                    />

                    <Button
                      variant="solid"
                      color="success"
                      size="lg"
                      disabled={!selectedTable.activeOrder || selectedTable.activeOrder.items.length === 0}
                      label="Final Checkout"
                      onPress={() => {
                        setIsCheckoutOpen(true);
                      }}
                      style={{ flex: 1, borderRadius: Radius.xl }}
                    />
                  </View>
                  
                  <View row gap="sm">
                    <Button
                      variant="soft"
                      color="warning"
                      size="lg"
                      label="Release Unpaid"
                      onPress={async () => {
                        setIsSubmitting(true);
                        const payload = {
                          organisationId: activeOrgId as any,
                          tableId: selectedTable._id as any,
                          status: "dirty" as const,
                        };
                        try {
                          if (!isOnline) {
                            await addOfflineOpToQueue("restaurant_table_status", "api.restaurant.updateTableStatus", payload);
                            const currentTables = restaurantTables || [];
                            const updatedTables = currentTables.map(t => {
                              if (t._id === selectedTable._id) {
                                return { ...t, status: "dirty", activeOrder: null };
                              }
                              return t;
                            });
                            await setCachedData(`cache:restaurant_tables:${activeOrgId}`, updatedTables);
                            showToast("Table released without payment locally 🍽️", "success");
                            setIsTableDrawerOpen(false);
                            setSelectedTable(null);
                            return;
                          }
                          await updateTableStatus(payload);
                          showToast("Table released! Unpaid order preserved in history log.", "success");
                          setIsTableDrawerOpen(false);
                          setSelectedTable(null);
                        } catch (e: any) {
                          showToast(e.message || "Failed to release table", "error");
                        } finally {
                          setIsSubmitting(false);
                        }
                      }}
                      style={{ flex: 1, borderRadius: Radius.xl }}
                    />

                    <Button
                      variant="soft"
                      color="neutral"
                      size="lg"
                      label="Clear / Overrides"
                      onPress={() => {
                        setIsStatusSheetOpen(true);
                      }}
                      style={{ flex: 1, borderRadius: Radius.xl }}
                    />
                  </View>
                </View>
              </View>
            )}
          </View>
        )}
      </BottomSheet>

      {/* =======================================================
          G. BottomSheet Overlay: Restaurant Add Items to Tab
          ======================================================= */}
      <BottomSheet
        isOpen={isAddItemsOpen}
        onClose={() => {
          setIsAddItemsOpen(false);
          setDraftOrderItems({});
          setDraftCustomerId(null);
        }}
        snapPoints={["70%", "95%"]}
      >
        {selectedTable && (
          <View gap="md" style={{ flex: 1 }}>
            {/* Header */}
            <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
              <View>
                <Text variant="body" weight="bold">Add Items to {selectedTable.name}</Text>
              </View>
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => setIsAddItemsOpen(false)}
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

            {/* Customer Selector Chips */}
            <View gap="xs">
              <Text variant="bodySm" weight="bold">Attach Customer CRM (Optional)</Text>
              {customers && customers.length > 0 ? (
                <ScrollView 
                  horizontal 
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: Spacing.xs, paddingVertical: Spacing.xs }}
                >
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setDraftCustomerId(null)}
                    style={{
                      paddingHorizontal: Spacing.md,
                      paddingVertical: Spacing.sm,
                      borderRadius: Radius.xl,
                      borderWidth: 1.5,
                      borderColor: draftCustomerId === null ? theme.primary : theme.border,
                      backgroundColor: draftCustomerId === null ? theme.primaryLight : theme.panel,
                    }}
                  >
                    <Text variant="caption" weight="bold" color={draftCustomerId === null ? "primaryText" : "textSecondary"}>
                      Anonymous Cash Customer
                    </Text>
                  </TouchableOpacity>
                  {customers.map((cust: any) => {
                    const isSelected = draftCustomerId === cust._id;
                    return (
                      <TouchableOpacity
                        key={cust._id}
                        activeOpacity={0.8}
                        onPress={() => setDraftCustomerId(cust._id)}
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
                          👤 {cust.name} ({formatPhoneNumber(cust.phone)})
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>

            {/* Products List Scroll */}
            <Text variant="bodySm" weight="bold">Menu Catalog</Text>
            {(!productsList || productsList.length === 0) ? (
              <View padding="md" bg="panel" rounded="xl" centered>
                <Text variant="caption" color="warningText" weight="medium">
                  ⚠️ No menu items or products registered. Add them in Catalog tab first!
                </Text>
              </View>
            ) : (
              <ScrollView style={{ flex: 1, maxHeight: 300 }} showsVerticalScrollIndicator={false}>
                <View gap="sm">
                  {productsList.filter((p: any) => !p.archived).map((prod: any) => {
                    const qty = draftOrderItems[prod._id] || 0;
                    return (
                      <Card key={prod._id} border style={{ padding: Spacing.md, borderColor: theme.border }}>
                        <View row justify="space-between" align="center">
                          <View flex style={{ marginRight: Spacing.md }}>
                            <Text variant="bodySm" weight="bold">{prod.name}</Text>
                            <Text variant="caption" color="textSecondary">
                              {formatCurrency(prod.price)} • {prod.type === "service" ? "Kitchen Item" : "Inventory"}
                            </Text>
                          </View>
                          
                          {/* Qty controller */}
                          <View row align="center" gap="sm">
                            {qty > 0 && (
                              <TouchableOpacity
                                activeOpacity={0.7}
                                onPress={() => {
                                  setDraftOrderItems(prev => ({
                                    ...prev,
                                    [prod._id]: Math.max(0, qty - 1),
                                  }));
                                }}
                                style={{
                                  width: 28, height: 28, borderRadius: 14,
                                  backgroundColor: theme.panel, alignItems: "center", justifyContent: "center",
                                  borderWidth: 1, borderColor: theme.border
                                }}
                              >
                                <Text variant="body" weight="bold" color="text">-</Text>
                              </TouchableOpacity>
                            )}
                            
                            {qty > 0 && <Text variant="bodySm" weight="bold" style={{ minWidth: 16, textAlign: "center" }}>{qty}</Text>}
                            
                            <TouchableOpacity
                              activeOpacity={0.7}
                              onPress={() => {
                                setDraftOrderItems(prev => ({
                                  ...prev,
                                  [prod._id]: qty + 1,
                                }));
                              }}
                              style={{
                                width: 28, height: 28, borderRadius: 14,
                                backgroundColor: theme.primaryLight, alignItems: "center", justifyContent: "center",
                                borderWidth: 1, borderColor: theme.primary
                              }}
                            >
                              <Text variant="body" weight="bold" color="primary">+</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      </Card>
                    );
                  })}
                </View>
              </ScrollView>
            )}

            {/* Float confirmation button */}
            <Button
              variant="solid"
              color="success"
              size="lg"
              iconLeft={<Play size={18} color="white" />}
              label="Send to Kitchen (Confirm Tab)"
              loading={isSubmitting}
              onPress={async () => {
                const itemsToAdd = Object.keys(draftOrderItems)
                  .filter(id => draftOrderItems[id] > 0)
                  .map(id => {
                    const prod = productsList?.find(p => p._id === id);
                    return {
                      productId: id as any,
                      name: prod?.name || "Item",
                      qty: draftOrderItems[id],
                      price: prod?.price || 0,
                      cost: prod?.cost,
                    };
                  });

                if (itemsToAdd.length === 0) {
                  showToast("Please select at least one item", "error");
                  return;
                }

                setIsSubmitting(true);
                const payload = {
                  organisationId: activeOrgId as any,
                  tableId: selectedTable._id as any,
                  items: itemsToAdd,
                  customerId: draftCustomerId as any || undefined,
                };
                try {
                  if (!isOnline) {
                    await addOfflineOpToQueue("restaurant_add_items", "api.restaurant.addItemsToTab", payload);
                    
                    const currentTables = restaurantTables || [];
                    const updatedTables = currentTables.map(t => {
                      if (t._id === selectedTable._id) {
                        const existingItems = t.activeOrder?.items || [];
                        const nextItems = [...existingItems];
                        itemsToAdd.forEach(item => {
                          const match = nextItems.find(x => x.productId === item.productId);
                          if (match) {
                            match.qty += item.qty;
                          } else {
                            nextItems.push({
                              productId: item.productId,
                              name: item.name,
                              qty: item.qty,
                              price: item.price,
                              cost: item.cost,
                            });
                          }
                        });

                        const nextSubtotal = nextItems.reduce((sum, x) => sum + x.price * x.qty, 0);
                        return {
                          ...t,
                          status: "occupied",
                          activeOrder: {
                            _id: t.activeOrder?._id || `offline_order_${Date.now()}`,
                            organisationId: activeOrgId,
                            tableId: t._id,
                            items: nextItems,
                            subtotal: nextSubtotal,
                            discount: t.activeOrder?.discount || 0,
                            total: nextSubtotal,
                            customerId: draftCustomerId || undefined,
                            customerName: customers?.find(c => c._id === draftCustomerId)?.name || undefined,
                          }
                        };
                      }
                      return t;
                    });
                    await setCachedData(`cache:restaurant_tables:${activeOrgId}`, updatedTables);
                    
                    showToast("Dining tab updated locally (operating offline) 🍽️", "success");
                    setIsAddItemsOpen(false);
                    setIsTableDrawerOpen(false);
                    setDraftOrderItems({});
                    setDraftCustomerId(null);
                    setSelectedTable(null);
                    return;
                  }

                  await addItemsToTab(payload);
                  showToast("Dining tab updated! Items sent to kitchen.", "success");
                  setIsAddItemsOpen(false);
                  setIsTableDrawerOpen(false);
                  setDraftOrderItems({});
                  setDraftCustomerId(null);
                  setSelectedTable(null);
                } catch (err: any) {
                  showToast(err.message || "Failed to update dining tab", "error");
                } finally {
                  setIsSubmitting(false);
                }
              }}
              style={{ borderRadius: Radius.xl, marginTop: Spacing.sm }}
            />
          </View>
        )}
      </BottomSheet>

      {/* =======================================================
          H. BottomSheet Overlay: Restaurant Manual Table Status Selector
          ======================================================= */}
      <BottomSheet
        isOpen={isStatusSheetOpen}
        onClose={() => setIsStatusSheetOpen(false)}
        snapPoints={["45%", "65%"]}
      >
        {selectedTable && (
          <View gap="md">
            {/* Header */}
            <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
              <View>
                <Text variant="body" weight="bold">Clear {selectedTable.name}</Text>
              </View>
              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => setIsStatusSheetOpen(false)}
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

            <View gap="sm" style={{ marginTop: Spacing.sm }}>
              <Text variant="bodySm" color="textSecondary" style={{ textAlign: "center", marginBottom: Spacing.sm }}>
                Are you sure you want to manually reset this table status? Warning: Resetting to Vacant (Free) or Dirty will orphan the active dining tab order.
              </Text>
              
              <Button
                variant="solid"
                color="success"
                size="md"
                label="Set table status to Vacant (Free)"
                loading={isSubmitting}
                onPress={async () => {
                  setIsSubmitting(true);
                  const payload = {
                    organisationId: activeOrgId as any,
                    tableId: selectedTable._id as any,
                    status: "free" as const,
                  };
                  try {
                    if (!isOnline) {
                      await addOfflineOpToQueue("restaurant_table_status", "api.restaurant.updateTableStatus", payload);
                      const currentTables = restaurantTables || [];
                      const updatedTables = currentTables.map(t => {
                        if (t._id === selectedTable._id) {
                          return { ...t, status: "free", activeOrder: null };
                        }
                        return t;
                      });
                      await setCachedData(`cache:restaurant_tables:${activeOrgId}`, updatedTables);
                      showToast("Table status manually set to Vacant locally 🍽️", "success");
                      setIsStatusSheetOpen(false);
                      setIsTableDrawerOpen(false);
                      setSelectedTable(null);
                      return;
                    }
                    await updateTableStatus(payload);
                    showToast("Table status manually set to Vacant", "success");
                    setIsStatusSheetOpen(false);
                    setIsTableDrawerOpen(false);
                    setSelectedTable(null);
                  } catch (e: any) {
                    showToast(e.message || "Failed to update table status", "error");
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                style={{ borderRadius: Radius.xl }}
              />

              <Button
                variant="solid"
                color="secondary"
                size="md"
                label="Set table status to Dirty"
                loading={isSubmitting}
                onPress={async () => {
                  setIsSubmitting(true);
                  const payload = {
                    organisationId: activeOrgId as any,
                    tableId: selectedTable._id as any,
                    status: "dirty" as const,
                  };
                  try {
                    if (!isOnline) {
                      await addOfflineOpToQueue("restaurant_table_status", "api.restaurant.updateTableStatus", payload);
                      const currentTables = restaurantTables || [];
                      const updatedTables = currentTables.map(t => {
                        if (t._id === selectedTable._id) {
                          return { ...t, status: "dirty", activeOrder: null };
                        }
                        return t;
                      });
                      await setCachedData(`cache:restaurant_tables:${activeOrgId}`, updatedTables);
                      showToast("Table status manually set to Dirty locally 🍽️", "success");
                      setIsStatusSheetOpen(false);
                      setIsTableDrawerOpen(false);
                      setSelectedTable(null);
                      return;
                    }
                    await updateTableStatus(payload);
                    showToast("Table status manually set to Dirty", "success");
                    setIsStatusSheetOpen(false);
                    setIsTableDrawerOpen(false);
                    setSelectedTable(null);
                  } catch (e: any) {
                    showToast(e.message || "Failed to update table status", "error");
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                style={{ borderRadius: Radius.xl }}
              />

              <Button
                variant="soft"
                color="primary"
                size="md"
                label="Close overrides"
                onPress={() => setIsStatusSheetOpen(false)}
                style={{ borderRadius: Radius.xl }}
              />
            </View>
          </View>
        )}
      </BottomSheet>

      {/* =======================================================
          I. Interactive CheckoutWizard Modal overlay
          ======================================================= */}
      {selectedTable && selectedTable.activeOrder && (
        <CheckoutWizard
          isOpen={isCheckoutOpen}
          onClose={() => setIsCheckoutOpen(false)}
          cart={selectedTable.activeOrder.items.map((item: any) => ({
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
          total={selectedTable.activeOrder.total}
          existingOrderId={selectedTable.activeOrderId}
          tableId={selectedTable._id}
          onComplete={() => {
            setIsCheckoutOpen(false);
            setIsTableDrawerOpen(false);
            setSelectedTable(null);
            showToast("Dining tab finalized! Table freed.", "success");
          }}
        />
      )}

      {genericCheckoutOpen && (
        <CheckoutWizard
          isOpen={genericCheckoutOpen}
          onClose={() => setGenericCheckoutOpen(false)}
          cart={genericCheckoutCart}
          total={genericCheckoutTotal}
          initialCustomerId={genericCheckoutCustomerId}
          initialStep={genericCheckoutStep}
          initialOrderId={genericCheckoutOrderId}
          onComplete={() => {
            setGenericCheckoutOpen(false);
            if (genericOnCompleteCallback) {
              genericOnCompleteCallback();
            }
          }}
        />
      )}

      {/* =======================================================
          J. BottomSheet Overlay: New External Order (Retail)
          ======================================================= */}
      <BottomSheet
        isOpen={isExternalOrderModalOpen}
        onClose={() => {
          setIsExternalOrderModalOpen(false);
          resetOrderForm();
        }}
        snapPoints={["75%", "95%"]}
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}>
          {/* Header */}
          <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
            <View>
              <Text variant="body" weight="bold">New External Order</Text>
            </View>
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={() => setIsExternalOrderModalOpen(false)}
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

          {/* Channel / Source Selector */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Order Channel</Text>
            <View row gap="sm">
              {(["whatsapp", "ecommerce", "marketplace"] as const).map((src) => {
                const config = getChannelConfig(src);
                const isSelected = orderSource === src;
                return (
                  <TouchableOpacity
                    key={src}
                    activeOpacity={0.8}
                    onPress={() => setOrderSource(src)}
                    style={{
                      flex: 1,
                      paddingVertical: Spacing.md,
                      borderRadius: Radius.xl,
                      borderWidth: isSelected ? 2 : 1,
                      borderColor: isSelected ? config.color : theme.border,
                      backgroundColor: isSelected ? config.bgColor : theme.panel,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {(() => {
                      const IconComponent = src === "whatsapp" ? MessageSquare : src === "ecommerce" ? ShoppingCart : Package;
                      return (
                        <IconComponent 
                          size={20} 
                          color={isSelected ? config.textColor : theme.textSecondary} 
                          style={{ marginBottom: 4 }} 
                        />
                      );
                    })()}
                    <Text variant="caption" weight="bold" style={{ color: isSelected ? config.textColor : theme.textSecondary }}>
                      {config.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Customer Choice */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Customer (Optional)</Text>
            {customers && customers.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingVertical: 4 }}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    setOrderCustomerId(null);
                    setOrderGuestName("");
                  }}
                  style={{
                    paddingHorizontal: Spacing.md,
                    paddingVertical: Spacing.sm,
                    borderRadius: Radius.xl,
                    borderWidth: orderCustomerId === null ? 1.5 : 1,
                    borderColor: orderCustomerId === null ? theme.primary : theme.border,
                    backgroundColor: orderCustomerId === null ? theme.primaryLight : theme.panel,
                  }}
                >
                  <Text variant="caption" weight="bold" color={orderCustomerId === null ? "primaryText" : "textSecondary"}>
                    Guest / Anonymous
                  </Text>
                </TouchableOpacity>
                {customers.map((cust: any) => {
                  const isSelected = orderCustomerId === cust._id;
                  return (
                    <TouchableOpacity
                      key={cust._id}
                      activeOpacity={0.8}
                      onPress={() => {
                        setOrderCustomerId(cust._id);
                        setOrderGuestName(cust.name);
                      }}
                      style={{
                        paddingHorizontal: Spacing.md,
                        paddingVertical: Spacing.sm,
                        borderRadius: Radius.xl,
                        borderWidth: isSelected ? 1.5 : 1,
                        borderColor: isSelected ? theme.primary : theme.border,
                        backgroundColor: isSelected ? theme.primaryLight : theme.panel,
                      }}
                    >
                      <Text variant="caption" weight="bold" color={isSelected ? "primaryText" : "textSecondary"}>
                        👤 {cust.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}

            {orderCustomerId === null && (
              <Input
                label="Customer Name"
                placeholder="e.g. Sipho Kumalo"
                value={orderGuestName}
                onChangeText={setOrderGuestName}
              />
            )}
          </View>

          {/* Items Selector */}
          <View gap="xs">
            <Text variant="bodySm" weight="bold">Select Products</Text>
            {productsList && productsList.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs, paddingVertical: 4 }}>
                {productsList.filter((p: any) => !p.archived).map((prod: any) => {
                  const qty = orderItems[prod._id] || 0;
                  return (
                    <TouchableOpacity
                      key={prod._id}
                      activeOpacity={0.8}
                      onPress={() => {
                        setOrderItems(prev => ({
                          ...prev,
                          [prod._id]: qty + 1,
                        }));
                      }}
                      style={{
                        paddingHorizontal: Spacing.md,
                        paddingVertical: Spacing.sm,
                        borderRadius: Radius.xl,
                        borderWidth: qty > 0 ? 1.5 : 1,
                        borderColor: qty > 0 ? theme.primary : theme.border,
                        backgroundColor: qty > 0 ? theme.primaryLight : theme.panel,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: Spacing.xs,
                      }}
                    >
                      <Text variant="caption" weight="bold" color={qty > 0 ? "primaryText" : "text"}>
                        {prod.name} ({formatCurrency(prod.price)})
                      </Text>
                      {qty > 0 && (
                        <View rounded="full" paddingX="xs" style={{ backgroundColor: theme.primary, minWidth: 18, alignItems: "center" }}>
                          <Text variant="caption" weight="bold" style={{ fontSize: 9, color: "white" }}>{qty}</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <Text variant="caption" color="textMuted">No products found in catalog. Add products to catalog first.</Text>
            )}

            {/* Selected Items Summary list */}
            {Object.keys(orderItems).length > 0 && (
              <Card border bg="panel" style={{ padding: Spacing.md, marginTop: Spacing.xs, borderColor: theme.border, gap: Spacing.xs }}>
                <Text variant="caption" weight="bold" color="textSecondary">Selected Items:</Text>
                {Object.entries(orderItems).map(([id, qty]) => {
                  const prod = productsList?.find(p => p._id === id);
                  if (!prod) return null;
                  return (
                    <View key={id} row justify="space-between" align="center">
                      <Text variant="caption" weight="medium">{qty}x {prod.name}</Text>
                      <View row gap="sm" align="center">
                        <Text variant="caption" weight="bold">{formatCurrency(prod.price * qty)}</Text>
                        <TouchableOpacity onPress={() => {
                          setOrderItems(prev => {
                            const copy = { ...prev };
                            if (copy[id] <= 1) delete copy[id];
                            else copy[id] -= 1;
                            return copy;
                          });
                        }}>
                          <Text variant="caption" color="error" weight="bold">Remove</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </Card>
            )}
          </View>

          {/* Delivery Address and Notes */}
          <Input
            label="Delivery Address (Optional)"
            placeholder="e.g. 142 Gwigwi Mrwebi St, Newtown"
            value={orderAddress}
            onChangeText={setOrderAddress}
          />

          <Input
            label="Order Notes (Optional)"
            placeholder="e.g. Leave with security guard at front gate"
            value={orderNotes}
            onChangeText={setOrderNotes}
          />

          {/* Prepaid Checkbox */}
          <View row align="center" justify="space-between" paddingY="sm" style={{ borderBottomWidth: 1, borderBottomColor: theme.border }}>
            <View>
              <Text variant="bodySm" weight="bold">Prepaid</Text>
              <Text variant="caption" color="textSecondary">Mark order as paid immediately</Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setOrderPrepaid(!orderPrepaid)}
              style={{
                width: 44,
                height: 24,
                borderRadius: Radius.full,
                backgroundColor: orderPrepaid ? theme.success : theme.border,
                padding: 2,
                justifyContent: orderPrepaid ? "flex-end" : "flex-start",
                flexDirection: "row",
              }}
            >
              <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: "white" }} />
            </TouchableOpacity>
          </View>

          {/* Payment Method (conditional on Prepaid) */}
          {orderPrepaid && (
            <View gap="xs">
              <Text variant="bodySm" weight="bold">Payment Method</Text>
              <View row gap="xs">
                {(["cash", "card", "eft"] as const).map((method) => (
                  <TouchableOpacity
                    key={method}
                    activeOpacity={0.8}
                    onPress={() => setOrderPaymentMethod(method)}
                    style={{
                      flex: 1,
                      paddingVertical: Spacing.sm,
                      borderRadius: Radius.lg,
                      borderWidth: orderPaymentMethod === method ? 1.5 : 1,
                      borderColor: orderPaymentMethod === method ? theme.primary : theme.border,
                      backgroundColor: orderPaymentMethod === method ? theme.primaryLight : theme.panel,
                      alignItems: "center",
                    }}
                  >
                    <Text variant="caption" weight="bold" style={{ textTransform: "uppercase" }}>
                      {method}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* Create External Order Button */}
          <Button
            variant="solid"
            color="primary"
            size="lg"
            label="Create External Order"
            loading={isSubmitting}
            onPress={handleCreateExternalOrder}
            style={{ borderRadius: Radius.xl, marginTop: Spacing.md }}
          />
        </ScrollView>
      </BottomSheet>

      {/* =======================================================
          K. BottomSheet Overlay: Retail Order Details & Progress
          ======================================================= */}
      <BottomSheet
        isOpen={isOrderDetailModalOpen}
        onClose={() => {
          setIsOrderDetailModalOpen(false);
          setSelectedOrder(null);
        }}
        snapPoints={["65%", "90%"]}
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.md, paddingBottom: Spacing.xl }}>
          {selectedOrder && (
            <>
              {/* Header */}
              <View row align="center" justify="space-between" style={{ borderBottomWidth: 1, borderBottomColor: theme.border, paddingBottom: Spacing.sm }}>
                <View>
                  <View row align="center" gap="xs">
                    <Text variant="body" weight="bold">Order #{selectedOrder._id.substring(0, 6)}</Text>
                    {(() => {
                      const channel = getChannelConfig(selectedOrder.orderSource);
                      return (
                        <View row align="center" gap="xs" rounded="full" paddingX="sm" paddingY="xs" style={{ backgroundColor: channel.bgColor }}>
                          {channel.icon}
                          <Text variant="caption" weight="bold" style={{ fontSize: 9, color: channel.textColor }}>
                            {channel.label}
                          </Text>
                        </View>
                      );
                    })()}
                  </View>
                </View>
                <TouchableOpacity 
                  activeOpacity={0.7}
                  onPress={() => setIsOrderDetailModalOpen(false)}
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

              {/* Progress Timeline */}
              <View style={{ paddingVertical: Spacing.sm }}>
                <Text variant="caption" weight="bold" color="textMuted" style={{ marginBottom: Spacing.sm }}>FULFILLMENT STATUS</Text>
                
                {/* Visual progress timeline track */}
                <View row align="center" justify="space-between" style={{ paddingHorizontal: Spacing.lg, position: "relative" }}>
                  {/* Timeline connectors behind nodes */}
                  <View 
                    style={{ 
                      position: "absolute", 
                      left: "10%", 
                      right: "10%", 
                      top: 10, 
                      height: 3, 
                      backgroundColor: theme.border,
                      zIndex: 1 
                    }} 
                  />
                  {/* Colored progress highlight */}
                  <View 
                    style={{ 
                      position: "absolute", 
                      left: "10%", 
                      width: selectedOrder.fulfillmentStatus === "pending" ? "0%" 
                        : selectedOrder.fulfillmentStatus === "preparing" ? "33%" 
                        : selectedOrder.fulfillmentStatus === "ready" || selectedOrder.fulfillmentStatus === "shipped" ? "66%" 
                        : "80%", 
                      top: 10, 
                      height: 3, 
                      backgroundColor: theme.primary,
                      zIndex: 2 
                    }} 
                  />

                  {/* Nodes */}
                  {([
                    { key: "pending", label: "Pending" },
                    { key: "preparing", label: "Packing" },
                    { key: "ready", label: "Ready" },
                    { key: "completed", label: "Delivered" }
                  ] as const).map((step, idx) => {
                    const states = ["pending", "preparing", "ready", "completed"];
                    const currentIdx = states.indexOf(selectedOrder.fulfillmentStatus || "pending");
                    const stepIdx = states.indexOf(step.key);
                    const isPassed = stepIdx <= currentIdx;
                    const isCurrent = selectedOrder.fulfillmentStatus === step.key || 
                      (step.key === "ready" && selectedOrder.fulfillmentStatus === "shipped");

                    return (
                      <View key={step.key} align="center" style={{ zIndex: 3, width: 60 }}>
                        <View 
                          centered
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 11,
                            backgroundColor: isPassed ? theme.primary : theme.panel,
                            borderWidth: 2,
                            borderColor: isCurrent ? theme.primary : (isPassed ? theme.primary : theme.border),
                            shadowColor: isCurrent ? theme.primary : "transparent",
                            shadowOpacity: isCurrent ? 0.4 : 0,
                            shadowRadius: 4,
                          }}
                        >
                          {isPassed && !isCurrent ? (
                            <CheckCircle2 size={12} color="white" />
                          ) : (
                            <View 
                              style={{ 
                                width: 6, 
                                height: 6, 
                                borderRadius: 3, 
                                backgroundColor: isCurrent ? "white" : theme.textMuted 
                              }} 
                            />
                          )}
                        </View>
                        <Text 
                          variant="caption" 
                          weight="bold" 
                          style={{ 
                            fontSize: 9, 
                            marginTop: 4, 
                            color: isCurrent ? theme.primary : (isPassed ? theme.text : theme.textMuted) 
                          }}
                        >
                          {step.label}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>

              {/* Order Info Card */}
              <Card border bg="panel" style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.xs }}>
                <View row justify="space-between" align="center">
                  <Text variant="caption" weight="bold" color="textSecondary">CUSTOMER DETAILS</Text>
                  {/* Paid / Unpaid badges */}
                  <View 
                    rounded="full" 
                    paddingX="sm" 
                    paddingY="xs" 
                    style={{ backgroundColor: selectedOrder.status === "paid" ? theme.successLight : theme.warningLight }}
                  >
                    <Text variant="caption" weight="bold" style={{ fontSize: 8, color: selectedOrder.status === "paid" ? theme.successText : theme.warningText }}>
                      {selectedOrder.status === "paid" ? "PAID" : "UNPAID (COD)"}
                    </Text>
                  </View>
                </View>
                <View row align="center" gap="xs" style={{ marginVertical: 2 }}>
                  <User size={14} color={theme.text} />
                  <Text variant="bodySm" weight="bold">
                    {selectedOrder.customerName || selectedOrder.guestName || "Anonymous Customer"}
                  </Text>
                </View>
                {selectedOrder.customerPhone && (
                  <View row align="center" gap="xs" style={{ marginVertical: 2 }}>
                    <Phone size={10} color={theme.textSecondary} />
                    <Text variant="caption" color="textSecondary">{selectedOrder.customerPhone}</Text>
                  </View>
                )}
                {selectedOrder.deliveryAddress && (
                  <View row align="center" gap="xs" style={{ marginVertical: 2 }}>
                    <MapPin size={10} color={theme.textSecondary} />
                    <Text variant="caption" color="textSecondary">Address: {selectedOrder.deliveryAddress}</Text>
                  </View>
                )}
                {selectedOrder.notes && (
                  <View row align="center" gap="xs" style={{ marginVertical: 2 }}>
                    <FileText size={10} color={theme.warning} />
                    <Text variant="caption" color="warningText" weight="medium">Note: {selectedOrder.notes}</Text>
                  </View>
                )}
              </Card>

              {/* Items Breakdown */}
              <View gap="xs">
                <Text variant="caption" weight="bold" color="textMuted">ORDERED ITEMS</Text>
                <Card border style={{ padding: Spacing.md, borderColor: theme.border, gap: Spacing.sm }}>
                  {selectedOrder.items.map((item: any, idx: number) => (
                    <View key={idx} row justify="space-between" align="center">
                      <View>
                        <Text variant="bodySm" weight="bold">{item.qty}x {item.name}</Text>
                        <Text variant="caption" color="textSecondary">{formatCurrency(item.price)} each</Text>
                      </View>
                      <Text variant="bodySm" weight="bold">{formatCurrency(item.price * item.qty)}</Text>
                    </View>
                  ))}
                  
                  <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />

                  {/* Summary block */}
                  <View row justify="space-between" align="center">
                    <Text variant="caption" color="textSecondary">Subtotal</Text>
                    <Text variant="caption" color="textSecondary" weight="medium">{formatCurrency(selectedOrder.subtotal)}</Text>
                  </View>
                  {selectedOrder.discount > 0 && (
                    <View row justify="space-between" align="center">
                      <Text variant="caption" color="error">Discount</Text>
                      <Text variant="caption" color="error" weight="bold">-{formatCurrency(selectedOrder.discount)}</Text>
                    </View>
                  )}
                  <View row justify="space-between" align="center">
                    <Text variant="body" weight="bold">Total Amount</Text>
                    <Text variant="body" weight="bold" color="primaryText">{formatCurrency(selectedOrder.total)}</Text>
                  </View>
                </Card>
              </View>

              {/* Workflow Actions */}
              <View gap="sm" style={{ marginTop: Spacing.md }}>
                {selectedOrder.fulfillmentStatus === "pending" && (
                  <Button 
                    variant="solid"
                    color="primary"
                    size="lg"
                    iconLeft={<Play size={18} color="white" />}
                    label="Accept & Start Packing"
                    loading={isSubmitting}
                    onPress={() => handleFulfillmentTransition("preparing")}
                    style={{ borderRadius: Radius.xl }}
                  />
                )}

                {selectedOrder.fulfillmentStatus === "preparing" && (
                  <Button 
                    variant="solid"
                    color="primary"
                    size="lg"
                    iconLeft={<CheckCircle2 size={18} color="white" />}
                    label="Mark as Ready for Pickup / Courier"
                    loading={isSubmitting}
                    onPress={() => handleFulfillmentTransition("ready")}
                    style={{ borderRadius: Radius.xl }}
                  />
                )}

                {(selectedOrder.fulfillmentStatus === "ready" || selectedOrder.fulfillmentStatus === "shipped") && (
                  <>
                    {selectedOrder.status !== "paid" ? (
                      <>
                        <Button 
                          variant="solid"
                          color="success"
                          size="lg"
                          iconLeft={<ShoppingCart size={18} color="white" />}
                          label="Mark as Paid & Complete"
                          loading={isSubmitting}
                          onPress={async () => {
                            setIsSubmitting(true);
                            try {
                              if (!isOnline) {
                                showToast("Cannot check out retail orders offline yet", "error");
                                return;
                              }

                              await updateFulfillmentStatus({
                                organisationId: activeOrgId as any,
                                orderId: selectedOrder._id,
                                fulfillmentStatus: "completed",
                              });

                              setGenericCheckoutCart(selectedOrder.items.map((item: any) => ({
                                product: {
                                  _id: item.productId || "",
                                  name: item.name,
                                  price: item.price,
                                },
                                qty: item.qty,
                                selectedAddons: item.selectedAddons || [],
                                pricePaid: item.price
                              })));
                              setGenericCheckoutTotal(selectedOrder.total);
                              setGenericCheckoutCustomerId(selectedOrder.customerId || undefined);
                              setGenericCheckoutOrderId(selectedOrder._id);
                              setGenericCheckoutStep(3);

                              setGenericOnCompleteCallback(() => {
                                showToast("Order paid & completed successfully! 📦", "success");
                              });

                              setIsOrderDetailModalOpen(false);
                              setSelectedOrder(null);
                              setGenericCheckoutOpen(true);
                            } catch (e: any) {
                              showToast(e.message || "Failed to update order", "error");
                            } finally {
                              setIsSubmitting(false);
                            }
                          }}
                          style={{ borderRadius: Radius.xl }}
                        />

                        <Button 
                          variant="soft"
                          color="success"
                          size="lg"
                          iconLeft={<PackageCheck size={18} color={theme.successText} />}
                          label="Complete without Payment"
                          loading={isSubmitting}
                          onPress={() => handleFulfillmentTransition("completed")}
                          style={{ borderRadius: Radius.xl }}
                        />
                      </>
                    ) : (
                      <Button 
                        variant="solid"
                        color="success"
                        size="lg"
                        iconLeft={<PackageCheck size={18} color="white" />}
                        label="Mark Delivered & Complete Order"
                        loading={isSubmitting}
                        onPress={() => handleFulfillmentTransition("completed")}
                        style={{ borderRadius: Radius.xl }}
                      />
                    )}
                  </>
                )}

                {/* WhatsApp Alert Deep-link */}
                {selectedOrder.customerPhone && (
                  <Button 
                    variant="soft"
                    color="success"
                    size="lg"
                    iconLeft={<MessageSquare size={18} color={theme.successText} />}
                    label="Send WhatsApp Status Alert"
                    onPress={handleSendWhatsAppAlert}
                    style={{ borderRadius: Radius.xl }}
                  />
                )}

                {selectedOrder.fulfillmentStatus !== "completed" && selectedOrder.fulfillmentStatus !== "cancelled" && (
                  <Button 
                    variant="soft"
                    color="error"
                    size="lg"
                    label="Cancel Order"
                    loading={isSubmitting}
                    onPress={() => handleFulfillmentTransition("cancelled")}
                    style={{ borderRadius: Radius.xl }}
                  />
                )}
              </View>
            </>
          )}
        </ScrollView>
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
