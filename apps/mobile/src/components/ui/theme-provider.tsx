import React, { createContext, useContext, useState, useEffect } from "react";
import { useColorScheme as rnUseColorScheme, Appearance } from "react-native";
import { Colors, ThemeColors } from "./theme";

type ColorScheme = "light" | "dark";

interface ThemeContextType {
  colorScheme: ColorScheme;
  theme: ThemeColors;
  isDark: boolean;
  toggleColorScheme: () => void;
  setColorScheme: (scheme: ColorScheme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme: ColorScheme = rnUseColorScheme() === "dark" ? "dark" : "light";
  const [colorScheme, setSchemeState] = useState<ColorScheme>(systemScheme);

  // Sync with system theme updates
  useEffect(() => {
    const subscription = Appearance.addChangeListener(({ colorScheme: newScheme }) => {
      if (newScheme === "light" || newScheme === "dark") {
        setSchemeState(newScheme);
      }
    });
    return () => subscription.remove();
  }, []);

  const toggleColorScheme = () => {
    setSchemeState((prev) => (prev === "light" ? "dark" : "light"));
  };

  const setColorScheme = (scheme: ColorScheme) => {
    setSchemeState(scheme);
  };

  const theme = Colors[colorScheme] as ThemeColors;
  const isDark = colorScheme === "dark";

  return (
    <ThemeContext.Provider value={{ colorScheme, theme, isDark, toggleColorScheme, setColorScheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};

export const useThemeColors = () => {
  const { theme } = useTheme();
  return theme;
};

