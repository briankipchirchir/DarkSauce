import { useCallback, useEffect, useState } from "react";
import Icon from "./Icon.jsx";
import { money, fmtDate } from "../store.jsx";
import { api } from "../api.js";
import { usePrices } from "../payments.js";

// Must match the address in PaymentPage.jsx
const BTC_ADDRESS = "bc1qaaswqgm0dtr0rl0evxjy562n5dta3vz0n98eml";
const REQUIRED_CONF = 3;
const EXPLORER = "https://mempool.space";

const CLAIM_TABS = [
  { id: "PENDING", label: "Pending" },
  { id: "APPROVED", label: "Approved" },
  { id: "REJECTED", label: "Rejected" },
];

const ORDER_TABS = [
  { id: "PENDING", label: "To check" },
  { id: "ACTION_REQUIRED", label: "Waiting on customer" },
  { id: "REFUND_REQUESTED", label: "Refunds to send" },
  { id: "COMPLETED", label: "Delivered" },
  { id: "REFUNDED", label: "Refunded" },
];

const errText = (e, fallback) =>
  e?.status === 403 ? "You do not have access to this page." : (e?.message || fallback);

// Route: /admin   (the server only lets users with role ADMIN through; this page just shows what it returns)
export default function AdminPage() {
  const [section, setSection] = useState("orders");

  return (
    <section className="dx-page">
      <header className="dx-page-head">
        <div>
          <span className="dx-eyebrow">Admin</span>
          <h1>{section === "orders" ? "Orders" : "Payment claims"}</h1>
        </div>
      </header>

      <div className="dx-coins" role="tablist" aria-label="Admin sections">
        <button type="button" role="tab" aria-selected={section === "orders"} className={`dx-coin ${section === "orders" ? "on" : ""}`} onClick={() => setSection("orders")}>
          Orders
        </button>
        <button type="button" role="tab" aria-selected={section === "deposits"} className={`dx-coin ${section === "deposits" ? "on" : ""}`} onClick={() => setSection("deposits")}>
          Deposits
        </button>
      </div>

      {section === "orders" ? <Orders /> : <Deposits />}
    </section>
  );
}

/* ------------------------------------------------------------------ Orders */

function Orders() {
  const [tab, setTab] = useState("PENDING");
  const [orders, setOrders] = useState(null); // null = loading
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    setError("");
    setOrders(null);
    try {
      setOrders(await api(`/api/admin/orders?status=${tab}`));
    } catch (e) {
      setError(errText(e, "Could not load orders."));
      setOrders([]);
    }
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  const act = async (o, action, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(o.id);
    setError("");
    try {
      await api(`/api/admin/orders/${o.id}/${action}`, { method: "POST" });
      setOrders((list) => (list || []).filter((x) => x.id !== o.id));
    } catch (e) {
      setError(errText(e, "That did not work. Please try again."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="adm-bar">
        <div className="dx-coins" role="tablist" aria-label="Order status">
          {ORDER_TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`dx-coin ${tab === t.id ? "on" : ""}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <button className="dx-btn ghost" onClick={load} disabled={orders === null}>
          <Icon name="refresh" size={16} />Refresh
        </button>
      </div>

      {error && <p className="dx-msg bad" role="alert">{error}</p>}

      {orders === null ? (
        <p className="dx-muted">Loading…</p>
      ) : orders.length === 0 ? (
        !error && <p className="dx-empty">Nothing here.</p>
      ) : (
        <div className="adm-list">
          {orders.map((o) => (
            <article key={o.id} className="adm-claim">
              <div className="adm-top">
                <b>{o.reference}</b>
                <span className="dx-status">{o.status.replace("_", " ")}</span>
              </div>
              <p className="adm-meta">
                {o.email} · <b>{money(o.total)}</b> · {fmtDate(o.createdAt)}
              </p>
              <ul className="adm-items">
                {o.items.map((i, n) => (
                  <li key={n}>{i.name} × {i.qty} <span>{money(i.unitPrice * i.qty)}</span></li>
                ))}
              </ul>

              {o.status === "PENDING" && (
                <div className="adm-review">
                  <button className="dx-btn primary" onClick={() => act(o, "fulfill")} disabled={busy === o.id}>
                    <Icon name="check" size={16} />Available, deliver
                  </button>
                  <button
                    className="dx-btn ghost adm-reject"
                    onClick={() => act(o, "unavailable",
                      "Mark this product as NOT available? It will be set to sold out for everyone, and the customer will be asked to swap or get a refund.")}
                    disabled={busy === o.id}
                  >
                    <Icon name="close" size={16} />Not available
                  </button>
                </div>
              )}

              {o.status === "ACTION_REQUIRED" && (
                <p className="dx-muted">Waiting for the customer to choose a swap or a refund.</p>
              )}

              {o.status === "REFUND_REQUESTED" && (
                <>
                  <p className="adm-check warn">
                    Send <b>{money(o.total)}</b> worth of <b>{o.refundCoin}</b> to the address below. Check it carefully,
                    because a wrong address cannot be recovered.
                  </p>
                  <code className="adm-tx">{o.refundAddress}</code>
                  <div className="adm-review">
                    <button
                      className="dx-btn primary"
                      onClick={() => act(o, "refunded", "Confirm that you have sent this refund?")}
                      disabled={busy === o.id}
                    >
                      <Icon name="check" size={16} />Mark refund sent
                    </button>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- Deposits */

function Deposits() {
  const { prices } = usePrices();
  const [tab, setTab] = useState("PENDING");
  const [claims, setClaims] = useState(null); // null = loading
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);
  const [amounts, setAmounts] = useState({}); // claim id -> amount to credit (text)
  const [checks, setChecks] = useState({});   // claim id -> blockchain check result

  const load = useCallback(async () => {
    setError("");
    setClaims(null);
    try {
      setClaims(await api(`/api/admin/payments/claims?status=${tab}`));
    } catch (e) {
      setError(errText(e, "Could not load payments."));
      setClaims([]);
    }
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  const review = async (c, action) => {
    if (action === "reject" && !window.confirm("Reject this payment?")) return;
    const amt = Number(amounts[c.id] ?? c.amountUsd);
    if (action === "approve" && !(amt > 0 && amt <= 10000)) {
      setError("Enter an amount to credit between 0 and 10,000.");
      return;
    }
    setBusy(c.id);
    setError("");
    try {
      await api(`/api/admin/payments/claims/${c.id}/${action}`, {
        method: "POST",
        body: action === "approve" ? { amountUsd: amt } : undefined,
      });
      setClaims((list) => (list || []).filter((x) => x.id !== c.id));
    } catch (e) {
      setError(e.message || "That did not work. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  // Looks the transaction up on mempool.space and sums what it pays to our address.
  const check = async (c) => {
    setChecks((s) => ({ ...s, [c.id]: { loading: true } }));
    try {
      const [txRes, tipRes] = await Promise.all([
        fetch(`${EXPLORER}/api/tx/${c.txid}`),
        fetch(`${EXPLORER}/api/blocks/tip/height`),
      ]);
      if (txRes.status === 404 || txRes.status === 400) {
        setChecks((s) => ({ ...s, [c.id]: { found: false } }));
        return;
      }
      if (!txRes.ok || !tipRes.ok) throw new Error("lookup failed");
      const tx = await txRes.json();
      const tip = Number(await tipRes.text());
      const sats = (tx.vout || [])
        .filter((o) => o.scriptpubkey_address === BTC_ADDRESS)
        .reduce((sum, o) => sum + o.value, 0);
      const conf = tx.status?.confirmed ? tip - tx.status.block_height + 1 : 0;
      setChecks((s) => ({ ...s, [c.id]: { found: true, sats, conf } }));
    } catch {
      setChecks((s) => ({ ...s, [c.id]: { error: true } }));
    }
  };

  const renderCheck = (c) => {
    const r = checks[c.id];
    if (!r) return null;
    if (r.loading) return <p className="adm-check">Checking the blockchain…</p>;
    if (r.error) return <p className="adm-check bad">Could not reach mempool.space. Use the link above to check it yourself.</p>;
    if (!r.found) return <p className="adm-check bad">Transaction not found on the Bitcoin network. It may be fake or mistyped.</p>;
    if (r.sats === 0) return <p className="adm-check bad">This transaction does not pay your address.</p>;
    const btc = r.sats / 1e8;
    const usd = prices?.bitcoin ? btc * prices.bitcoin : null;
    const ok = r.conf >= REQUIRED_CONF;
    return (
      <p className={`adm-check ${ok ? "good" : "warn"}`}>
        Paid to your address: <b>{btc.toFixed(8)} BTC</b>
        {usd != null && <> (about {money(usd)} at the current rate)</>}.
        <br />
        Confirmations: <b>{r.conf}</b> of {REQUIRED_CONF} needed{r.conf === 0 ? " (not confirmed yet)" : ""}.
      </p>
    );
  };

  return (
    <>
      <div className="adm-bar">
        <div className="dx-coins" role="tablist" aria-label="Claim status">
          {CLAIM_TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`dx-coin ${tab === t.id ? "on" : ""}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <button className="dx-btn ghost" onClick={load} disabled={claims === null}>
          <Icon name="refresh" size={16} />Refresh
        </button>
      </div>

      {error && <p className="dx-msg bad" role="alert">{error}</p>}

      {claims === null ? (
        <p className="dx-muted">Loading…</p>
      ) : claims.length === 0 ? (
        !error && <p className="dx-empty">No {tab.toLowerCase()} payments.</p>
      ) : (
        <div className="adm-list">
          {claims.map((c) => (
            <article key={c.id} className="adm-claim">
              <div className="adm-top">
                <b>{c.email}</b>
                <span className="dx-status">{c.status}</span>
              </div>
              <p className="adm-meta">
                Claimed <b>{money(c.amountUsd)}</b> in {c.coin} · {new Date(c.createdAt).toLocaleString()}
              </p>
              <code className="adm-tx">{c.txid}</code>

              <div className="adm-actions">
                <a className="dx-btn ghost adm-sm" href={`${EXPLORER}/tx/${c.txid}`} target="_blank" rel="noopener noreferrer">
                  <Icon name="arrow" size={14} />View on mempool.space
                </a>
                <button className="dx-btn ghost adm-sm" onClick={() => check(c)} disabled={checks[c.id]?.loading}>
                  <Icon name="shield" size={14} />Check on blockchain
                </button>
              </div>

              {renderCheck(c)}

              {tab === "PENDING" && (
                <div className="adm-review">
                  <label className="adm-amt">
                    <span>Credit $</span>
                    <input
                      inputMode="decimal"
                      aria-label="Amount to credit in USD"
                      value={amounts[c.id] ?? String(c.amountUsd)}
                      onChange={(e) => setAmounts((s) => ({ ...s, [c.id]: e.target.value.replace(/[^\d.]/g, "") }))}
                    />
                  </label>
                  <button className="dx-btn primary" onClick={() => review(c, "approve")} disabled={busy === c.id}>
                    <Icon name="check" size={16} />Approve
                  </button>
                  <button className="dx-btn ghost adm-reject" onClick={() => review(c, "reject")} disabled={busy === c.id}>
                    <Icon name="close" size={16} />Reject
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}
