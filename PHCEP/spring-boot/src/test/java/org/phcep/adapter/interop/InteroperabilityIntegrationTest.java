package org.phcep.adapter.interop;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Arrays;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "GATEWAY_SIGNING_SECRET=test-only-gateway-key-with-32-bytes",
        "LINE_CHANNEL_SECRET=distinct-test-only-line-key",
        "PHCEP_APPS_SCRIPT_URL=https://script.google.com/macros/s/test/exec",
        "PHCEP_INTEROPERABILITY_ENABLED=true",
        "PHCEP_INTEROPERABILITY_SIGNING_SECRET=test-only-interop-signing-key-32-bytes",
        "PHCEP_INTEROPERABILITY_PSEUDONYM_SECRET=test-only-interop-pseudonym-key-32-bytes",
        "PHCEP_INTEROPERABILITY_ALLOWED_SOURCES=TCH-HIS,TCH-PACS",
        "PHCEP_INTEROPERABILITY_TW_CORE_VERSION=1.0.0"})
class InteroperabilityIntegrationTest {
    @LocalServerPort int port;
    @Autowired InteropEnvelopeCodec codec;
    @Autowired ObjectMapper mapper;
    @MockitoBean InteropAuditSink audit;

    @Test
    void authenticatedFhirNormalizationReturnsMinimumNecessaryDataAndNoStoreHeader() throws Exception {
        String payload = """
                {"resourceType":"Bundle",
                 "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Bundle-twcore"]},
                 "type":"collection","entry":[
                  {"resource":{"resourceType":"Patient","id":"PRIVATE-PATIENT",
                    "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Patient-twcore"]},
                    "name":[{"text":"PRIVATE NAME"}]}},
                  {"resource":{"resourceType":"Encounter","id":"PRIVATE-ENCOUNTER",
                    "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Encounter-twcore"]},
                    "status":"in-progress","class":{"system":"http://terminology.hl7.org/CodeSystem/v3-ActCode","code":"EMER"},
                    "subject":{"reference":"Patient/PRIVATE-PATIENT"},
                    "period":{"start":"2026-11-29T10:00:00+08:00"}}},
                  {"resource":{"resourceType":"Observation","id":"PRIVATE-OBSERVATION",
                    "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Observation-laboratoryResult-twcore"]},
                    "status":"final","subject":{"reference":"Patient/PRIVATE-PATIENT"},
                    "encounter":{"reference":"Encounter/PRIVATE-ENCOUNTER"},
                    "code":{"coding":[{"system":"http://loinc.org","code":"8480-6"}]},
                    "valueQuantity":{"value":180,"unit":"mmHg"}}}
                 ]}
                """;
        byte[] envelope = envelope("TCH-HIS", "MSG-1", "application/fhir+json",
                payload.getBytes(StandardCharsets.UTF_8));
        ResponseEntity<String> response = post("/internal/interoperability/fhir/normalize", envelope);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("no-store", response.getHeaders().getFirst("Cache-Control"));
        assertFalse(response.getBody().contains("PRIVATE-PATIENT"));
        assertFalse(response.getBody().contains("PRIVATE-ENCOUNTER"));
        assertFalse(response.getBody().contains("PRIVATE NAME"));
        assertTrue(response.getBody().contains("urn:phcep:patient:"));
        verify(audit).record(argThat(item -> item.outcome().equals("accepted")
                && item.source().equals("TCH-HIS")
                && item.messageHash().length() >= 40
                && item.resourceCount() == 3));
    }

    @Test
    void unsignedOrTamperedEnvelopeNeverReachesParsersAndReturnsFixedError() throws Exception {
        clearInvocations(audit);
        byte[] envelope = envelope("TCH-HIS", "MSG-2", "application/fhir+json",
                "{}".getBytes(StandardCharsets.UTF_8));
        ObjectNode changed = (ObjectNode) mapper.readTree(envelope);
        changed.put("signature", "A".repeat(44));
        ResponseEntity<String> response = post("/internal/interoperability/fhir/normalize",
                mapper.writeValueAsBytes(changed));
        assertEquals(HttpStatus.UNAUTHORIZED, response.getStatusCode());
        assertFalse(response.getBody().contains("rawBody"));
        assertFalse(response.getBody().contains("PRIVATE"));
        assertEquals("INTEROP_AUTHENTICATION_FAILED",
                mapper.readTree(response.getBody()).path("error").textValue());
        verify(audit).record(argThat(item -> item.outcome().equals("rejected")
                && item.reason().equals("INTEROP_AUTHENTICATION_FAILED")));
    }

    @Test
    void hl7EndpointConvertsAnAuthenticatedAdtMessage() throws Exception {
        String hl7 = "MSH|^~\\&|HIS|TCH|PHCEP|TCH|20261130093000+0800||ADT^A01|MSG-3|P|2.5\r"
                + segment("PID", Map.of(3, "P123^^^HOSP^MR", 5, "PRIVATE^NAME")) + "\r"
                + segment("PV1", Map.of(2, "E", 19, "V123^^^HOSP^VN")) + "\r";
        byte[] envelope = envelope("TCH-HIS", "MSG-3", "application/hl7-v2",
                hl7.getBytes(StandardCharsets.UTF_8));
        ResponseEntity<String> response = post("/internal/interoperability/hl7-v2/normalize", envelope);
        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertFalse(response.getBody().contains("P123"));
        assertFalse(response.getBody().contains("V123"));
        assertTrue(response.getBody().contains("Encounter-twcore"));
    }

    private byte[] envelope(String source, String messageId, String contentType, byte[] body)
            throws Exception {
        long now = Clock.systemUTC().millis();
        return codec.fresh(source, messageId, now, "7a8cc7ec-38eb-4b71-ae02-cf31c5e11111",
                contentType, body);
    }

    private ResponseEntity<String> post(String path, byte[] envelope) {
        try {
            HttpRequest request = HttpRequest.newBuilder(
                    URI.create("http://127.0.0.1:" + port + path))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofByteArray(envelope))
                    .build();
            HttpResponse<String> response = HttpClient.newHttpClient().send(request,
                    HttpResponse.BodyHandlers.ofString());
            org.springframework.http.HttpHeaders headers = new org.springframework.http.HttpHeaders();
            response.headers().map().forEach((name, values) ->
                    headers.put(name, new java.util.ArrayList<>(values)));
            return ResponseEntity.status(response.statusCode()).headers(headers).body(response.body());
        } catch (Exception failure) {
            throw new AssertionError(failure);
        }
    }

    private String segment(String name, Map<Integer, String> values) {
        int max = values.keySet().stream().mapToInt(value -> value.intValue()).max().orElse(1);
        String[] fields = new String[max + 1];
        Arrays.fill(fields, "");
        fields[0] = name;
        values.forEach((key, value) -> fields[key] = value);
        return String.join("|", fields);
    }
}
