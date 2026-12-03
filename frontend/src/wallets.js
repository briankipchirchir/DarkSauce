// Your receiving addresses, QR images and transaction-ID formats.
// Keys are the coin ids used in PAY_OPTIONS. Change addresses HERE only: the payment page and the admin page both read this file.

export const ADDRESSES = {
  BTC: "bc1q4n3ven46ahzee5hzsssvkj6jp6uj98gsvmv4dk",
  ETH: "0x6422C6e0d4afD789aFF7B9d5bD2158980F113bD6",
  SOL: "5ShgCbnWD624sWYsgvPEbyBgHYTPx9VEZwPWhr641yxf",
  LTC: "ltc1q4fqrddq56tfua6jzfvwp2gc3cfngs39lmaugma",
};

// Ready-made QR images (from your wallet), served from frontend/public/images.
// Coins without an image fall back to a generated QR code.
export const QR_IMAGES = {
  BTC: "/images/addressQrCode.png",
  ETH: "/images/ether.png",
  SOL: "/images/solana.png",
  LTC: "/images/litcoin.png",
};

const HEX64 = /^[0-9a-fA-F]{64}$/;

// Must match the formats checked by the server (PaymentController).
const FORMATS = {
  BTC: { re: HEX64, hex: true, hint: "64 letters and numbers" },
  LTC: { re: HEX64, hex: true, hint: "64 letters and numbers" },
  ETH: { re: /^0x[0-9a-fA-F]{64}$/, hex: true, hint: "starts with 0x, 66 characters" },
  SOL: { re: /^[1-9A-HJ-NP-Za-km-z]{80,90}$/, hex: false, hint: "about 88 letters and numbers" },
};

export const txidHint = (coin) => FORMATS[coin]?.hint || "check the format";

// Returns the cleaned-up ID, or null if it is not a valid transaction ID for this coin.
export const normalizeTxid = (coin, value) => {
  const f = FORMATS[coin];
  const v = String(value || "").trim();
  if (!f || !f.re.test(v)) return null;
  return f.hex ? v.toLowerCase() : v;
};
