package org.phcep.adapter.interop;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/internal/interoperability")
final class InteroperabilityController {
    private static final String FHIR = "application/fhir+json";
    private static final String HL7 = "application/hl7-v2";
    private final InteropConfiguration configuration;
    private final InteropEnvelopeCodec codec;
    private final TwCoreFhirAdapter fhirAdapter;
    private final Hl7v2Adapter hl7Adapter;
    private final InteropAuditSink audit;

    InteroperabilityController(
            InteropConfiguration configuration,
            InteropEnvelopeCodec codec,
            TwCoreFhirAdapter fhirAdapter,
            Hl7v2Adapter hl7Adapter,
            InteropAuditSink audit) {
        this.configuration = configuration;
        this.codec = codec;
        this.fhirAdapter = fhirAdapter;
        this.hl7Adapter = hl7Adapter;
        this.audit = audit;
    }

    @PostMapping(path = "/fhir/normalize",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<?> fhir(HttpServletRequest request) {
        return normalize(request, FHIR);
    }

    @PostMapping(path = "/hl7-v2/normalize",
            consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<?> hl7(HttpServletRequest request) {
        return normalize(request, HL7);
    }

    private ResponseEntity<?> normalize(HttpServletRequest request, String format) {
        if (!configuration.enabled()) {
            audit.record(new InteropAudit("rejected", "INTEROPERABILITY_DISABLED", "UNTRUSTED",
                    format, "", 0));
            return failure(503, "INTEROPERABILITY_DISABLED");
        }
        String source = "UNTRUSTED";
        String hash = "";
        try {
            byte[] body = bounded(request);
            InteropEnvelopeCodec.AuthenticatedEnvelope envelope = codec.verify(body, format);
            source = envelope.source();
            hash = envelope.messageHash();
            NormalizedClinicalExchange result = format.equals(FHIR)
                    ? fhirAdapter.normalize(source, hash, envelope.body())
                    : hl7Adapter.normalize(source, hash, envelope.body());
            audit.record(new InteropAudit("accepted", "OK", source, format, hash,
                    result.resourceCount()));
            return ResponseEntity.ok()
                    .header("Cache-Control", "no-store")
                    .header("Pragma", "no-cache")
                    .body(result);
        } catch (InteropValidationException failure) {
            audit.record(new InteropAudit("rejected", failure.code(), source, format, hash, 0));
            return failure(failure.status(), failure.code());
        } catch (Exception failure) {
            audit.record(new InteropAudit("rejected", "INTEROPERATION_UNAVAILABLE", source,
                    format, hash, 0));
            return failure(500, "INTEROPERATION_UNAVAILABLE");
        }
    }

    private byte[] bounded(HttpServletRequest request) throws IOException, InteropValidationException {
        if (request.getContentLengthLong() > InteropEnvelopeCodec.MAX_ENVELOPE) {
            throw new InteropValidationException(413, "INTEROP_ENVELOPE_TOO_LARGE");
        }
        byte[] body = request.getInputStream().readNBytes(InteropEnvelopeCodec.MAX_ENVELOPE + 1);
        if (body.length > InteropEnvelopeCodec.MAX_ENVELOPE) {
            throw new InteropValidationException(413, "INTEROP_ENVELOPE_TOO_LARGE");
        }
        return body;
    }

    private ResponseEntity<Map<String, Object>> failure(int status, String code) {
        return ResponseEntity.status(status)
                .header("Cache-Control", "no-store")
                .header("Pragma", "no-cache")
                .body(Map.of("ok", false, "error", code));
    }
}
