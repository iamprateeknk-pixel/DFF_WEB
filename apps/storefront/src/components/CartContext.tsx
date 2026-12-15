"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  INITIAL_CART,
  applyCouponCode,
  calculateCartTotals,
  setVariantQuantity,
  type CartLine,
  type CartState,
  type CartTotals,
} from "@/lib/cart-store";

const STORAGE_KEY = "dff_v3_cart_state_v1";

interface CartContextValue {
  cart: CartState;
  totals: CartTotals;
  drawerOpen: boolean;
  couponError: string | null;
  openDrawer: () => void;
  closeDrawer: () => void;
  updateQuantity: (line: Omit<CartLine, "quantity">, nextQty: number) => void;
  applyCoupon: (code: string) => void;
  clearCart: () => void;
  getVariantQty: (variantId: string) => number;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartState>(INITIAL_CART);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as CartState;
        if (parsed && Array.isArray(parsed.lines)) {
          setCart(parsed);
        }
      }
    } catch {
      // Ignore storage read errors in restricted browsers
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage write errors
    }
  }, [cart, hydrated]);

  const updateQuantity = useCallback(
    (line: Omit<CartLine, "quantity">, nextQty: number) => {
      setCart((prev) => setVariantQuantity(prev, line, nextQty));
      setCouponError(null);
    },
    [],
  );

  const applyCoupon = useCallback((code: string) => {
    setCart((prev) => {
      const result = applyCouponCode(prev, code);
      setCouponError(result.error);
      return result.next;
    });
  }, []);

  const clearCart = useCallback(() => {
    setCart(INITIAL_CART);
    setCouponError(null);
  }, []);

  const getVariantQty = useCallback(
    (variantId: string) => cart.lines.find((l) => l.variantId === variantId)?.quantity ?? 0,
    [cart.lines],
  );

  const totals = useMemo(() => calculateCartTotals(cart), [cart]);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      totals,
      drawerOpen,
      couponError,
      openDrawer: () => setDrawerOpen(true),
      closeDrawer: () => setDrawerOpen(false),
      updateQuantity,
      applyCoupon,
      clearCart,
      getVariantQty,
    }),
    [cart, totals, drawerOpen, couponError, updateQuantity, applyCoupon, clearCart, getVariantQty],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within CartProvider");
  }
  return ctx;
}
