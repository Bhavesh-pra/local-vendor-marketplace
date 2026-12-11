import { useState, useMemo, useCallback } from 'react';
import { CartContext } from './cartContext.js';

export function CartProvider({ children }) {
  const [cartId, setCartIdState] = useState(null);
  const [itemCount, setItemCountState] = useState(0);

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
