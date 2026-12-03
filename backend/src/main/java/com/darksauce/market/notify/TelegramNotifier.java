package com.darksauce.market.notify;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.darksauce.market.config.AppProperties;
import com.fasterxml.jackson.databind.ObjectMapper;

/**
 * Tells the admin on Telegram when something needs attention: a new payment claim, an order waiting
 * for a stock check, or a wallet refund to send. Checks the database every 20 seconds, and remembers
 * what it already announced in telegram_notified. Does nothing unless both settings are present.
 */
@Component
public class TelegramNotifier {

    private static final Logger log = LoggerFactory.getLogger(TelegramNotifier.class);
    private static final int BATCH = 5;

    // The same expression is used to build the key and to test it, so a swapped order (new updated_at) is announced again.
    private static final String ORDER_KEY = "'order:' || o.id || ':' || floor(extract(epoch from o.updated_at) * 1000)::bigint";

    private static final String CLAIMS_SQL =
        "select 'claim:' || c.id as nkey, c.coin, c.amount_usd, u.email "
            + "from payment_claims c join users u on u.id = c.user_id "
            + "where c.status = 'PENDING' "
            + "and not exists (select 1 from telegram_notified n where n.nkey = 'claim:' || c.id) "
            + "order by c.created_at limit " + BATCH;

    private static final String ORDERS_SQL =
        "select " + ORDER_KEY + " as nkey, o.reference, o.total, u.email, "
            + "(select string_agg(oi.name || ' x' || oi.qty, ', ') from order_items oi where oi.order_id = o.id) as items "
            + "from orders o join users u on u.id = o.user_id "
            + "where o.status = 'PENDING' "
            + "and not exists (select 1 from telegram_notified n where n.nkey = " + ORDER_KEY + ") "
            + "order by o.updated_at limit " + BATCH;

    private static final String REFUNDS_SQL =
        "select 'refund:' || o.id as nkey, o.reference, o.total, o.refund_coin, u.email "
            + "from orders o join users u on u.id = o.user_id "
            + "where o.status = 'REFUND_REQUESTED' "
            + "and not exists (select 1 from telegram_notified n where n.nkey = 'refund:' || o.id) "
            + "order by o.updated_at limit " + BATCH;

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final String token;
    private final String chatId;
    private final String adminUrl;
    private final boolean enabled;

    public TelegramNotifier(
            JdbcTemplate jdbc,
            ObjectMapper mapper,
            AppProperties props,
            @Value("${TELEGRAM_BOT_TOKEN:}") String token,
            @Value("${TELEGRAM_CHAT_ID:}") String chatId) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.token = token.trim();
        this.chatId = chatId.trim();
        this.adminUrl = props.frontendOrigin() + "/admin";
        this.enabled = !this.token.isEmpty() && !this.chatId.isEmpty();
        if (enabled) {
            log.info("Telegram notifications are on.");
        } else {
            log.info("Telegram notifications are off (set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to turn them on).");
        }
    }

    @Scheduled(initialDelay = 30_000, fixedDelay = 20_000)
    public void poll() {
        if (!enabled) {
            return;
        }
        try {
            for (Map<String, Object> r : jdbc.queryForList(CLAIMS_SQL)) {
                String text = "\uD83D\uDCB0 New payment claim\n"
                    + money(r.get("amount_usd")) + " in " + r.get("coin") + " from " + r.get("email")
                    + "\nReview: " + adminUrl;
                if (!deliver((String) r.get("nkey"), text)) {
                    return;
                }
            }
            for (Map<String, Object> r : jdbc.queryForList(ORDERS_SQL)) {
                String text = "\uD83D\uDED2 Order needs a stock check\n"
                    + r.get("reference") + " \u00B7 " + money(r.get("total")) + " \u00B7 " + r.get("email")
                    + "\nItems: " + r.get("items")
                    + "\nReview: " + adminUrl;
                if (!deliver((String) r.get("nkey"), text)) {
                    return;
                }
            }
            for (Map<String, Object> r : jdbc.queryForList(REFUNDS_SQL)) {
                String text = "\u21A9\uFE0F Wallet refund requested\n"
                    + r.get("reference") + " \u00B7 " + money(r.get("total")) + " in " + r.get("refund_coin")
                    + " \u00B7 " + r.get("email")
                    + "\nSee the address and send it: " + adminUrl;
                if (!deliver((String) r.get("nkey"), text)) {
                    return;
                }
            }
        } catch (Exception e) {
            log.warn("Telegram check failed: {}", e.getClass().getSimpleName());
        }
    }

    /** Sends the message, and only if that worked remembers it, so a failed send is retried next time. */
    private boolean deliver(String nkey, String text) {
        if (!send(text)) {
            return false;
        }
        jdbc.update("insert into telegram_notified (nkey) values (?) on conflict do nothing", nkey);
        return true;
    }

    private boolean send(String text) {
        try {
            String body = mapper.writeValueAsString(
                Map.of("chat_id", chatId, "text", text, "disable_web_page_preview", true));
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.telegram.org/bot" + token + "/sendMessage"))
                .timeout(Duration.ofSeconds(15))
                .header("Content-Type", "application/json")
                .POST(BodyPublishers.ofString(body))
                .build();
            HttpResponse<Void> res = http.send(req, HttpResponse.BodyHandlers.discarding());
            if (res.statusCode() == 200) {
                return true;
            }
            log.warn("Telegram rejected a message (HTTP {}). Check the bot token and chat id.", res.statusCode());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (Exception e) {
            // Never log the exception itself: its text can contain the URL with the bot token.
            log.warn("Telegram send failed: {}", e.getClass().getSimpleName());
        }
        return false;
    }

    private static String money(Object v) {
        return v instanceof Number n ? String.format("$%,.2f", n.doubleValue()) : String.valueOf(v);
    }
}
