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
   ------------------------------------------------------------------ */
const pick = (p, ...names) => {
  for (const n of names) if (p[n] !== undefined && p[n] !== null && p[n] !== "") return p[n];
  return "—";
};
const yesNo = (v) => (v === true ? "Yes" : v === false ? "No" : v);
const money = (v) => (isNaN(Number(v)) ? v : `$${Number(v).toFixed(2)}`);

const VEGETABLE = {
  match: ["vegetables", "vegetable"],
  columns: [
    { key: "type", label: "Type", get: (p, subLabel) => pick(p, "type") === "—" ? subLabel || p.name : p.type, strong: true },
    { key: "bestBefore", label: "Before", get: (p) => pick(p, "bestBefore", "before", "best_before") },
    { key: "expiry", label: "Expiry", get: (p) => pick(p, "expiry", "expiryDate") },
    { key: "country", label: "Country", get: (p) => pick(p, "country") },
    { key: "editable", label: "Editable", get: (p) => yesNo(pick(p, "editable")) },
    { key: "deposit", label: "Deposit", get: (p) => money(pick(p, "deposit")) },
    { key: "freshness", label: "Freshness", get: (p) => pick(p, "freshness") },
    { key: "price", label: "Price", get: (p) => money(p.price), strong: true, num: true },
  ],
};

const FERTILIZER = {
  match: ["fertilizers", "fertilizer", "fertilisers", "fertiliser"],
  columns: [
    { key: "code", label: "Product code", get: (p) => pick(p, "productCode", "code", "sku", "id"), strong: true },
    { key: "expiry", label: "Expiry", get: (p) => pick(p, "expiry", "expiryDate") },
    { key: "country", label: "Country", get: (p) => pick(p, "country") },
    { key: "manufactured", label: "Manufactured", get: (p) => pick(p, "manufactured", "manufactureDate") },
    { key: "highPurchase", label: "High purchase", get: (p) => pick(p, "highPurchase", "high_purchase") },
    { key: "price", label: "Price", get: (p) => money(p.price), strong: true, num: true },
    { key: "sellerAddress", label: "Seller address", get: (p) => pick(p, "sellerAddress", "companyAddress", "address"), wide: true },
    { key: "dealerEmail", label: "Dealer email", get: (p) => pick(p, "dealerEmail", "email"), wide: true },
    { key: "seller", label: "Seller", get: (p) => pick(p, "seller", "sellerName") },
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

  // ---- "scroll sideways" hint: only when the table is wider than the screen ----
  const wrapRef = useRef(null);
  const [overflow, setOverflow] = useState(false); // table wider than its box
  const [touched, setTouched] = useState(false);   // user already scrolled sideways
  const [atEnd, setAtEnd] = useState(false);       // reached the Action column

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

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const cur = Math.min(page, pages);
  const start = (cur - 1) * pageSize;
  const rows = filtered.slice(start, start + pageSize);

  // measure whether the table is wider than the screen (declared after `filtered`/`rows`)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      setOverflow(el.scrollWidth - el.clientWidth > 8);
      setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 8);
    };
    const onScroll = () => {
      if (el.scrollLeft > 12) setTouched(true);
      measure();
    };
    measure();
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro && ro.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", measure);
      ro && ro.disconnect();
    };
  }, [catId, cur, pageSize, filtered.length]);

  const toggleSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  const arrow = (key) => (sort.key === key ? (sort.dir === "asc" ? " ▲" : " ▼") : "");

  const clear = () => { setQ(""); setSubId("all"); setMinP(""); setMaxP(""); setInStock(false); };
  const dirty = q || subId !== "all" || minP !== "" || maxP !== "" || inStock;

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

  return (
    <div className="dx-tbl">
      {/* ---------- category tabs (each has its own columns) ---------- */}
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
        {dirty && <button type="button" className="dx-btn" onClick={clear}>Clear</button>}
      </div>

      {/* ---------- table ---------- */}
      {overflow && !touched && (
        <div className="dx-swipe" role="status">
          <span>Swipe sideways to see price &amp; Add to cart</span>
          <span className="dx-swipe-arrows" aria-hidden="true"><i /><i /><i /></span>
        </div>
      )}
      <div className={"dx-ptable-box" + (overflow && !atEnd ? " fade" : "") + (overflow && !touched ? " nudge" : "")}>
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
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={columns.length + 1} className="dx-tbl-empty">No products match your filters.</td></tr>
            ) : rows.map((p) => {
              const soldOut = p.stock === 0;
              return (
                <tr key={p.id}>
                  {columns.map((c, i) => (
                    <td
                      key={c.key}
                      className={(c.num ? "num " : "") + (c.strong ? "strong " : "") + (c.wide ? "wide " : "") + (i === 0 ? "sticky" : "")}
                    >
                      {i === 0 && soldOut ? <>{String(c.get(p, subLabel(p)))}<span className="dx-out"> · Sold out</span></> : String(c.get(p, subLabel(p)))}
                    </td>
                  ))}
                  <td className="act">
                    <button
                      type="button"
                      className={"dx-tbl-add" + (flash === p.id ? " ok" : "") + (overflow && !touched && p === rows[0] ? " beckon" : "")}
                      disabled={soldOut}
                      onClick={() => onAdd(p.id)}
                      aria-label={flash === p.id ? "Added" : "Add to cart"}
                    >
                      {flash === p.id ? <Icon name="check" size={14} /> : <Icon name="cart" size={14} />}
                      <span className="dx-add-txt">{flash === p.id ? "Added" : "Add"}</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </div>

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
    </div>
  );
}