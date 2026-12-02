package com.darksauce.market.shop;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** The only place that changes users.balance. Every change also writes a balance_ledger row. */
@Service
public class LedgerService {

    private final JdbcTemplate jdbc;

    public LedgerService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /**
     * Adds delta to the balance (negative = charge). Returns the new balance, or empty if it
     * would drop below zero (nothing is changed in that case). Call inside a transaction.
     */
    public Optional<BigDecimal> apply(UUID userId, BigDecimal delta, String type, String refType, UUID refId, String note) {
        List<BigDecimal> rows = jdbc.queryForList(
            "update users set balance = balance + ?, updated_at = now() "
                + "where id = ? and balance + ? >= 0 returning balance",
            BigDecimal.class, delta, userId, delta);
        if (rows.isEmpty()) {
            return Optional.empty();
        }
        BigDecimal after = rows.get(0);
        jdbc.update(
            "insert into balance_ledger (user_id, type, amount, balance_after, ref_type, ref_id, note) "
                + "values (?, ?, ?, ?, ?, ?, ?)",
            userId, type, delta, after, refType, refId, note);
        return Optional.of(after);
    }
}
