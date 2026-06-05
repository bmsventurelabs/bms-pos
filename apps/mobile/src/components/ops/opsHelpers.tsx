import React from "react";
import * as Lucide from "lucide-react-native";

export const isSameDay = (timeMs: number, targetDate: Date) => {
  const bookingDate = new Date(timeMs);
  return (
    bookingDate.getDate() === targetDate.getDate() &&
    bookingDate.getMonth() === targetDate.getMonth() &&
    bookingDate.getFullYear() === targetDate.getFullYear()
  );
};

export const hexToRgba = (hex: string, alpha: number): string => {
  if (!hex || typeof hex !== "string" || !hex.startsWith("#")) {
    return `rgba(139, 92, 246, ${alpha})`; // Purple fallback
  }
  const cleanHex = hex.replace("#", "");
  const num = parseInt(cleanHex, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const getIconComponent = (iconName: string, color: string, size = 10) => {
  const mapping: Record<string, string> = {
    whatsapp: "MessageSquare",
    instagram: "Instagram",
    facebook: "Facebook",
    twitter: "Twitter",
    youtube: "Youtube",
    telegram: "Send",
    tiktok: "Music2",
    globe: "Globe",
    "shopping-cart": "ShoppingCart",
    phone: "Phone",
    mail: "Mail",
    hash: "Hash",
    "shopping-bag": "ShoppingBag",
  };

  const name = iconName.toLowerCase();
  let resolvedName = mapping[name] || iconName.charAt(0).toUpperCase() + iconName.slice(1);
  
  // Extra safety checks for Tiktok
  if (name === "tiktok" && !(Lucide as any)["Tiktok"]) {
    resolvedName = "Music2";
  }

  const IconComponent = (Lucide as any)[resolvedName] || Lucide.Hash;
  return <IconComponent size={size} color={color} />;
};

export const getChannelConfig = (
  source: string,
  isDark: boolean,
  customChannels?: any[],
  iconSize = 10
) => {
  const sourceName = typeof source === "string" ? source : "";

  // 1. Search in custom channels list
  const custom = customChannels?.find(
    (ch) =>
      typeof ch === "object" &&
      ch !== null &&
      ch.name &&
      ch.name.toLowerCase() === sourceName.toLowerCase()
  );

  if (custom) {
    const color = custom.color || "#8B5CF6";
    const iconName = custom.icon || "hash";
    return {
      label: custom.name,
      color: color,
      bgColor: isDark ? hexToRgba(color, 0.2) : hexToRgba(color, 0.1),
      textColor: color,
      icon: getIconComponent(iconName, color, iconSize),
    };
  }

  // 2. Default standard channel fallbacks
  switch (sourceName.toLowerCase()) {
    case "whatsapp":
      return {
        label: "WhatsApp",
        color: "#10B981",
        bgColor: isDark ? "#064E3B" : "#D1FAE5",
        textColor: isDark ? "#A7F3D0" : "#065F46",
        icon: getIconComponent("whatsapp", isDark ? "#A7F3D0" : "#065F46", iconSize),
      };
    case "ecommerce":
      return {
        label: "Online",
        color: "#6366F1",
        bgColor: isDark ? "#312E81" : "#E0E7FF",
        textColor: isDark ? "#C7D2FE" : "#3730A3",
        icon: getIconComponent("shopping-cart", isDark ? "#C7D2FE" : "#3730A3", iconSize),
      };
    case "marketplace":
      return {
        label: "Market",
        color: "#F59E0B",
        bgColor: isDark ? "#78350F" : "#FEF3C7",
        textColor: isDark ? "#FDE68A" : "#92400E",
        icon: getIconComponent("globe", isDark ? "#FDE68A" : "#92400E", iconSize),
      };
    case "pos":
      return {
        label: "POS Store",
        color: "#6B7280",
        bgColor: isDark ? "#374151" : "#F3F4F6",
        textColor: isDark ? "#D1D5DB" : "#374151",
        icon: getIconComponent("shopping-bag", isDark ? "#D1D5DB" : "#374151", iconSize),
      };
    default:
      // Check if sourceName exists as a simple string in customChannels (legacy custom string)
      const isCustomString = customChannels?.some(
        (ch) => typeof ch === "string" && ch.toLowerCase() === sourceName.toLowerCase()
      );
      return {
        label: sourceName ? sourceName.charAt(0).toUpperCase() + sourceName.slice(1) : "Custom",
        color: "#8B5CF6",
        bgColor: isDark ? "#4C1D95" : "#EDE9FE",
        textColor: isDark ? "#C4B5FD" : "#6D28D9",
        icon: getIconComponent("hash", isDark ? "#C4B5FD" : "#6D28D9", iconSize),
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

