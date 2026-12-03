package com.darksauce.market.payment;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.darksauce.market.auth.AuthUser;
import com.darksauce.market.common.RateLimiter;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api/payments")
public class PaymentController {

    record ClaimRequest(
            @NotBlank @Size(max = 20) String coin,
            @NotNull @DecimalMin("5") @DecimalMax("10000") BigDecimal amountUsd,
            @NotBlank @Size(max = 100) String txid) {
    }

    private static final Pattern HEX64 = Pattern.compile("^[0-9a-fA-F]{64}$");

    /** The coins we accept and what a valid transaction ID looks like for each. */
    private static final Map<String, Pattern> TXID_FORMATS = Map.of(
        "BTC", HEX64,
        "LTC", HEX64,
        "ETH", Pattern.compile("^0x[0-9a-fA-F]{66}$".replace("66", "64")),
        "SOL", Pattern.compile("^[1-9A-HJ-NP-Za-km-z]{80,90}$"));

    /** Hex IDs are stored lower-case so the same transaction can't be submitted twice in different cases. Solana IDs are case-sensitive. */
    private static final Set<String> HEX_COINS = Set.of("BTC", "LTC", "ETH");

    private final PaymentService payments;
    private final RateLimiter limiter;

    public PaymentController(PaymentService payments, RateLimiter limiter) {
        this.payments = payments;
        this.limiter = limiter;
    }

    @PostMapping("/claims")
    public ResponseEntity<?> submit(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody ClaimRequest req) {
        limiter.require("claim:" + me.id(), 5, Duration.ofMinutes(15));

        String coin = req.coin().trim().toUpperCase();
        Pattern format = TXID_FORMATS.get(coin);
        if (format == null) {
            return ResponseEntity.badRequest()
                .body(Map.of("error", "validation", "message", "That coin is not accepted."));
        }
        String txid = req.txid().trim();
        if (!format.matcher(txid).matches()) {
            return ResponseEntity.badRequest()
                .body(Map.of("error", "validation", "message", "Enter a valid " + coin + " transaction ID."));
        }
        if (HEX_COINS.contains(coin)) {
            txid = txid.toLowerCase();
        }

        try {
            UUID id = payments.submit(me.id(), coin, req.amountUsd(), txid);
            return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", id, "status", "PENDING"));
        } catch (DuplicateKeyException e) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("error", "duplicate", "message", "This transaction was already submitted."));
        }
    }

    /** The signed-in user's own claims, newest first. */
    @GetMapping("/claims")
    public List<Map<String, Object>> mine(@AuthenticationPrincipal AuthUser me) {
        return payments.listForUser(me.id());
    }
}
