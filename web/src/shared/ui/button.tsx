import { Button as Primitive } from "@base-ui/react/button";
import type { ComponentProps } from "react";

type Props = Omit<ComponentProps<typeof Primitive>, "className"> & {
  variant?: "primary" | "outline" | "ghost";
  className?: string;
};

export function Button({ variant = "primary", className = "", ...props }: Props) {
  return (
    <Primitive
      className={`control ${variant === "outline" ? "outline-button" : variant} ${className}`}
      {...props}
    />
  );
}
