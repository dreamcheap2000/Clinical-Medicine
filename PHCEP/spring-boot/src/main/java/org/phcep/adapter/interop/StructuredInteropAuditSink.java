package org.phcep.adapter.interop;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

final class StructuredInteropAuditSink implements InteropAuditSink {
    private static final Logger LOG = LoggerFactory.getLogger(StructuredInteropAuditSink.class);

    @Override
    public void record(InteropAudit audit) {
        LOG.info("interoperability_audit outcome={} reason={} source={} format={} messageHash={} resourceCount={}",
                audit.outcome(), audit.reason(), audit.source(), audit.format(), audit.messageHash(),
                audit.resourceCount());
    }
}
