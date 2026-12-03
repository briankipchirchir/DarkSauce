package com.darksauce.market.shop;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OrderService {

    public record Line(long productId, int qty) { }

    private record Loaded(Line line, String name, BigDecimal price) { }

    private static final Pattern ADDRESS = Pattern.compile("^\\S{20,200}$");
    private static final Pattern COIN = Pattern.compile("^[A-Za-z0-9_]{2,20}$");

    private final JdbcTemplate jdbc;
    private final LedgerService ledger;

    public OrderService(JdbcTemplate jdbc, LedgerService ledger) {
        this.jdbc = jdbc;
        this.ledger = ledger;
    }

    // ------------------------------------------------------------------ customer

    public List<Map<String, Object>> stockLevels() {
        return jdbc.queryForList("select id, stock from products where active order by id");
    }

    /** One order per cart line. All-or-nothing: if anything fails, nothing is charged or reserved. */
    @Transactional
    public List<String> place(UUID userId, List<Line> lines) {
        List<Loaded> loaded = new ArrayList<>();
        BigDecimal grand = BigDecimal.ZERO;
        for (Line l : lines) {
            List<Map<String, Object>> rows = jdbc.queryForList(
                "select name, price from products where id = ? and active", l.productId());
            if (rows.isEmpty()) {
                throw new ShopException(HttpStatus.NOT_FOUND, "not_found", "A product in your cart is no longer sold.");
            }
            String name = (String) rows.get(0).get("name");
            BigDecimal price = (BigDecimal) rows.get(0).get("price");
            loaded.add(new Loaded(l, name, price));
            grand = grand.add(price.multiply(BigDecimal.valueOf(l.qty())));
        }

        BigDecimal balance = jdbc.queryForObject("select balance from users where id = ? for update", BigDecimal.class, userId);
        if (balance.compareTo(grand) < 0) {
            throw new ShopException(HttpStatus.CONFLICT, "insufficient_balance",
                "Your balance is too low for this order.", Map.of("shortfall", grand.subtract(balance)));
        }

        List<String> refs = new ArrayList<>();
        int i = 0;
        for (Loaded ld : loaded) {
            int qty = ld.line().qty();
            long pid = ld.line().productId();
            reserveStock(pid, qty, ld.name());

            BigDecimal total = ld.price().multiply(BigDecimal.valueOf(qty));
            UUID orderId = UUID.randomUUID();
            String ref = newReference(i++);
            jdbc.update("insert into orders (id, reference, user_id, total, status) values (?, ?, ?, ?, 'PENDING')",
                orderId, ref, userId, total);
            jdbc.update("insert into order_items (order_id, product_id, name, unit_price, qty) values (?, ?, ?, ?, ?)",
                orderId, pid, ld.name(), ld.price(), qty);
            if (ledger.apply(userId, total.negate(), "PURCHASE", "ORDER", orderId, "Order " + ref).isEmpty()) {
                throw new ShopException(HttpStatus.CONFLICT, "insufficient_balance", "Your balance is too low for this order.");
            }
            refs.add(ref);
        }
        return refs;
    }

    public List<Map<String, Object>> listForUser(UUID userId) {
        return withItems(jdbc.queryForList(
            "select id, reference, total, status, refund_coin as \"refundCoin\", refund_address as \"refundAddress\", "
                + "created_at as \"createdAt\" from orders where user_id = ? order by created_at desc limit 100",
            userId));
    }

    /** In-stock products of the same subcategory, cheapest first, with the price difference for this order. */
    public List<Map<String, Object>> alternatives(UUID userId, UUID orderId) {
        Map<String, Object> order = ownOrder(userId, orderId, false);
        requireActionRequired(order);
        BigDecimal paid = (BigDecimal) order.get("total");

        List<Map<String, Object>> items = jdbc.queryForList(
            "select product_id, qty from order_items where order_id = ? limit 1", orderId);
        if (items.isEmpty() || items.get(0).get("product_id") == null) {
            return List.of();
        }
        long pid = ((Number) items.get(0).get("product_id")).longValue();
        int qty = ((Number) items.get(0).get("qty")).intValue();

        List<Map<String, Object>> alts = jdbc.queryForList(
            "select p.id, p.name, p.description, p.price, p.image from products p "
                + "where p.active and p.stock >= ? and p.id <> ? "
                + "and p.id not in (select product_id from order_unavailable where order_id = ?) "
                + "and p.subcategory = (select subcategory from products where id = ?) "
                + "order by p.price asc, p.id",
            qty, pid, orderId, pid);

        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> a : alts) {
            Map<String, Object> m = new LinkedHashMap<>(a);
            BigDecimal total = ((BigDecimal) a.get("price")).multiply(BigDecimal.valueOf(qty));
            m.put("total", total);
            m.put("difference", total.subtract(paid)); // > 0: customer pays more, < 0: customer gets money back
            out.add(m);
        }
        return out;
    }

    /** Swap an unavailable order for another product of the same subcategory. */
    @Transactional
    public Map<String, Object> swap(UUID userId, UUID orderId, long newProductId) {
        Map<String, Object> order = ownOrder(userId, orderId, true);
        requireActionRequired(order);
        BigDecimal oldTotal = (BigDecimal) order.get("total");

        List<Map<String, Object>> items = jdbc.queryForList(
            "select product_id, qty from order_items where order_id = ? limit 1", orderId);
        if (items.isEmpty() || items.get(0).get("product_id") == null) {
            throw new ShopException(HttpStatus.CONFLICT, "invalid_choice", "This order cannot be swapped.");
        }
        long oldPid = ((Number) items.get(0).get("product_id")).longValue();
        int qty = ((Number) items.get(0).get("qty")).intValue();

        List<Map<String, Object>> np = jdbc.queryForList(
            "select name, price from products where id = ? and active and id <> ? "
                + "and id not in (select product_id from order_unavailable where order_id = ?) "
                + "and subcategory = (select subcategory from products where id = ?)",
            newProductId, oldPid, orderId, oldPid);
        if (np.isEmpty()) {
            throw new ShopException(HttpStatus.BAD_REQUEST, "invalid_choice", "That product is not an option for this order.");
        }
        String name = (String) np.get(0).get("name");
        BigDecimal price = (BigDecimal) np.get(0).get("price");

        reserveStock(newProductId, qty, name);

        BigDecimal newTotal = price.multiply(BigDecimal.valueOf(qty));
        BigDecimal diff = newTotal.subtract(oldTotal);
        if (diff.signum() != 0) {
            // diff > 0: charge the difference. diff < 0: credit the leftover.
            if (ledger.apply(userId, diff.negate(), "ADJUSTMENT", "ORDER_SWAP", orderId, "Swap difference").isEmpty()) {
                BigDecimal bal = jdbc.queryForObject("select balance from users where id = ?", BigDecimal.class, userId);
                throw new ShopException(HttpStatus.CONFLICT, "insufficient_balance",
                    "Your balance is too low to cover the difference.", Map.of("shortfall", diff.subtract(bal)));
            }
        }

        jdbc.update("update order_items set product_id = ?, name = ?, unit_price = ? where order_id = ?",
            newProductId, name, price, orderId);
        jdbc.update("update orders set total = ?, status = 'PENDING', updated_at = now() where id = ?", newTotal, orderId);
        return Map.of("status", "PENDING", "difference", diff);
    }

    /** mode BALANCE: money goes back to the store balance now. mode WALLET: the admin sends it by hand. */
    @Transactional
    public Map<String, Object> refund(UUID userId, UUID orderId, String mode, String coin, String address) {
        Map<String, Object> order = ownOrder(userId, orderId, true);
        requireActionRequired(order);
        BigDecimal total = (BigDecimal) order.get("total");

        if ("BALANCE".equals(mode)) {
            ledger.apply(userId, total, "REFUND", "ORDER", orderId, "Refund to balance");
            jdbc.update("update orders set status = 'CANCELLED', note = 'Refunded to balance', updated_at = now() where id = ?", orderId);
            return Map.of("status", "CANCELLED");
        }

        if (coin == null || !COIN.matcher(coin).matches() || address == null || !ADDRESS.matcher(address.trim()).matches()) {
            throw new ShopException(HttpStatus.BAD_REQUEST, "validation", "Enter the coin and your wallet address.");
        }
        jdbc.update("update orders set status = 'REFUND_REQUESTED', refund_coin = ?, refund_address = ?, updated_at = now() where id = ?",
            coin.toUpperCase(), address.trim(), orderId);
        return Map.of("status", "REFUND_REQUESTED");
    }

    // --------------------------------------------------------------------- admin

    public List<Map<String, Object>> listByStatus(String status) {
        return withItems(jdbc.queryForList(
            "select o.id, o.reference, u.email, o.total, o.status, o.refund_coin as \"refundCoin\", "
                + "o.refund_address as \"refundAddress\", o.created_at as \"createdAt\" "
                + "from orders o join users u on u.id = o.user_id where o.status = ? "
                + "order by o.created_at asc limit 200",
            status));
    }

    /** Product is available: the order is delivered. */
    @Transactional
    public boolean fulfill(UUID adminId, UUID orderId) {
        int n = jdbc.update("update orders set status = 'COMPLETED', updated_at = now() where id = ? and status = 'PENDING'", orderId);
        if (n == 0) {
            return false;
        }
        audit(adminId, "ORDER_FULFILLED", orderId, "{}");
        // TODO: send the delivery email to the customer here.
        return true;
    }

    /** Product is not available: sold out for everyone, and the customer must choose a swap or a refund. */
    @Transactional
    public boolean markUnavailable(UUID adminId, UUID orderId) {
        List<Map<String, Object>> r = jdbc.queryForList(
            "select oi.product_id, oi.qty from orders o join order_items oi on oi.order_id = o.id "
                + "where o.id = ? and o.status = 'PENDING' for update of o", orderId);
        if (r.isEmpty()) {
            return false;
        }
        Object pid = r.get(0).get("product_id");
        if (pid != null) {
            int qty = ((Number) r.get(0).get("qty")).intValue();
            // Unavailable for THIS customer only: remember it for this order and give the reserved
            // unit back, so the product stays on sale for everybody else.
            jdbc.update("insert into order_unavailable (order_id, product_id) values (?, ?) on conflict do nothing", orderId, pid);
            jdbc.update("update products set stock = stock + ?, updated_at = now() where id = ?", qty, pid);
        }
        jdbc.update("update orders set status = 'ACTION_REQUIRED', updated_at = now() where id = ?", orderId);
        audit(adminId, "ORDER_UNAVAILABLE", orderId, pid == null ? "{}" : "{\"productId\":" + pid + "}");
        // TODO: email the customer that they need to choose a swap or a refund.
        return true;
    }

    /** The admin has sent the coins for a wallet refund. */
    @Transactional
    public boolean markRefunded(UUID adminId, UUID orderId) {
        int n = jdbc.update("update orders set status = 'REFUNDED', updated_at = now() where id = ? and status = 'REFUND_REQUESTED'", orderId);
        if (n == 0) {
            return false;
        }
        audit(adminId, "ORDER_REFUND_SENT", orderId, "{}");
        return true;
    }

    // ------------------------------------------------------------------- helpers

    private void reserveStock(long productId, int qty, String name) {
        int n = jdbc.update("update products set stock = stock - ?, updated_at = now() where id = ? and stock >= ?",
            qty, productId, qty);
        if (n == 0) {
            throw new ShopException(HttpStatus.CONFLICT, "out_of_stock", name + " is out of stock.");
        }
    }

    private Map<String, Object> ownOrder(UUID userId, UUID orderId, boolean lock) {
        List<Map<String, Object>> r = jdbc.queryForList(
            "select id, total, status from orders where id = ? and user_id = ?" + (lock ? " for update" : ""),
            orderId, userId);
        if (r.isEmpty()) {
            throw new ShopException(HttpStatus.NOT_FOUND, "not_found", "Order not found.");
        }
        return r.get(0);
    }

    private void requireActionRequired(Map<String, Object> order) {
        if (!"ACTION_REQUIRED".equals(order.get("status"))) {
            throw new ShopException(HttpStatus.CONFLICT, "not_action_required", "This order does not need a decision.");
        }
    }

    private List<Map<String, Object>> withItems(List<Map<String, Object>> rows) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> o = new LinkedHashMap<>(r);
            o.put("items", jdbc.queryForList(
                "select product_id as \"productId\", name, unit_price as \"unitPrice\", qty "
                    + "from order_items where order_id = ? order by id", r.get("id")));
            out.add(o);
        }
        return out;
    }

    private void audit(UUID actor, String action, UUID orderId, String details) {
        jdbc.update("insert into audit_log (actor_id, action, target_type, target_id, details) "
            + "values (?, ?, 'ORDER', ?, cast(? as jsonb))", actor, action, orderId.toString(), details);
    }

    private static String newReference(int i) {
        String rnd = Long.toString(ThreadLocalRandom.current().nextInt(1296), 36).toUpperCase();
        return "ORD-" + Long.toString(System.currentTimeMillis(), 36).toUpperCase() + i + rnd;
    }
}
