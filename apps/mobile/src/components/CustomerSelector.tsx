import React, { useState, useMemo } from "react";
import { StyleSheet, ScrollView, TouchableOpacity, ViewStyle } from "react-native";
import { Search, UserPlus, X, Phone, User } from "lucide-react-native";
import { View } from "./ui/View";
import { Text } from "./ui/Text";
import { Input } from "./ui/Input";
import { Avatar } from "./ui/Avatar";
import { Button } from "./ui/Button";
import { useOfflineQuery } from "@/hooks/useOfflineQuery";
import { useOfflineMutation } from "@/hooks/useOfflineMutation";
import { useConnection } from "@/context/ConnectionContext";
import { useSync } from "@/context/SyncContext";
import { useOrganization } from "@/context/OrganizationContext";
import { useToast } from "./ui/Toast";
import { setCachedData } from "@/lib/storage";
import { api } from "../../../../convex/_generated/api";
import { Spacing, Radius } from "./ui/theme";
import { useThemeColors } from "./ui/theme-provider";
import { formatPhoneNumber } from "@/lib/formatters";
import { RegisterCustomerModal } from "./RegisterCustomerModal";

export interface Customer {
  _id: string;
  name: string;
  phone?: string;
  email?: string;
  imageUrl?: string;
  imageSignedUrl?: string;
}

interface CustomerSelectorProps {
  selectedCustomerId?: string;
  onSelect: (customer: Customer | undefined) => void;
  placeholder?: string;
  style?: ViewStyle;
}

export const CustomerSelector: React.FC<CustomerSelectorProps> = ({
  selectedCustomerId,
  onSelect,
  placeholder = "Search customer by name or phone...",
  style,
}) => {
  const theme = useThemeColors();
  const { showToast } = useToast();
  const { isOnline } = useConnection();
  const { addOfflineOpToQueue } = useSync();
  const { activeOrgId } = useOrganization();

  const [searchQuery, setSearchQuery] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Load customer list using offline-first caching
  const { data: customerList } = useOfflineQuery<Customer[]>(
    api.customers.list,
    activeOrgId ? { organisationId: activeOrgId as any } : "skip" as any,
    `cache:customers:${activeOrgId}`
  );

  // Offline-mutation support for customer creation inside selector
  const { mutate: createCustomer } = useOfflineMutation(api.customers.create, {
    offlineOp: { type: "customer_create", mutationName: "api.customers.create" },
    onOfflineQueue: async (args) => {
      const currentCustomers = customerList || [];
      const localCustomer = {
        _id: args.tempCustomerId || `offline_cust_${Date.now()}`,
        name: args.name,
        phone: args.phone,
        email: args.email,
      } as unknown as Customer;
      await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);
    },
  });

  const selectedCustomer = useMemo(() => {
    if (!selectedCustomerId || !customerList) return undefined;
    return customerList.find((c) => c._id === selectedCustomerId);
  }, [selectedCustomerId, customerList]);

  const filteredCustomers = useMemo(() => {
    if (!searchQuery.trim() || !customerList) return customerList || [];
    const query = searchQuery.toLowerCase();
    return customerList.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        (c.phone && c.phone.includes(query))
    );
  }, [searchQuery, customerList]);

  const handleRegisterCustomer = async (nameVal: string, phoneClean: string | undefined) => {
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
          name: nameVal,
          phone: phoneClean,
        } as Customer;

        await setCachedData(`cache:customers:${activeOrgId}`, [...currentCustomers, localCustomer]);

        showToast(`Customer registered locally (offline) 👥`, "success");
        onSelect(localCustomer);
        setAddModalOpen(false);
        return;
      }

      const res = await createCustomer(payload);
      if (res !== "queued_offline" && typeof res === "string") {
        showToast(`Customer registered successfully`, "success");
        const newCust = {
          _id: res,
          name: nameVal,
          phone: phoneClean,
        };
        onSelect(newCust);
      }
      setAddModalOpen(false);
    } catch (err: any) {
      showToast(err.message || "Failed to register customer", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, style]}>
      {selectedCustomer ? (
        // Premium Card showing selected customer
        <View
          row
          align="center"
          justify="space-between"
          padding="md"
          rounded="xl"
          style={{
            backgroundColor: theme.panel,
            borderWidth: 1,
            borderColor: theme.border,
          }}
        >
          <View row align="center" gap="sm" style={{ flex: 1 }}>
            <Avatar name={selectedCustomer.name} size="sm" />
            <View style={{ flex: 1 }}>
              <Text variant="bodySm" weight="bold">
                {selectedCustomer.name}
              </Text>
              {selectedCustomer.phone && (
                <View row align="center" gap="xs">
                  <Phone size={10} color={theme.textMuted} />
                  <Text variant="caption" color="textSecondary">
                    {formatPhoneNumber(selectedCustomer.phone)}
                  </Text>
                </View>
              )}
            </View>
          </View>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => {
              onSelect(undefined);
              setSearchQuery("");
            }}
            style={[
              styles.clearBtn,
              {
                backgroundColor: theme.background,
                borderColor: theme.border,
              },
            ]}
          >
            <X size={14} color={theme.text} />
          </TouchableOpacity>
        </View>
      ) : (
        // Search & Register Input Area
        <View style={{ position: "relative", zIndex: 10 }}>
          <View row gap="sm" align="center">
            <View style={{ flex: 1 }}>
              <Input
                placeholder={placeholder}
                value={searchQuery}
                onChangeText={(val) => {
                  setSearchQuery(val);
                  setIsFocused(true);
                }}
                onFocus={() => setIsFocused(true)}
                iconLeft={<Search size={16} color={theme.textMuted} />}
              />
            </View>
            <Button
              variant="outline"
              size="md"
              iconLeft={<UserPlus size={16} color={theme.primary} />}
              onPress={() => setAddModalOpen(true)}
              style={{
                borderRadius: Radius.xl,
                borderColor: theme.border,
                height: 44,
              }}
            />
          </View>

          {/* Suggestion Dropdown Panel */}
          {isFocused && (searchQuery.trim().length > 0 || isFocused) && (
            <View
              style={[
                styles.dropdown,
                {
                  backgroundColor: theme.background,
                  borderColor: theme.border,
                  shadowColor: "#000",
                },
              ]}
            >
              <ScrollView
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                style={{ maxHeight: 200 }}
              >
                {filteredCustomers.length === 0 ? (
                  <View padding="md" centered>
                    <Text variant="caption" color="textMuted">
                      No matching customers found
                    </Text>
                  </View>
                ) : (
                  filteredCustomers.slice(0, 8).map((customer, index) => {
                    const isLast = index === Math.min(filteredCustomers.length, 8) - 1;
                    return (
                      <TouchableOpacity
                        key={customer._id}
                        activeOpacity={0.7}
                        onPress={() => {
                          onSelect(customer);
                          setIsFocused(false);
                          setSearchQuery("");
                        }}
                        style={[
                          styles.dropdownItem,
                          {
                            borderBottomWidth: isLast ? 0 : 1,
                            borderBottomColor: theme.border,
                          },
                        ]}
                      >
                        <View row align="center" gap="sm">
                          <Avatar name={customer.name} size="sm" />
                          <View>
                            <Text variant="bodySm" weight="bold">
                              {customer.name}
                            </Text>
                            {customer.phone && (
                              <Text variant="caption" color="textSecondary">
                                {formatPhoneNumber(customer.phone)}
                              </Text>
                            )}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
              {/* Close Suggestion Header */}
              <View
                row
                justify="flex-end"
                paddingX="md"
                paddingY="xs"
                style={{ borderTopWidth: 1, borderTopColor: theme.border }}
              >
                <TouchableOpacity onPress={() => setIsFocused(false)}>
                  <Text variant="caption" color="primary" weight="bold">
                    Close Suggestions
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}

      {/* Instant quick registration Overlay Modal */}
      <RegisterCustomerModal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onSubmit={handleRegisterCustomer}
        isSubmitting={isSubmitting}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: "100%",
  },
  clearBtn: {
    width: 28,
    height: 28,
    borderRadius: Radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  dropdown: {
    position: "absolute",
    top: 48,
    left: 0,
    right: 0,
    borderRadius: Radius.lg,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 5,
    zIndex: 999,
  },
  dropdownItem: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
});
