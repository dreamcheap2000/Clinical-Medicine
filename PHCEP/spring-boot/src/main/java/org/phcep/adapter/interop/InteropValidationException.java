package org.phcep.adapter.interop;

final class InteropValidationException extends Exception {
    private final String code;
    private final int status;

    InteropValidationException(int status, String code) {
        super(code);
        this.status = status;
        this.code = code;
    }

    int status() {
        return status;
    }

    String code() {
        return code;
    }
}
