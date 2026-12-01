import { useCallback, useEffect, useState } from "react";
import Icon from "./Icon.jsx";
import { money } from "../store.jsx";
import { api } from "../api.js";
import { usePrices } from "../payments.js";

// Must match the address in PaymentPage.jsx
const BTC_ADDRESS = "bc1qaaswqgm0dtr0rl0evxjy562n5dta3vz0n98eml";
const REQUIRED_CONF = 3;
const EXPLORER = "https://mempool.space";
const TABS = [
  { id: "PENDING", label: "Pending" },
  { id: "APPROVED", label: "Approved" },
  { id: "REJECTED", label: "Rejected" },
];

// Route: /admin   (the server only lets users with role ADMIN through; this page just shows what it returns)
export default function AdminPage() {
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
      setError(e.status === 403 ? "You do not have access to this page." : (e.message || "Could not load payments."));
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
    <section className="dx-page">
      <header className="dx-page-head">
        <div>
          <span className="dx-eyebrow">Admin</span>
          <h1>Payment claims</h1>
        </div>
        <button className="dx-btn ghost" onClick={load} disabled={claims === null}>
          <Icon name="refresh" size={16} />Refresh
        </button>
      </header>

      <div className="dx-coins" role="tablist" aria-label="Claim status">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`dx-coin ${tab === t.id ? "on" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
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
                <a
                  className="dx-btn ghost adm-sm"
                  href={`${EXPLORER}/tx/${c.txid}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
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
    </section>
  );
}