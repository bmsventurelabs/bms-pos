import React, { useState, useRef, useCallback } from "react";
import { StyleSheet } from "react-native";
import { View } from "@/components/ui/View";
import { useToast } from "@/components/ui/Toast";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOrganization } from "@/context/OrganizationContext";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";
import { CheckoutWizard } from "@/components/CheckoutWizard";
import { OpsHeader } from "@/components/ops/OpsHeader";
import { CarWashOps } from "@/components/ops/CarWashOps";
import type { CheckoutConfig } from "@/components/ops/CarWashOps";
import { SalonOps } from "@/components/ops/SalonOps";
import { RestaurantOps } from "@/components/ops/RestaurantOps";
import { RetailOps } from "@/components/ops/RetailOps";
import type { RetailOpsHandle } from "@/components/ops/RetailOps";

export default function OperationsScreen() {
  const insets = useSafeAreaInsets();
  const { activeOrg } = useOrganization();
  const { isOnline } = useConnection();
  const { triggerManualSync } = useSync();
  const { showToast } = useToast();

  const businessType = activeOrg?.businessType || "car wash";

  const carWashRef = useRef<{ openAddVehicle: () => void }>(null);
  const retailRef = useRef<RetailOpsHandle>(null);

  // Generic checkout state shared by car wash and salon
  const [genericCheckoutOpen, setGenericCheckoutOpen] = useState(false);
  const [genericCheckoutCart, setGenericCheckoutCart] = useState<any[]>([]);
  const [genericCheckoutTotal, setGenericCheckoutTotal] = useState(0);
  const [genericCheckoutCustomerId, setGenericCheckoutCustomerId] = useState<string | undefined>(undefined);
  const [genericCheckoutOrderId, setGenericCheckoutOrderId] = useState<string | undefined>(undefined);
  const [genericCheckoutStep, setGenericCheckoutStep] = useState<0 | 1 | 2 | 3>(0);
  const [genericOnCompleteCallback, setGenericOnCompleteCallback] = useState<(() => void) | null>(null);

  const handleCheckout = useCallback((config: CheckoutConfig) => {
    setGenericCheckoutCart(config.cart);
    setGenericCheckoutTotal(config.total);
    setGenericCheckoutCustomerId(config.customerId);
    setGenericCheckoutOrderId(config.orderId);
    setGenericCheckoutStep(config.step);
    setGenericOnCompleteCallback(() => config.onComplete);
    setGenericCheckoutOpen(true);
  }, []);

  const handleRefresh = useCallback(() => {
    triggerManualSync?.();
    showToast("Syncing operations board...", "success");
  }, [triggerManualSync, showToast]);

  return (
    <View flex bg="background" style={{ paddingTop: insets.top }}>
      <OpsHeader
        businessType={businessType}
        isOnline={isOnline}
        onRefresh={handleRefresh}
        onAddVehicle={businessType === "car wash" ? () => carWashRef.current?.openAddVehicle() : undefined}
        onNewOrder={businessType === "retail" ? () => retailRef.current?.openNewOrder() : undefined}
      />

      {businessType === "car wash" && <CarWashOps ref={carWashRef} onCheckout={handleCheckout} />}
      {businessType === "salon" && <SalonOps onCheckout={handleCheckout} />}
      {businessType === "restaurant" && <RestaurantOps />}
      {businessType === "retail" && <RetailOps ref={retailRef} />}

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
            if (genericOnCompleteCallback) genericOnCompleteCallback();
          }}
        />
      )}
    </View>
  );
}
