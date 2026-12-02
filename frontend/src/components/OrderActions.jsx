import { useEffect, useState } from "react";
import Icon from "./Icon.jsx";
import { useStore, money } from "../store.jsx";
import { api } from "../api.js";
import { ACCEPTED_COINS } from "../data.js";

const diffText = (d) =>
  d > 0 ? `Pay ${money(d)} more` : d < 0 ? `${money(-d)} back to your balance` : "Same price";

// Shown at the top of the payment page when an order needs a decision from the customer.
export default function OrderActions() {
  const { state, refresh } = useStore();
  const [notice, setNotice] = useState("");

  const decide = state.orders.filter((o) => o.status === "ACTION_REQUIRED");
  const refunds = state.orders.filter((o) => o.status === "REFUND_REQUESTED");
  if (!decide.length && !refunds.length && !notice) return null;

  const done = (msg) => { setNotice(msg); refresh(); };

  return (
    <div className="dx-stack">
      {notice && <p className="dx-msg ok" role="status">{notice}</p>}

      {decide.map((o) => (
        <Decision key={o.uuid} order={o} balance={state.balance} onDone={done} />
      ))}

      {refunds.map((o) => (
        <div className="dx-panel" key={o.uuid}>
          <h2>Refund requested: {o.id}</h2>
          <p className="dx-muted">
            We will send {money(o.total)} in {o.refundCoin} to <b style={{ overflowWrap: "anywhere" }}>{o.refundAddress}</b>.
            This is done by hand, so it can take a little while.
          </p>
        </div>
      ))}
    </div>
  );
}

function Decision({ order, balance, onDone }) {
  const [alts, setAlts] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [wallet, setWallet] = useState(false);
  const [coin, setCoin] = useState(ACCEPTED_COINS[0]?.symbol || "BTC");
  const [address, setAddress] = useState("");

  useEffect(() => {
    let alive = true;
    api(`/api/orders/${order.uuid}/alternatives`)
      .then((d) => { if (alive) setAlts(d); })
      .catch(() => { if (alive) setAlts([]); });
    return () => { alive = false; };
  }, [order.uuid]);

  const run = async (path, body, okMsg) => {
    setBusy(true);
    setErr("");
    try {
      await api(`/api/orders/${order.uuid}/${path}`, { method: "POST", body });
      onDone(okMsg);
    } catch (e) {
      setErr(e?.message || "That did not work. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const swap = (a) => run("swap", { productId: a.id }, `Swapped to ${a.name}. We are confirming it now.`);
  const refundBalance = () => {
    if (window.confirm(`Refund ${money(order.total)} to your store balance?`)) {
      run("refund", { mode: "BALANCE" }, `${money(order.total)} was returned to your balance.`);
    }
  };
  const refundWallet = () => {
    if (!address.trim()) { setErr("Enter your wallet address."); return; }
    run("refund", { mode: "WALLET", coin, address: address.trim() }, "Refund requested. We will send it to your wallet.");
  };

  const name = order.items[0]?.name || "This product";

  return (
    <div className="dx-panel">
      <h2>{name} is no longer available</h2>
      <p className="dx-muted">
        Order {order.id}. You paid <b>{money(order.total)}</b>. Choose a similar product, or get your money back.
      </p>

      {err && <p className="dx-msg bad" role="alert">{err}</p>}

      <p className="pay-label" style={{ marginTop: 16 }}>Similar products in stock</p>
      {alts === null ? (
        <p className="dx-muted">Loading options…</p>
      ) : alts.length === 0 ? (
        <p className="dx-muted">No similar products are in stock right now. You can take a refund below.</p>
      ) : (
        <div className="oa-list">
          {alts.map((a) => {
            const d = Number(a.difference);
            const short = d > balance;
            return (
              <div className="oa-alt" key={a.id}>
                <div>
                  <b>{a.name}</b>
                  <small>{money(a.total)} · {diffText(d)}</small>
                  {short && <small className="oa-short">Add {money(d - balance)} to your balance below first.</small>}
                </div>
                <button className="dx-btn primary adm-sm" onClick={() => swap(a)} disabled={busy || short}>
                  Swap
                </button>
              </div>
            );
          })}
        </div>
      )}

      <p className="pay-label" style={{ marginTop: 18 }}>Or get a refund</p>
      <div className="dx-actions">
        <button className="dx-btn ghost" onClick={refundBalance} disabled={busy}>
          <Icon name="wallet" size={16} />Refund to my store balance
        </button>
        <button className="dx-btn ghost" onClick={() => setWallet((w) => !w)} disabled={busy}>
          <Icon name="coin" size={16} />Refund to my wallet
        </button>
      </div>

      {wallet && (
        <div className="dx-stack" style={{ marginTop: 12 }}>
          <div className="dx-field">
            <label htmlFor={`rc-${order.uuid}`}>Coin</label>
            <select id={`rc-${order.uuid}`} className="dx-input" value={coin} onChange={(e) => setCoin(e.target.value)}>
              {ACCEPTED_COINS.map((c) => <option key={c.symbol} value={c.symbol}>{c.symbol}</option>)}
            </select>
          </div>
          <div className="dx-field">
            <label htmlFor={`ra-${order.uuid}`}>Your wallet address</label>
            <input
              id={`ra-${order.uuid}`}
              className="dx-input"
              value={address}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => setAddress(e.target.value.replace(/\s/g, ""))}
            />
          </div>
          <p className="dx-warn">Double-check the address. Refunds sent to a wrong address cannot be recovered.</p>
          <button className="dx-btn primary" onClick={refundWallet} disabled={busy}>Request refund of {money(order.total)}</button>
        </div>
      )}
    </div>
  );
}
