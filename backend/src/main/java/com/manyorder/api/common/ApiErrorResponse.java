package com.manyorder.api.common;

import java.time.LocalDateTime;

import com.fasterxml.jackson.annotation.JsonInclude;

public class ApiErrorResponse {

    private LocalDateTime timestamp;
    private int status;
    private String error;
    private String message;
    private String path;
    /** A stable, machine-readable code for errors the client maps to specific
     *  handling. Omitted from the body when absent, so ordinary errors are unchanged. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private String code;

    public ApiErrorResponse(LocalDateTime timestamp, int status, String error, String message, String path) {
        this(timestamp, status, error, message, path, null);
    }

    public ApiErrorResponse(LocalDateTime timestamp, int status, String error, String message, String path, String code) {
        this.timestamp = timestamp;
        this.status = status;
        this.error = error;
        this.message = message;
        this.path = path;
        this.code = code;
    }

    public LocalDateTime getTimestamp() {
        return timestamp;
    }

    public int getStatus() {
        return status;
    }

    public String getError() {
        return error;
    }

    public String getMessage() {
        return message;
    }

    public String getPath() {
        return path;
    }

    public String getCode() {
        return code;
    }
}
