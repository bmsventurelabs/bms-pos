import { useWindowDimensions } from "react-native";

/**
 * Custom hook to detect if the device has a tablet-sized screen (width >= 768px).
 */
export function useIsTablet() {
  const { width } = useWindowDimensions();
  return width >= 768;
}
