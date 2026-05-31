import { Tabs } from "expo-router";
import { Calculator, Tag, Clock, Calendar, Car, Coffee, Store, Users } from "lucide-react-native";
import { Platform } from "react-native";
import { useThemeColors } from "@/components/ui/theme-provider";
import { Spacing } from "@/components/ui/theme";
import { useOrganization } from "@/context/OrganizationContext";
import { useBottomSheetContext } from "@/context/BottomSheetContext";
import { BottomTabBar } from "@react-navigation/bottom-tabs";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";

function AnimatedTabBar(props: any) {
  const { isAnySheetOpen } = useBottomSheetContext();

  const animatedStyle = useAnimatedStyle(() => {
    const tabHeight = Platform.OS === "ios" ? 88 : 64;
    return {
      height: withTiming(isAnySheetOpen ? 0 : tabHeight, {
        duration: 250,
      }),
      opacity: withTiming(isAnySheetOpen ? 0 : 1, {
        duration: 200,
      }),
      transform: [
        {
          translateY: withTiming(isAnySheetOpen ? tabHeight : 0, {
            duration: 250,
          }),
        },
      ],
    };
  });

  return (
    <Animated.View style={[animatedStyle, { overflow: "hidden", backgroundColor: "#080C14" }]}>
      <BottomTabBar {...props} />
    </Animated.View>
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
    OperationsIcon = Coffee;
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
          paddingTop: 10,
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
        name="index"
        options={{
          title: "POS",
          tabBarIcon: ({ color, size }) => (
            <Calculator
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
          tabBarIcon: ({ color, size }) => (
            <OperationsIcon
              size={20}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="catalog"
        options={{
          title: "Catalogue",
          tabBarIcon: ({ color, size }) => (
            <Tag
              size={20}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="customers"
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
        name="history"
        options={{
          title: "History",
          tabBarIcon: ({ color, size }) => (
            <Clock
              size={20}
              color={color}
            />
          ),
        }}
      />
    </Tabs>
  );
}
