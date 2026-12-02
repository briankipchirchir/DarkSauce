package com.darksauce.market.shop;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.darksauce.market.auth.AuthUser;
import com.darksauce.market.common.RateLimiter;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

@RestController
@RequestMapping("/api")
public class OrderController {

    record LineReq(@Positive long productId, @Min(1) @Max(99) int qty) { }

    record PlaceRequest(@NotEmpty @Size(max = 20) List<@Valid LineReq> items) { }

    record SwapRequest(@Positive long productId) { }

    record RefundRequest(
            @NotBlank @Pattern(regexp = "BALANCE|WALLET") String mode,
            @Size(max = 20) String coin,
            @Size(max = 200) String address) { }

    private final OrderService orders;
    private final RateLimiter limiter;

    public OrderController(OrderService orders, RateLimiter limiter) {
        this.orders = orders;
        this.limiter = limiter;
    }

    @ExceptionHandler(ShopException.class)
    ResponseEntity<Map<String, Object>> shop(ShopException e) {
        return e.toResponse();
    }

    /** Current stock per product, so the shop can show "Sold out" from the server's numbers. */
    @GetMapping("/products/stock")
    public List<Map<String, Object>> stock() {
        return orders.stockLevels();
    }

    @GetMapping("/orders")
    public List<Map<String, Object>> mine(@AuthenticationPrincipal AuthUser me) {
        return orders.listForUser(me.id());
    }

    @PostMapping("/orders")
    public ResponseEntity<Map<String, Object>> place(@AuthenticationPrincipal AuthUser me, @Valid @RequestBody PlaceRequest req) {
        limiter.require("order:" + me.id(), 20, Duration.ofMinutes(10));
        List<OrderService.Line> lines = req.items().stream()
            .map(l -> new OrderService.Line(l.productId(), l.qty()))
            .toList();
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("references", orders.place(me.id(), lines)));
    }

    @GetMapping("/orders/{id}/alternatives")
    public List<Map<String, Object>> alternatives(@AuthenticationPrincipal AuthUser me, @PathVariable UUID id) {
        return orders.alternatives(me.id(), id);
    }

    @PostMapping("/orders/{id}/swap")
    public Map<String, Object> swap(@AuthenticationPrincipal AuthUser me, @PathVariable UUID id, @Valid @RequestBody SwapRequest req) {
        return orders.swap(me.id(), id, req.productId());
    }

    @PostMapping("/orders/{id}/refund")
    public Map<String, Object> refund(@AuthenticationPrincipal AuthUser me, @PathVariable UUID id, @Valid @RequestBody RefundRequest req) {
        return orders.refund(me.id(), id, req.mode(), req.coin(), req.address());
    }
}
