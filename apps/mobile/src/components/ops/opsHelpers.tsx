import React from "react";
import { MessageSquare, ShoppingCart, Package, Hash, ShoppingBag } from "lucide-react-native";

export const isSameDay = (timeMs: number, targetDate: Date) => {
  const bookingDate = new Date(timeMs);
  return (
    bookingDate.getDate() === targetDate.getDate() &&
    bookingDate.getMonth() === targetDate.getMonth() &&
    bookingDate.getFullYear() === targetDate.getFullYear()
  );
};

export const getChannelConfig = (source: string, isDark: boolean, customChannels?: string[]) => {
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
      if (customChannels?.includes(source)) {
        return {
          label: source.charAt(0).toUpperCase() + source.slice(1),
          color: "#8B5CF6",
          bgColor: isDark ? "#4C1D95" : "#EDE9FE",
          textColor: isDark ? "#C4B5FD" : "#6D28D9",
          icon: <Hash size={10} color={isDark ? "#C4B5FD" : "#6D28D9"} />,
        };
      }
      return {
        label: "POS Store",
        color: "#6B7280",
        bgColor: isDark ? "#374151" : "#F3F4F6",
        textColor: isDark ? "#D1D5DB" : "#374151",
        icon: <ShoppingBag size={10} color={isDark ? "#D1D5DB" : "#374151"} />,
      };
  }
};

export const getOrderAge = (localCreatedAt: number) => {
  const diff = Date.now() - localCreatedAt;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
};
