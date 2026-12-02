package com.darksauce.market.shop;

import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

/** A business-rule failure that becomes a JSON error: {"error": code, "message": ..., ...extra}. */
public class ShopException extends RuntimeException {

    private final HttpStatus status;
    private final String code;
    private final Map<String, Object> extra;

    public ShopException(HttpStatus status, String code, String message) {
        this(status, code, message, Map.of());
    }

    public ShopException(HttpStatus status, String code, String message, Map<String, Object> extra) {
        super(message);
        this.status = status;
        this.code = code;
        this.extra = extra;
    }

    public ResponseEntity<Map<String, Object>> toResponse() {
        Map<String, Object> body = new LinkedHashMap<>(extra);
        body.put("error", code);
        body.put("message", getMessage());
        return ResponseEntity.status(status).body(body);
    }
}
