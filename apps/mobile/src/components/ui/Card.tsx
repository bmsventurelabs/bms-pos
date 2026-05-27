import React from "react";
import { View, ViewProps } from "./View";
import { SpacingKey, RadiusKey } from "./theme";

export interface CardProps extends React.ComponentProps<typeof View> {
  // We can add card-specific props if needed
  glow?: boolean;
}

export const Card: React.FC<CardProps> = ({
  children,
  padding = "lg",
  rounded = "lg",
  bg = "surface",
  shadow = "sm",
  border = true,
  glow,
  style,
  ...rest
}) => {
  // If glow is enabled, apply a subtle color border mapped to primary theme
  const borderOverride = border === true && glow ? "primary" : undefined;

  return (
    <View
      card
      padding={padding}
      rounded={rounded}
      bg={bg}
      shadow={shadow}
      border={border}
      borderColor={borderOverride}
      style={style}
      {...rest}
    >
      {children}
    </View>
  );
};
