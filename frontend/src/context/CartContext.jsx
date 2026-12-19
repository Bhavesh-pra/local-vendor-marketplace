import { useAuth } from '../hooks/useAuth.js';
import { readBasket } from '../lib/guestBasket.js';
import { useEffect, useState, useMemo, useCallback } from 'react';
import { CartContext } from './cartContext.js';

export function CartProvider({ children }) {
  const [cartId, setCartIdState] = useState(null);
  const [accountCount, setItemCountState] = useState(0);
  const { isAuthenticated } = useAuth();
  const [basket, setBasket] = useState(readBasket);
  const itemCount = isAuthenticated ? accountCount : basket.reduce((n, r) => n + r.quantity, 0);
  useEffect(() => {
    const refresh = () => setBasket(readBasket());
    window.addEventListener('basket-change', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('basket-change', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const setCartId = useCallback((id) => {
    setCartIdState(id ?? null);
  }, []);

  const setItemCount = useCallback((n) => {
    setItemCountState(typeof n === 'number' ? n : 0);
  }, []);

  const incrementCount = useCallback((n = 1) => {
    setItemCountState((prev) => prev + n);
  }, []);

  const resetCart = useCallback(() => {
    setCartIdState(null);
    setItemCountState(0);
  }, []);

  const value = useMemo(
    () => ({ cartId, itemCount, setCartId, setItemCount, incrementCount, resetCart }),
    [cartId, itemCount, setCartId, setItemCount, incrementCount, resetCart]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
