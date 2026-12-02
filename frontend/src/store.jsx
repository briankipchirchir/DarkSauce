import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState } from "react";
import { PRODUCTS } from "./data.js";
import { api } from "./api.js";

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

export const money = (n) =>
  `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fmtDate = (t) =>
  new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

const round2 = (n) => Math.round(n * 100) / 100;

// Only the cart lives in the browser. Balance, orders, deposits and stock all come from the server.
const cartKey = (email) => `darksauce:cart:${email}`;

function loadCart(email) {
  try {
    localStorage.removeItem(`darksauce:data:${email}`); // old demo data (fake balance and orders)
    const raw = localStorage.getItem(cartKey(email));
    if (raw) return JSON.parse(raw);
  } catch {}
  return {};
}

const lines = (cart) =>
  Object.entries(cart)
    .map(([id, qty]) => {
      const p = PRODUCTS.find((x) => x.id === Number(id));
      return p ? { ...p, qty } : null;
    })
    .filter(Boolean);

const sum = (items) => round2(items.reduce((t, i) => t + i.price * i.qty, 0));

function reducer(cart, a) {
  switch (a.type) {
    case "add":
      return { ...cart, [a.id]: Math.min((cart[a.id] || 0) + 1, 99) };
    case "setQty": {
      const next = { ...cart };
      if (a.qty <= 0) delete next[a.id];
      else next[a.id] = Math.min(a.qty, 99);
      return next;
    }
    case "clear":
      return {};
    default:
      return cart;
  }
}

// Server order -> the shape the pages already use. status is the raw server status (PENDING, COMPLETED, ...).
const mapOrder = (o) => ({
  id: o.reference,
  uuid: o.id,
  date: o.createdAt,
  total: Number(o.total),
  status: o.status,
  refundCoin: o.refundCoin,
  refundAddress: o.refundAddress,
  items: (o.items || []).map((i) => ({ id: i.productId, name: i.name, price: Number(i.unitPrice), qty: i.qty })),
});

const mapDeposit = (c) => ({ id: c.id, coin: c.coin, amount: Number(c.amountUsd), date: c.createdAt });

export function StoreProvider({ user, children }) {
  const email = user.email;
  const [cart, dispatch] = useReducer(reducer, email, loadCart);
  const [server, setServer] = useState({
    balance: Number(user.balance) || 0,
    orders: [],
    deposits: [],
    stock: {},
  });

  useEffect(() => {
    try { localStorage.setItem(cartKey(email), JSON.stringify(cart)); } catch {}
  }, [cart, email]);

  const refresh = useCallback(async () => {
    try {
      const [me, orders, claims, stock] = await Promise.all([
        api("/api/me"),
        api("/api/orders"),
        api("/api/payments/claims"),
        api("/api/products/stock"),
      ]);
      setServer({
        balance: Number(me.balance),
        orders: orders.map(mapOrder),
        deposits: claims.filter((c) => c.status === "APPROVED").map(mapDeposit),
        stock: Object.fromEntries(stock.map((s) => [s.id, s.stock])),
      });
    } catch {
      /* keep what we already have */
    }
  }, []);

  // Load on start, then keep fresh so approvals and admin decisions show up without a reload.
  useEffect(() => {
    refresh();
    const tick = () => { if (document.visibilityState === "visible") refresh(); };
    const t = setInterval(tick, 30000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [refresh]);

  const value = useMemo(() => {
    const cartItems = lines(cart);
    const cartTotal = sum(cartItems);
    const cartCount = cartItems.reduce((n, i) => n + i.qty, 0);
    return {
      state: {
        profile: { email: user.email, username: user.displayName },
        balance: server.balance,
        cart,
        orders: server.orders,
        deposits: server.deposits,
      },
      cartItems, cartTotal, cartCount,
      stockOf: (id) => server.stock[id] ?? PRODUCTS.find((p) => p.id === id)?.stock ?? 0,
      refresh,
      add: (id) => dispatch({ type: "add", id }),
      setQty: (id, qty) => dispatch({ type: "setQty", id, qty }),
      // The browser can no longer credit a balance. Money is added only when an admin approves a payment.
      deposit: () => { console.warn("deposit() does nothing: balances are credited by the server after admin approval."); },
      // Places the order on the server. Resolves to the list of order references; throws ApiError on failure.
      checkout: async () => {
        if (!cartItems.length) return null;
        const res = await api("/api/orders", {
          method: "POST",
          body: { items: cartItems.map((i) => ({ productId: i.id, qty: i.qty })) },
        });
        dispatch({ type: "clear" });
        await refresh();
        return res.references;
      },
    };
  }, [cart, server, user.email, user.displayName, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
