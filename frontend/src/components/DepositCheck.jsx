import { useState } from "react";
import Icon from "./Icon.jsx";
import { money } from "../store.jsx";
import { PAY_OPTIONS } from "../payments.js";
import { ADDRESSES } from "../wallets.js";
import { explorerUrl, lookup } from "../chainCheck.js";

// Explorer link + automatic blockchain check for one payment claim in the admin panel.
export default function DepositCheck({ claim, prices }) {
  const [r, setR] = useState(null);
  const opt = PAY_OPTIONS.find((o) => o.id === claim.coin);
  const address = ADDRESSES[claim.coin];
  const symbol = opt?.symbol || claim.coin;
  const need = opt?.confirmations ?? 1;
  const link = explorerUrl(claim.coin, claim.txid);

  const run = async () => {
    setR({ loading: true });
    try {
      setR(await lookup(claim.coin, claim.txid, address));
    } catch {
      setR({ error: true });
    }
  };

  const result = () => {
    if (!r) return null;
    if (r.loading) return <p className="adm-check">Checking the blockchain…</p>;
    if (r.error) return <p className="adm-check bad">Could not reach the {symbol} lookup service. Use the explorer link to check it yourself.</p>;
    if (!r.found) return <p className="adm-check bad">Transaction not found on the {symbol} network. It may be fake or mistyped.</p>;
    if (r.failed) return <p className="adm-check bad">This transaction failed on the network, so no money moved.</p>;
    if (!r.amount) return <p className="adm-check bad">This transaction does not send {symbol} to your address.</p>;
    const price = opt ? prices?.[opt.coingeckoId] : null;
    const usd = price ? r.amount * price : null;
    const ok = r.conf >= need;
    return (
      <p className={`adm-check ${ok ? "good" : "warn"}`}>
        Paid to your address: <b>{r.amount.toFixed(8)} {symbol}</b>
        {usd != null && <> (about {money(usd)} at the current rate)</>}.
        <br />
        Confirmations: <b>{r.conf}</b> of {need} needed{r.conf === 0 ? " (not confirmed yet)" : ""}.
      </p>
    );
  };

  return (
    <>
      <div className="adm-actions">
        {link && (
          <a className="dx-btn ghost adm-sm" href={link} target="_blank" rel="noopener noreferrer">
            <Icon name="arrow" size={14} />View on explorer
          </a>
        )}
        <button className="dx-btn ghost adm-sm" onClick={run} disabled={r?.loading}>
          <Icon name="shield" size={14} />Check on blockchain
        </button>
      </div>
      {result()}
    </>
  );
}
