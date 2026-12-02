import { useNavigate } from "react-router-dom";
import Icon from "./Icon.jsx";
import { useStore, money, fmtDate } from "../store.jsx";

const STATUS = {
  PENDING: "Checking availability",
  COMPLETED: "Delivered",
  ACTION_REQUIRED: "Action required",
  REFUND_REQUESTED: "Refund requested",
  REFUNDED: "Refunded",
  CANCELLED: "Cancelled",
};

export default function OrdersPage({ onBrowse }) {
  const { state } = useStore();
  const navigate = useNavigate();
  const { orders } = state;

  return (
    <section className="dx-page">
      <div className="dx-page-head">
        <div><span className="dx-eyebrow">History</span><h1>My Orders</h1></div>
        <span className="dx-count">{orders.length} {orders.length === 1 ? "order" : "orders"}</span>
      </div>

      {orders.length === 0 ? (
        <div className="dx-panel dx-center">
          <div className="dx-ico"><Icon name="orders" /></div>
          <h2>No orders yet</h2>
          <p className="dx-muted">When you place an order, it will show up here.</p>
          <button className="dx-btn primary" onClick={onBrowse}>Browse products</button>
        </div>
      ) : (
        <div className="dx-stack">
          {orders.map((o) => (
            <details className="dx-order" key={o.uuid} open={o.status === "ACTION_REQUIRED"}>
              <summary>
                <div>
                  <b>{o.id}</b>
                  <small>{fmtDate(o.date)}</small>
                </div>
                <span className="dx-status">{STATUS[o.status] || o.status}</span>
                <b>{money(o.total)}</b>
              </summary>
              <div className="dx-order-body">
                {o.items.map((i) => (
                  <div className="dx-row" key={`${o.uuid}-${i.id}`}>
                    <span>{i.name} × {i.qty}</span><b>{money(i.price * i.qty)}</b>
                  </div>
                ))}
                {o.status === "ACTION_REQUIRED" && (
                  <>
                    <p className="dx-warn">
                      This product is no longer available. You can swap it for a similar product or get a refund.
                    </p>
                    <button className="dx-btn primary dx-wide" onClick={() => navigate("/pay")}>
                      <Icon name="wallet" size={18} />Choose an option
                    </button>
                  </>
                )}
                {o.status === "REFUND_REQUESTED" && (
                  <p className="dx-muted">We will send {money(o.total)} in {o.refundCoin} to the address you gave us.</p>
                )}
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
