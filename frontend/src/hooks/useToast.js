import { useToastContext } from '../context/useToastContext.js';

/**
 * Convenience hook — subscribes to ToastContext.
 * Exposes: showToast, dismissToast.
 */
export function useToast() {
  const { showToast, dismissToast } = useToastContext();
  return { showToast, dismissToast };
}
