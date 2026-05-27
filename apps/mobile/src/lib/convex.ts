import { ConvexReactClient } from "convex/react";

const convexUrl = process.env.EXPO_PUBLIC_CONVEX_URL;

if (!convexUrl) {
  console.warn("EXPO_PUBLIC_CONVEX_URL is not set. Falling back to local/default URL.");
}

export const convex = new ConvexReactClient(convexUrl || "https://nautical-toucan-411.eu-west-1.convex.cloud");
