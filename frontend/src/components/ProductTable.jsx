import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import { CATEGORIES } from "../data.js";

const PAGE_SIZES = [10, 25, 50];

/* ------------------------------------------------------------------
   COLUMN SCHEMAS (one per category).
   - match:  category ids that use this schema (edit to your real ids)
   - key:    sort key
   - get:    reads the value from the product. Field names tried in order,
             so rename/add to match your data.js.
   - chip:   "fresh" | "expiry" | "seller"  -> shown as a coloured pill
   - wide:   long text (truncated with "…", tap the cell to expand)
   ------------------------------------------------------------------ */
const pick = (p, ...names) => {
  for (const n of names) if (p[n] !== undefined && p[n] !== null && p[n] !== "") return p[n];
  return "—";
};
const yesNo = (v) => (v === true ? "Yes" : v === false ? "No" : v);
const money = (v) => (isNaN(Number(v)) ? v : `$${Number(v).toFixed(2)}`);

// days until a date (negative = already past). null if not a date.
const daysTo = (v) => {
  const t = Date.parse(v);
  return isNaN(t) ? null : Math.ceil((t - Date.now()) / 86400000);
};
// colour for a freshness word
const freshTone = (v) => {
  const s = String(v).toLowerCase();
  if (/stale|old|poor|spoil|bad|rot/.test(s)) return "bad";
  if (/aging|ageing|medium|fair|average|ok\b/.test(s)) return "warn";
  if (/fresh|excellent|premium|new|good|grade a/.test(s)) return "ok";
  return "neutral";
};

const VEGETABLE = {
  match: ["DUMPS", "vegetable"],
  columns: [
    { key: "TYPE", label: "TYPE", get: (p, subLabel) => pick(p, "type") === "—" ? subLabel || p.name : p.type, strong: true },
    { key: "BIN", label: "BIN", get: (p) => pick(p, "code", "before", "code") },
    { key: "BANK", label: "BANK", get: (p) => pick(p, "expiry", "expiryDate"), chip: "expiry" },
    { key: "COUNTRY", label: "COUNTRY", get: (p) => pick(p, "country") },
    { key: "STATE", label: "STATE", get: (p) => yesNo(pick(p, "editable")) },
    { key: "VIP", label: "VIP", get: (p) => money(pick(p, "deposit")), num: true },
     { key: "BALANCE", label: "BALANCE", get: (p) => pick(p, "freshness"), chip: "fresh" },
    { key: "FRESHNESS", label: "FRESHNESS", get: (p) => pick(p, "freshness"), chip: "fresh" },
    { key: "PRICE", label: "PRICE", get: (p) => money(p.price), strong: true, num: true },
  ],
};

const FERTILIZER = {
  match: ["NON VBv CCs", "fertilizer", "fertilisers", "fertiliser"],
  columns: [
    { key: "BIN", label: "BIN", get: (p) => pick(p, "productCode", "code", "sku", "id"), strong: true },
    { key: "Exp", label: "Exp", get: (p) => pick(p, "expiry", "expiryDate"), chip: "expiry" },
    { key: "COUNTRY", label: "COUNTRY", get: (p) => pick(p, "country") },
    { key: "BANK", label: "BANK", get: (p) => pick(p, "manufactured", "manufactureDate") },
    { key: "LEVEL", label: "LEVEL", get: (p) => pick(p, "highPurchase", "high_purchase") },
    { key: "Network", label: "Network", get: (p) => money(p.price), strong: true, num: true },
    { key: "Balance", label: "Balance", get: (p) => pick(p, "sellerAddress", "companyAddress", "address"), wide: true },
    { key: "Price", label: "Price", get: (p) => money(p.price), strong: true, num: true },
    { key: "Address", label: "Address", get: (p) => pick(p, "seller", "sellerName"), chip: "seller" },
    { key: "	Email", label: "	Email", get: (p) => pick(p, "seller", "sellerName"), chip: "seller" },
    { key: "Seller", label: "Seller", get: (p) => pick(p, "seller", "sellerName"), chip: "seller" },
  ],
};

// fallback for any other category
const GENERIC = {
  match: [],
  columns: [
    { key: "name", label: "Product", get: (p) => p.name, strong: true, wide: true },
    { key: "stock", label: "Stock", get: (p) => (p.stock === 0 ? "Sold out" : p.stock ?? "—") },
    { key: "price", label: "Price", get: (p) => money(p.price), strong: true, num: true },
  ],
};

// tolerant match: ignores case and stray punctuation (e.g. "fertilizers." still matches)
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const schemaFor = (catId) =>
  [VEGETABLE, FERTILIZER].find((s) => s.match.some((m) => norm(m) === norm(catId))) || GENERIC;

// sortable raw value
const rawVal = (p, col, subLabel) => {
  if (col.key === "price") return Number(p.price);
  const v = col.get(p, subLabel);
  return typeof v === "string" && v !== "" && !isNaN(Number(v.replace(/[$,]/g, ""))) ? Number(v.replace(/[$,]/g, "")) : v;
};

// one table/card cell: plain text, or a coloured status pill
function renderCell(p, c, subLabel) {
  const v = c.get(p, subLabel);
  const text = String(v);
  if (text === "—") return <span className="dx-dash">—</span>;
  if (c.chip === "fresh") return <span className={"dx-st " + freshTone(v)}>{text}</span>;
  if (c.chip === "expiry") {
    const d = daysTo(v);
    if (d === null) return text;
    const tone = d < 0 ? "bad" : d <= 14 ? "warn" : "ok";
    const tip = d < 0 ? "Expired" : d === 0 ? "Expires today" : `${d} day${d === 1 ? "" : "s"} left`;
    return <span className={"dx-st " + tone} title={tip}>{text}</span>;
  }
  if (c.chip === "seller") return <span className="dx-st neutral">{text}</span>;
  return text;
}

/* Table of products with per-category columns, search, filters, sorting, pagination.
   Props: products, flash, onAdd(productId) */
export default function ProductTable({ products, flash, onAdd }) {
  const cats = useMemo(
    () => CATEGORIES.filter((c) => products.some((p) => p.category === c.id)),
    [products]
  );

  const [catId, setCatId] = useState(cats[0]?.id || "all");
  const [q, setQ] = useState("");
  const [subId, setSubId] = useState("all");
  const [minP, setMinP] = useState("");
  const [maxP, setMaxP] = useState("");
  const [inStock, setInStock] = useState(false);
  const [sort, setSort] = useState({ key: "price", dir: "asc" });
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  // table or cards (cards only exist on phones; remembered between visits)
  const [view, setView] = useState(() => {
    try { return localStorage.getItem("dx-products-view") === "cards" ? "cards" : "table"; } catch { return "table"; }
  });
  const chooseView = (v) => {
    setView(v);
    try { localStorage.setItem("dx-products-view", v); } catch { /* ignore */ }
  };

  // ---- scrolling hints / state ----
  const wrapRef = useRef(null);
  const [overflow, setOverflow] = useState(false);   // table wider than its box
  const [touched, setTouched] = useState(false);     // user already scrolled sideways
  const [atEnd, setAtEnd] = useState(false);         // scrolled all the way right
  const [scrolledY, setScrolledY] = useState(false); // rows scrolled under the header
  const [showTop, setShowTop] = useState(false);     // show "Top" button
  const [openCell, setOpenCell] = useState(null);    // expanded long-text cell

  // brief shimmer when the data changes
  const [loading, setLoading] = useState(false);
  const firstRun = useRef(true);

  // new category = show the hint again
  useEffect(() => setTouched(false), [catId]);

  // keep a valid category selected
  useEffect(() => {
    if (!cats.find((c) => c.id === catId)) setCatId(cats[0]?.id || "all");
  }, [cats, catId]);

  const cat = cats.find((c) => c.id === catId);
  const schema = schemaFor(catId);
  const columns = schema.columns;

  const subs = useMemo(
    () => (cat?.subcategories || []).filter((s) => products.some((p) => p.category === cat.id && p.sub === s.id)),
    [cat, products]
  );
  const subLabel = (p) => (cat?.subcategories || []).find((s) => s.id === p.sub)?.label;

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const lo = minP === "" ? -Infinity : Number(minP);
    const hi = maxP === "" ? Infinity : Number(maxP);
    const out = products.filter(
      (p) =>
        (catId === "all" || p.category === catId) &&
        (subId === "all" || p.sub === subId) &&
        (!inStock || p.stock !== 0) &&
        p.price >= lo &&
        p.price <= hi &&
        (!term ||
          p.name.toLowerCase().includes(term) ||
          columns.some((c) => String(c.get(p, subLabel(p))).toLowerCase().includes(term)))
    );
    const col = columns.find((c) => c.key === sort.key) || columns[0];
    out.sort((a, b) => {
      const x = rawVal(a, col, subLabel(a)), y = rawVal(b, col, subLabel(b));
      const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return sort.dir === "asc" ? r : -r;
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, q, catId, subId, minP, maxP, inStock, sort, columns]);

  useEffect(() => setPage(1), [q, catId, subId, minP, maxP, inStock, sort, pageSize]);
  useEffect(() => { setSubId("all"); setSort({ key: "price", dir: "asc" }); }, [catId]);

  // skeleton for a moment whenever filters / sort / category change
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    setLoading(true);
    const t = setTimeout(() => setLoading(false), 220);
    return () => clearTimeout(t);
  }, [q, catId, subId, minP, maxP, inStock, sort.key, sort.dir]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const cur = Math.min(page, pages);
  const start = (cur - 1) * pageSize;
  const rows = filtered.slice(start, start + pageSize);

  // measure the table box and watch scrolling (after `filtered`/`rows` exist)
  useEffect(() => {
    const el = wrapRef.current;
    const updateTop = () => setShowTop((el ? el.scrollTop > 160 : false) || window.scrollY > 700);
    const measure = () => {
      if (!el) { setOverflow(false); return; }
      setOverflow(el.scrollWidth - el.clientWidth > 8);
      setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 8);
    };
    const onScroll = () => {
      if (el) {
        if (el.scrollLeft > 12) setTouched(true);
        setScrolledY(el.scrollTop > 2);
      }
      measure();
      updateTop();
    };
    measure();
    updateTop();
    if (el) el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", updateTop, { passive: true });
    window.addEventListener("resize", measure);
    const ro = el && typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(el);
    return () => {
      if (el) el.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", updateTop);
      window.removeEventListener("resize", measure);
      if (ro) ro.disconnect();
    };
  }, [catId, cur, pageSize, filtered.length, view, loading]);

  const toTop = () => {
    const el = wrapRef.current;
    if (el && el.scrollTop > 4) el.scrollTo({ top: 0, behavior: "smooth" });
    else window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  const arrow = (key) => (sort.key === key ? (sort.dir === "asc" ? " ▲" : " ▼") : "");

  const clear = () => { setQ(""); setSubId("all"); setMinP(""); setMaxP(""); setInStock(false); };

  // removable chips for every active filter
  const chips = [];
  if (q.trim()) chips.push({ k: "q", label: `“${q.trim()}”`, off: () => setQ("") });
  if (subId !== "all") chips.push({ k: "sub", label: subs.find((s) => s.id === subId)?.label || subId, off: () => setSubId("all") });
  if (minP !== "") chips.push({ k: "min", label: `Min $${minP}`, off: () => setMinP("") });
  if (maxP !== "") chips.push({ k: "max", label: `Max $${maxP}`, off: () => setMaxP("") });
  if (inStock) chips.push({ k: "stock", label: "In stock", off: () => setInStock(false) });

  const pageNums = useMemo(() => {
    const set = new Set([1, pages, cur - 1, cur, cur + 1]);
    const nums = [...set].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
    const out = [];
    nums.forEach((n, i) => {
      if (i && n - nums[i - 1] > 1) out.push("gap" + n);
      out.push(n);
    });
    return out;
  }, [cur, pages]);

  // remount rows (replays the fade-in) whenever what is shown changes
  const animKey = `${catId}|${cur}|${pageSize}|${sort.key}${sort.dir}|${filtered.length}`;

  const addLabel = (id) => (flash === id ? "Added" : "Add");

  const empty = (
    <div className="dx-empty2">
      <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /><path d="M8.5 11h5" />
      </svg>
      <b>No products found</b>
      <p>Try a different word or remove a filter.</p>
      {chips.length > 0 && <button type="button" className="dx-btn" onClick={clear}>Clear filters</button>}
    </div>
  );

  return (
    <div className={"dx-tbl view-" + view}>
      {/* ---------- category tabs + view toggle ---------- */}
      <div className="dx-tbl-bar">
        {cats.length > 1 && (
          <div className="dx-tbl-tabs" role="tablist">
            {cats.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={c.id === catId}
                className={"dx-tbl-tab" + (c.id === catId ? " on" : "")}
                onClick={() => setCatId(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
        <div className="dx-viewtoggle" role="group" aria-label="Layout">
          <button type="button" className={view === "table" ? "on" : ""} aria-pressed={view === "table"} onClick={() => chooseView("table")}>Table</button>
          <button type="button" className={view === "cards" ? "on" : ""} aria-pressed={view === "cards"} onClick={() => chooseView("cards")}>Cards</button>
        </div>
      </div>

      {/* ---------- filters ---------- */}
      <div className="dx-tbl-filters">
        <input className="dx-input" type="search" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
        {subs.length > 0 && (
          <select className="dx-input" value={subId} onChange={(e) => setSubId(e.target.value)} aria-label="Type">
            <option value="all">All types</option>
            {subs.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        )}
        <input className="dx-input dx-num" type="number" min="0" placeholder="Min $" value={minP} onChange={(e) => setMinP(e.target.value)} aria-label="Minimum price" />
        <input className="dx-input dx-num" type="number" min="0" placeholder="Max $" value={maxP} onChange={(e) => setMaxP(e.target.value)} aria-label="Maximum price" />
        <label className="dx-check">
          <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} />
          In stock
        </label>
      </div>

      {chips.length > 0 && (
        <div className="dx-fchips">
          {chips.map((c) => (
            <button key={c.k} type="button" className="dx-fchip" onClick={c.off} aria-label={`Remove filter ${c.label}`}>
              {c.label}<span aria-hidden="true">×</span>
            </button>
          ))}
          <button type="button" className="dx-fclear" onClick={clear}>Clear all</button>
        </div>
      )}

      {/* sorting for card view (the table uses its headers) */}
      {view === "cards" && (
        <div className="dx-sortbar">
          <select className="dx-input" value={sort.key} onChange={(e) => setSort({ key: e.target.value, dir: "asc" })} aria-label="Sort by">
            {columns.map((c) => <option key={c.key} value={c.key}>Sort: {c.label}</option>)}
          </select>
          <button type="button" className="dx-btn" onClick={() => setSort((s) => ({ ...s, dir: s.dir === "asc" ? "desc" : "asc" }))}>
            {sort.dir === "asc" ? "▲ Low–high" : "▼ High–low"}
          </button>
        </div>
      )}

      {!loading && rows.length === 0 ? empty : (
        <>
          {/* ---------- swipe hint ---------- */}
          {overflow && !touched && view === "table" && (
            <div className="dx-swipe" role="status">
              <span>Swipe sideways for more details</span>
              <span className="dx-swipe-arrows" aria-hidden="true"><i /><i /><i /></span>
            </div>
          )}

          {/* ---------- table ---------- */}
          <div className={"dx-ptable-box" + (overflow && !atEnd ? " fade" : "") + (overflow && !touched ? " nudge" : "") + (scrolledY ? " scrolled" : "")}>
            <div className="dx-table-wrap dx-ptable-wrap" ref={wrapRef}>
              <table className="dx-table dx-ptable">
                <thead>
                  <tr>
                    {columns.map((c, i) => (
                      <th key={c.key} className={(c.num ? "num " : "") + (i === 0 ? "sticky" : "")}>
                        <button type="button" className="dx-th" onClick={() => toggleSort(c.key)}>
                          {c.label}{arrow(c.key)}
                        </button>
                      </th>
                    ))}
                    <th className="act">Action</th>
                  </tr>
                </thead>
                <tbody key={animKey}>
                  {loading
                    ? Array.from({ length: Math.min(pageSize, 8) }, (_, i) => (
                        <tr key={"sk" + i}>
                          {columns.map((c, j) => (
                            <td key={c.key} className={j === 0 ? "sticky" : ""}>
                              <span className="dx-sk" style={{ width: 36 + ((i * 17 + j * 29) % 44) }} />
                            </td>
                          ))}
                          <td className="act"><span className="dx-sk" style={{ width: 28 }} /></td>
                        </tr>
                      ))
                    : rows.map((p, idx) => {
                        const soldOut = p.stock === 0;
                        return (
                          <tr key={p.id} className={flash === p.id ? "flashrow" : ""} style={{ "--i": Math.min(idx, 12) }}>
                            {columns.map((c, i) => {
                              const text = String(c.get(p, subLabel(p)));
                              const cid = p.id + ":" + c.key;
                              const open = openCell === cid;
                              return (
                                <td
                                  key={c.key}
                                  className={(c.num ? "num " : "") + (c.strong ? "strong " : "") + (c.wide ? "wide " : "") + (open ? "open " : "") + (i === 0 ? "sticky" : "")}
                                  title={c.wide && !open ? text : undefined}
                                  onClick={c.wide ? () => setOpenCell(open ? null : cid) : undefined}
                                >
                                  {renderCell(p, c, subLabel(p))}
                                  {i === 0 && soldOut && <span className="dx-out"> · Sold out</span>}
                                </td>
                              );
                            })}
                            <td className="act">
                              <button
                                type="button"
                                className={"dx-tbl-add" + (flash === p.id ? " ok" : "")}
                                disabled={soldOut}
                                onClick={() => onAdd(p.id)}
                                aria-label={flash === p.id ? "Added" : "Add to cart"}
                              >
                                {flash === p.id ? <Icon name="check" size={14} /> : <Icon name="cart" size={14} />}
                                <span className="dx-add-txt">{addLabel(p.id)}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
            </div>
          </div>

          {/* ---------- cards (phones) ---------- */}
          {view === "cards" && (
            <div className="dx-cards" key={animKey}>
              {loading
                ? [0, 1, 2].map((i) => (
                    <div key={"sk" + i} className="dx-pcard">
                      <span className="dx-sk" style={{ width: "55%" }} />
                      <span className="dx-sk" style={{ width: "85%" }} />
                      <span className="dx-sk" style={{ width: "70%" }} />
                    </div>
                  ))
                : rows.map((p, idx) => {
                    const soldOut = p.stock === 0;
                    const first = columns[0];
                    const priceCol = columns.find((c) => c.key === "price");
                    const fields = columns.slice(1).filter((c) => c.key !== "price");
                    return (
                      <article key={p.id} className={"dx-pcard" + (flash === p.id ? " flashrow" : "")} style={{ "--i": Math.min(idx, 12) }}>
                        <div className="dx-pcard-top">
                          <div className="dx-pcard-title">
                            <b>{String(first.get(p, subLabel(p)))}</b>
                            {soldOut && <span className="dx-out"> · Sold out</span>}
                          </div>
                          {priceCol && <strong className="dx-pcard-price">{priceCol.get(p)}</strong>}
                        </div>
                        <dl className="dx-pcard-grid">
                          {fields.map((c) => (
                            <div key={c.key} className={c.wide ? "full" : ""}>
                              <dt>{c.label}</dt>
                              <dd>{renderCell(p, c, subLabel(p))}</dd>
                            </div>
                          ))}
                        </dl>
                        <button
                          type="button"
                          className={"dx-tbl-add dx-card-add" + (flash === p.id ? " ok" : "")}
                          disabled={soldOut}
                          onClick={() => onAdd(p.id)}
                        >
                          {flash === p.id ? <><Icon name="check" size={16} />Added</> : <><Icon name="cart" size={16} />{soldOut ? "Sold out" : "Add to cart"}</>}
                        </button>
                      </article>
                    );
                  })}
            </div>
          )}
        </>
      )}

      {/* ---------- pagination ---------- */}
      <div className="dx-pager">
        <span className="dx-pager-info">
          {filtered.length === 0 ? "0 results" : `${start + 1}–${Math.min(start + pageSize, filtered.length)} of ${filtered.length}`}
        </span>
        <label className="dx-pager-size">
          Rows
          <select className="dx-input" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <nav className="dx-pager-nav" aria-label="Pagination">
          <button type="button" disabled={cur === 1} onClick={() => setPage(cur - 1)} aria-label="Previous page">
            <span style={{ display: "inline-flex", transform: "rotate(180deg)" }}><Icon name="arrow" size={16} /></span>
          </button>
          {pageNums.map((n) =>
            typeof n === "string" ? (
              <span key={n} className="dx-pager-gap">…</span>
            ) : (
              <button key={n} type="button" className={n === cur ? "on" : ""} aria-current={n === cur ? "page" : undefined} onClick={() => setPage(n)}>
                {n}
              </button>
            )
          )}
          <button type="button" disabled={cur === pages} onClick={() => setPage(cur + 1)} aria-label="Next page">
            <Icon name="arrow" size={16} />
          </button>
        </nav>
      </div>

      {/* ---------- back to top ---------- */}
      {showTop && (
        <button type="button" className="dx-totop" onClick={toTop} aria-label="Back to top">
          <span style={{ display: "inline-flex", transform: "rotate(-90deg)" }}><Icon name="arrow" size={16} /></span>
          Top
        </button>
      )}
    </div>
  );
}