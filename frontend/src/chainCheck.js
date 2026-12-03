// Looks a transaction up on a public service and reports how much it paid to our address.
// lookup() resolves to { found: false } or { found: true, amount, conf, failed? }, and throws if the service can't be reached.

const EXPLORERS = {
  BTC: "https://mempool.space/tx/",
  LTC: "https://litecoinspace.org/tx/",
  ETH: "https://etherscan.io/tx/",
  SOL: "https://solscan.io/tx/",
};

export const explorerUrl = (coin, txid) => (EXPLORERS[coin] ? EXPLORERS[coin] + txid : null);

const MEMPOOL = { BTC: "https://mempool.space", LTC: "https://litecoinspace.org" };
const ETH_RPC = "https://ethereum-rpc.publicnode.com";
const SOL_RPC = "https://api.mainnet-beta.solana.com";

async function rpc(url, method, params) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error("lookup failed");
  const data = await res.json();
  if (data.error) throw new Error("lookup failed");
  return data.result;
}

// Bitcoin and Litecoin: both explorers use the same API.
async function utxoChain(coin, txid, address) {
  const base = MEMPOOL[coin];
  const [txRes, tipRes] = await Promise.all([
    fetch(`${base}/api/tx/${txid}`),
    fetch(`${base}/api/blocks/tip/height`),
  ]);
  if (txRes.status === 404 || txRes.status === 400) return { found: false };
  if (!txRes.ok || !tipRes.ok) throw new Error("lookup failed");
  const tx = await txRes.json();
  const tip = Number(await tipRes.text());
  const units = (tx.vout || [])
    .filter((o) => o.scriptpubkey_address === address)
    .reduce((sum, o) => sum + o.value, 0);
  const conf = tx.status?.confirmed ? tip - tx.status.block_height + 1 : 0;
  return { found: true, amount: units / 1e8, conf };
}

// Ethereum: native ETH sent directly to our address (tokens such as USDT are not covered).
async function ethereum(txid, address) {
  const tx = await rpc(ETH_RPC, "eth_getTransactionByHash", [txid]);
  if (!tx) return { found: false };
  const toUs = tx.to && tx.to.toLowerCase() === address.toLowerCase();
  const amount = toUs ? Number(BigInt(tx.value)) / 1e18 : 0;
  let conf = 0;
  if (tx.blockNumber) {
    const [receipt, tip] = await Promise.all([
      rpc(ETH_RPC, "eth_getTransactionReceipt", [txid]),
      rpc(ETH_RPC, "eth_blockNumber", []),
    ]);
    if (receipt?.status === "0x0") return { found: true, amount: 0, conf: 0, failed: true };
    conf = Number(BigInt(tip) - BigInt(tx.blockNumber)) + 1;
  }
  return { found: true, amount, conf };
}

// Solana: native SOL. "Finalized" counts as confirmed.
async function solana(txid, address) {
  const tx = await rpc(SOL_RPC, "getTransaction", [
    txid,
    { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" },
  ]);
  if (!tx) return { found: false };
  if (tx.meta?.err) return { found: true, amount: 0, conf: 0, failed: true };
  const keys = tx.transaction.message.accountKeys.map((k) => (typeof k === "string" ? k : k.pubkey));
  const i = keys.indexOf(address);
  const lamports = i >= 0 ? tx.meta.postBalances[i] - tx.meta.preBalances[i] : 0;
  const st = await rpc(SOL_RPC, "getSignatureStatuses", [[txid], { searchTransactionHistory: true }]);
  const conf = st?.value?.[0]?.confirmationStatus === "finalized" ? 1 : 0;
  return { found: true, amount: Math.max(lamports, 0) / 1e9, conf };
}

export function lookup(coin, txid, address) {
  if (coin === "BTC" || coin === "LTC") return utxoChain(coin, txid, address);
  if (coin === "ETH") return ethereum(txid, address);
  if (coin === "SOL") return solana(txid, address);
  return Promise.reject(new Error("unsupported coin"));
}
