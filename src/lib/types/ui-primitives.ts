import type * as React from "react";
import type * as ToastPrimitives from "@radix-ui/react-toast";

export type ButtonVariant =
  | "default"
  | "destructive"
  | "outline"
  | "secondary"
  | "ghost"
  | "link";

export type ButtonSize = "default" | "sm" | "lg" | "icon";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  asChild?: boolean;
}

export interface WhatsAppShareButtonProps
  extends Omit<ButtonProps, "children" | "onClick"> {
  message: string;
  path?: string;
  label?: string;
  ariaLabel?: string;
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  onValueChange?: (value: string) => void;
}

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback:
    | React.ReactNode
    | ((error: Error, reset: () => void) => React.ReactNode);
  fallbackMessage?: string;
}

export interface SectionBoundaryProps {
  /** Names the section in the error message, e.g. "Power rankings". */
  label: string;
  children: React.ReactNode;
}

export interface ErrorBoundaryState {
  error: Error | null;
}

export interface TableViewportProps {
  children: React.ReactNode;
  ariaLabel: string;
  className?: string;
  viewportClassName?: string;
  scrollHint?: string;
}

export type ToastVariant = "default" | "destructive";

export interface ToastProps
  extends React.ComponentPropsWithoutRef<typeof ToastPrimitives.Root> {
  variant?: ToastVariant;
}

export type ToastActionElement = React.ReactElement;

export type ToasterToast = Omit<ToastProps, "title"> & {
  id: string;
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: ToastActionElement;
};

export type ToastInput = Omit<ToasterToast, "id"> & { id?: string };

export interface ToastState {
  toasts: ToasterToast[];
}

export type ToastAction =
  | { type: "ADD_TOAST"; toast: ToasterToast }
  | { type: "UPDATE_TOAST"; toast: Partial<ToasterToast> & { id: string } }
  | { type: "DISMISS_TOAST"; toastId?: string }
  | { type: "REMOVE_TOAST"; toastId?: string };
