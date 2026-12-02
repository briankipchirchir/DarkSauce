package com.darksauce.market.shop;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.darksauce.market.auth.AuthUser;

/** Protected by SecurityConfig: /api/admin/** requires ROLE_ADMIN. */
@RestController
@RequestMapping("/api/admin/orders")
public class AdminOrderController {

    private static final List<String> STATUSES =
        List.of("PENDING", "ACTION_REQUIRED", "REFUND_REQUESTED", "COMPLETED", "REFUNDED", "CANCELLED");

    private final OrderService orders;

    public AdminOrderController(OrderService orders) {
        this.orders = orders;
    }

    @GetMapping
    public ResponseEntity<?> list(@RequestParam(defaultValue = "PENDING") String status) {
        String s = status.toUpperCase();
        if (!STATUSES.contains(s)) {
            return ResponseEntity.badRequest().body(Map.of("error", "validation", "message", "Unknown status."));
        }
        return ResponseEntity.ok(orders.listByStatus(s));
    }

    @PostMapping("/{id}/fulfill")
    public ResponseEntity<?> fulfill(@AuthenticationPrincipal AuthUser admin, @PathVariable UUID id) {
        return result(orders.fulfill(admin.id(), id), "COMPLETED");
    }

    @PostMapping("/{id}/unavailable")
    public ResponseEntity<?> unavailable(@AuthenticationPrincipal AuthUser admin, @PathVariable UUID id) {
        return result(orders.markUnavailable(admin.id(), id), "ACTION_REQUIRED");
    }

    @PostMapping("/{id}/refunded")
    public ResponseEntity<?> refunded(@AuthenticationPrincipal AuthUser admin, @PathVariable UUID id) {
        return result(orders.markRefunded(admin.id(), id), "REFUNDED");
    }

    private ResponseEntity<?> result(boolean ok, String status) {
        if (!ok) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("error", "wrong_state", "message", "Order not found or not in the right state."));
        }
        return ResponseEntity.ok(Map.of("status", status));
    }
}
