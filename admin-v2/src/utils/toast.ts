import { toast } from "sonner";

export { toast };

export interface ToastOptions {
  description?: string;
  duration?: number;
}

export const showSuccessToast = (message: string, options?: ToastOptions) =>
  toast.success(message, options);

export const showErrorToast = (message: string, options?: ToastOptions) =>
  toast.error(message, options);

export const showInfoToast = (message: string, options?: ToastOptions) =>
  toast.info(message, options);

export const showWarningToast = (message: string, options?: ToastOptions) =>
  toast.warning(message, options);
