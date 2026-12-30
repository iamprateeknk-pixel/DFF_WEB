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
import { getApiBaseUrl } from "@/lib/collections";

const STORAGE_KEY = "dff_v3_cart_state_v1";
const WISHLIST_KEY = "dff_v3_wishlist_v1";
export const CUSTOMER_SESSION_KEY = "dff_customer_session_v1";

interface CartContextValue {
  cart: CartState;
  totals: CartTotals;
  drawerOpen: boolean;
  couponError: string | null;
  wishlistVariantIds: string[];
  openDrawer: () => void;
  closeDrawer: () => void;
  updateQuantity: (line: Omit<CartLine, "quantity">, nextQty: number) => void;
  applyCoupon: (code: string) => void;
  clearCart: () => void;
  getVariantQty: (variantId: string) => number;
  toggleWishlist: (variantId: string) => void;
  isWishlisted: (variantId: string) => boolean;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartState>(INITIAL_CART);
  const [wishlistVariantIds, setWishlistVariantIds] = useState<string[]>([]);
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
      const savedWish = window.localStorage.getItem(WISHLIST_KEY);
      if (savedWish) {
        const parsedWish = JSON.parse(savedWish) as string[];
        if (Array.isArray(parsedWish)) {
          setWishlistVariantIds(parsedWish);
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

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlistVariantIds));
    } catch {
      // Ignore storage write errors
    }
  }, [wishlistVariantIds, hydrated]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as CartState;
          if (parsed && Array.isArray(parsed.lines)) setCart(parsed);
        } catch {
          // Ignore malformed storage payload
        }
      } else if (e.key === WISHLIST_KEY && e.newValue) {
        try {
          const parsedWish = JSON.parse(e.newValue) as string[];
          if (Array.isArray(parsedWish)) setWishlistVariantIds(parsedWish);
        } catch {
          // Ignore malformed storage payload
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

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

  const toggleWishlist = useCallback((variantId: string) => {
    setWishlistVariantIds((prev) =>
      prev.includes(variantId) ? prev.filter((id) => id !== variantId) : [...prev, variantId],
    );
    try {
      const rawSession = window.localStorage.getItem(CUSTOMER_SESSION_KEY);
      if (rawSession) {
        const parsed = JSON.parse(rawSession) as { token?: string };
        if (parsed.token) {
          void fetch(`${getApiBaseUrl()}/v1/account/wishlist`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-dff-customer-session": parsed.token,
            },
            body: JSON.stringify({ variant_id: variantId }),
          }).catch(() => undefined);
        }
      }
    } catch {
      // Ignore sync errors
    }
  }, []);

  const isWishlisted = useCallback(
    (variantId: string) => wishlistVariantIds.includes(variantId),
    [wishlistVariantIds],
  );

  const totals = useMemo(() => calculateCartTotals(cart), [cart]);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      totals,
      drawerOpen,
      couponError,
      wishlistVariantIds,
      openDrawer: () => setDrawerOpen(true),
      closeDrawer: () => setDrawerOpen(false),
      updateQuantity,
      applyCoupon,
      clearCart,
      getVariantQty,
      toggleWishlist,
      isWishlisted,
    }),
    [
      cart,
      totals,
      drawerOpen,
      couponError,
      wishlistVariantIds,
      updateQuantity,
      applyCoupon,
      clearCart,
      getVariantQty,
      toggleWishlist,
      isWishlisted,
    ],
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
