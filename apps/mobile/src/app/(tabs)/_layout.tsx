import { Tabs } from "expo-router";
import { Package, Clock, Calendar, Car, Soup, Store, Users, Coins } from "lucide-react-native";
import { Platform, View, Text } from "react-native";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { useBottomSheetContext } from "@/context/BottomSheetContext";
import { BottomTabBar } from "@react-navigation/bottom-tabs";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";

function AnimatedTabBar(props: any) {
  const tabHeight = Platform.OS === "ios" ? 88 : 64;
  return (
    <View style={{ height: tabHeight, overflow: "visible", backgroundColor: "#080C14" }}>
      <BottomTabBar {...props} />
    </View>
  );
}

export default function TabsLayout() {
  const theme = useThemeColors();
  const { activeOrg } = useOrganization();

  const businessType = activeOrg?.businessType || "car wash";

  let operationsTitle = "Operations";
  let OperationsIcon: any = Store;

  if (businessType === "salon") {
    operationsTitle = "Bookings";
    OperationsIcon = Calendar;
  } else if (businessType === "car wash") {
    operationsTitle = "Queue";
    OperationsIcon = Car;
  } else if (businessType === "restaurant") {
    operationsTitle = "Tables";
    OperationsIcon = Soup;
  } else if (businessType === "retail") {
    operationsTitle = "Orders";
    OperationsIcon = Store;
  }

  return (
    <Tabs
      tabBar={(props) => <AnimatedTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#00B4F0",   // Bright neon sky cyan for active focus
        tabBarInactiveTintColor: "#64748B", // Sleek cool slate gray for inactive items
        tabBarStyle: {
          backgroundColor: "#080C14",       // Premium sleek dark anchor bar
          borderTopColor: "#111827",
          borderTopWidth: 1,
          height: Platform.OS === "ios" ? 88 : 64,
          paddingBottom: Platform.OS === "ios" ? 30 : 10,
          paddingTop: 4,
          elevation: 12,
          shadowColor: "#000000",
          shadowOpacity: 0.25,
          shadowOffset: { width: 0, height: -4 },
          shadowRadius: 8,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "700",
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="catalog"
        options={{
          title: "Inventory",
          tabBarIcon: ({ color }) => (
            <Package
              size={20}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: "Customers",
          tabBarIcon: ({ color }) => (
            <Users
              size={20}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="operations"
        options={{
          title: operationsTitle,
          tabBarLabel: () => null, // Hide default label so it doesn't render below
          tabBarIcon: ({ focused }) => (
            <View style={{
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: focused ? "#00B4F0" : "#1E293B",
              width: 54,
              height: 54,
              borderRadius: 27,
              borderWidth: 2,
              borderColor: focused ? "#00B4F0" : "#334155",
              shadowColor: "#00B4F0",
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: focused ? 0.4 : 0.1,
              shadowRadius: 6,
              elevation: 6,
              marginTop: Platform.OS === "ios" ? 22 : 26,
              gap: 2
            }}>
              <OperationsIcon
                size={16}
                color={focused ? "#FFFFFF" : "#94A3B8"}
              />
              <Text style={{
                fontSize: 8,
                fontWeight: "800",
                color: focused ? "#FFFFFF" : "#94A3B8",
                textTransform: "uppercase"
              }}>
                {operationsTitle}
              </Text>
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "History",
          tabBarIcon: ({ color }) => (
            <Clock
              size={20}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="expenses"
        options={{
          title: "Expenses",
          tabBarIcon: ({ color }) => (
            <Coins
              size={20}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="pos"
        options={{
          href: null, // Hidden from navigation bar
        }}
      />
    </Tabs>
  );
}
