package org.phcep.adapter.interop;

record InteropAudit(
        String outcome,
        String reason,
        String source,
        String format,
        String messageHash,
        int resourceCount) {}
