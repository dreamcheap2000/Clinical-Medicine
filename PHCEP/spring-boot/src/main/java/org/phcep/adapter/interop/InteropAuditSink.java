package org.phcep.adapter.interop;

@FunctionalInterface
interface InteropAuditSink {
    void record(InteropAudit audit);
}
