package com.manyorder.api.common;

/**
 * An exception that carries a stable, machine-readable error code. The global
 * handler copies the code into the error body ({@link ApiErrorResponse#getCode()})
 * so a client can map the error to specific handling rather than parsing a message.
 */
public interface ErrorCoded {
    String errorCode();
}
