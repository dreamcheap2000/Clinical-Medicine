package org.phcep.adapter.interop;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import org.junit.jupiter.api.Test;

class InteropEnvelopeCodecTest {
    private static final String SOURCE = "TCH-HIS";
    private static final long NOW = Instant.parse("2026-11-30T00:00:00Z").toEpochMilli();

    @Test
    void verifiesExactSignedBodySourceAndContentType() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        InteropEnvelopeCodec codec = codec(mapper);
        String body = "{\"resourceType\":\"Patient\"}";
        byte[] envelope = codec.fresh(SOURCE, "MSG-1", NOW,
                "7a8cc7ec-38eb-4b71-ae02-cf31c5e11111", "application/fhir+json",
                body.getBytes(StandardCharsets.UTF_8));
        InteropEnvelopeCodec.AuthenticatedEnvelope result =
                codec.verify(envelope, "application/fhir+json");
        assertEquals(SOURCE, result.source());
        assertEquals(body, new String(result.body(), StandardCharsets.UTF_8));
        assertFalse(result.messageHash().contains("MSG-1"));

        ObjectNode tampered = (ObjectNode) mapper.readTree(envelope);
        tampered.put("rawBody", java.util.Base64.getEncoder()
                .encodeToString("{\"resourceType\":\"Bundle\"}".getBytes(StandardCharsets.UTF_8)));
        assertEquals("INTEROP_AUTHENTICATION_FAILED", assertThrows(InteropValidationException.class,
                () -> codec.verify(mapper.writeValueAsBytes(tampered), "application/fhir+json")).code());
        assertEquals("INTEROP_CONTENT_TYPE_MISMATCH", assertThrows(InteropValidationException.class,
                () -> codec.verify(envelope, "application/hl7-v2")).code());
    }

    @Test
    void rejectsExpiredUnlistedAndOversizedEnvelopes() throws Exception {
        ObjectMapper mapper = new ObjectMapper();
        InteropEnvelopeCodec codec = codec(mapper);
        byte[] old = codec.fresh(SOURCE, "MSG-2", NOW - 300001,
                "7a8cc7ec-38eb-4b71-ae02-cf31c5e11111", "application/fhir+json",
                new byte[] { 123, 125 });
        assertEquals("INTEROP_AUTHENTICATION_FAILED", assertThrows(InteropValidationException.class,
                () -> codec.verify(old, "application/fhir+json")).code());
        byte[] unlisted = codec.fresh("OTHER-HIS", "MSG-3", NOW,
                "7a8cc7ec-38eb-4b71-ae02-cf31c5e11111", "application/fhir+json",
                new byte[] { 123, 125 });
        assertEquals("INTEROP_SOURCE_NOT_ALLOWED", assertThrows(InteropValidationException.class,
                () -> codec.verify(unlisted, "application/fhir+json")).code());
        assertEquals("INTEROP_ENVELOPE_TOO_LARGE", assertThrows(InteropValidationException.class,
                () -> codec.verify(new byte[InteropEnvelopeCodec.MAX_ENVELOPE + 1],
                        "application/fhir+json")).code());
    }

    @Test
    void disabledConfigurationFailsClosed() {
        InteropConfiguration disabled = new InteropConfiguration(
                false, new byte[0], new byte[0], Set.of(), "1.0.0");
        InteropEnvelopeCodec codec = new InteropEnvelopeCodec(new ObjectMapper(), disabled,
                Clock.fixed(Instant.ofEpochMilli(NOW), ZoneOffset.UTC));
        assertEquals("INTEROPERABILITY_DISABLED", assertThrows(InteropValidationException.class,
                () -> codec.verify(new byte[1], "application/fhir+json")).code());
    }

    private InteropEnvelopeCodec codec(ObjectMapper mapper) {
        InteropConfiguration configuration = new InteropConfiguration(
                true, "test-only-interop-signing-key-32-bytes".getBytes(StandardCharsets.UTF_8),
                "test-only-pseudonym-key-32-bytes-min".getBytes(StandardCharsets.UTF_8),
                Set.of(SOURCE), "1.0.0");
        return new InteropEnvelopeCodec(mapper, configuration,
                Clock.fixed(Instant.ofEpochMilli(NOW), ZoneOffset.UTC));
    }
}
