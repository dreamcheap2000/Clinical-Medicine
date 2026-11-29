package org.phcep.adapter.interop;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

final class InteropEnvelopeCodec {
    static final int MAX_ENVELOPE = 800_000;
    static final long MAX_SKEW_MS = 300_000;
    private final ObjectMapper mapper;
    private final InteropConfiguration configuration;
    private final Clock clock;

    InteropEnvelopeCodec(ObjectMapper mapper, InteropConfiguration configuration, Clock clock) {
        this.mapper = mapper;
        this.configuration = configuration;
        this.clock = clock;
    }

    AuthenticatedEnvelope verify(byte[] envelope, String expectedContentType)
            throws InteropValidationException {
        if (!configuration.enabled()) throw invalid(503, "INTEROPERABILITY_DISABLED");
        if (envelope.length > MAX_ENVELOPE) throw invalid(413, "INTEROP_ENVELOPE_TOO_LARGE");
        try {
            JsonNode node = mapper.reader()
                    .with(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
                    .with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readTree(envelope);
            if (node == null || !node.isObject() || node.size() != 8
                    || !node.path("version").isIntegralNumber()
                    || node.path("version").intValue() != 1
                    || !node.path("source").isTextual()
                    || !node.path("messageId").isTextual()
                    || !node.path("timestamp").isIntegralNumber()
                    || !node.path("nonce").isTextual()
                    || !node.path("contentType").isTextual()
                    || !node.path("rawBody").isTextual()
                    || !node.path("signature").isTextual()) {
                throw invalid(401, "INTEROP_AUTHENTICATION_FAILED");
            }
            String source = node.path("source").textValue();
            if (!source.matches("[A-Za-z0-9._-]{1,80}")) {
                throw invalid(401, "INTEROP_AUTHENTICATION_FAILED");
            }
            String messageId = node.path("messageId").textValue();
            if (!messageId.matches("[A-Za-z0-9._:-]{1,120}")) {
                throw invalid(401, "INTEROP_AUTHENTICATION_FAILED");
            }
            long timestamp = node.path("timestamp").longValue();
            if (!node.path("timestamp").canConvertToLong()
                    || timestamp < clock.millis() - MAX_SKEW_MS
                    || timestamp > clock.millis() + MAX_SKEW_MS) {
                throw invalid(401, "INTEROP_AUTHENTICATION_FAILED");
            }
            String nonce = node.path("nonce").textValue();
            if (!nonce.matches("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}")) {
                throw invalid(401, "INTEROP_AUTHENTICATION_FAILED");
            }
            String contentType = node.path("contentType").textValue();
            if (!expectedContentType.equals(contentType)) {
                throw invalid(400, "INTEROP_CONTENT_TYPE_MISMATCH");
            }
            String rawBody = node.path("rawBody").textValue();
            int maximumBody = maxRawBytes(expectedContentType);
            if (rawBody.length() > ((maximumBody + 2L) / 3) * 4) {
                throw invalid(413, "INTEROP_PAYLOAD_TOO_LARGE");
            }
            String encodedSignature = node.path("signature").textValue();
            if (!encodedSignature.matches("[A-Za-z0-9+/]{43}=")) {
                throw invalid(401, "INTEROP_AUTHENTICATION_FAILED");
            }
            byte[] signature = Base64.getDecoder().decode(encodedSignature);
            byte[] expected = signature(source, messageId, timestamp, nonce, contentType, rawBody);
            if (signature.length != 32 || !MessageDigest.isEqual(signature, expected)) {
                throw invalid(401, "INTEROP_AUTHENTICATION_FAILED");
            }
            if (!configuration.allowedSources().contains(source)) {
                throw invalid(403, "INTEROP_SOURCE_NOT_ALLOWED");
            }
            byte[] body = Base64.getDecoder().decode(rawBody);
            if (body.length > maximumBody
                    || !Base64.getEncoder().encodeToString(body).equals(rawBody)) {
                throw invalid(413, "INTEROP_PAYLOAD_TOO_LARGE");
            }
            return new AuthenticatedEnvelope(source, messageHash(rawBody, source, messageId), body);
        } catch (InteropValidationException failure) {
            throw failure;
        } catch (Exception failure) {
            throw invalid(401, "INTEROP_AUTHENTICATION_FAILED");
        }
    }

    byte[] fresh(String source, String messageId, long timestamp, String nonce, String contentType,
            byte[] rawBody) throws Exception {
        String base64 = Base64.getEncoder().encodeToString(rawBody);
        var node = mapper.createObjectNode();
        node.put("version", 1).put("source", source).put("messageId", messageId)
                .put("timestamp", timestamp).put("nonce", nonce).put("contentType", contentType)
                .put("rawBody", base64)
                .put("signature", Base64.getEncoder().encodeToString(
                        signature(source, messageId, timestamp, nonce, contentType, base64)));
        return mapper.writeValueAsBytes(node);
    }

    private byte[] signature(String source, String messageId, long timestamp, String nonce,
            String contentType, String rawBody) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(configuration.signingSecret(), "HmacSHA256"));
        return mac.doFinal(("1\n" + source + "\n" + messageId + "\n" + timestamp + "\n"
                + nonce + "\n" + contentType + "\n" + rawBody).getBytes(StandardCharsets.UTF_8));
    }

    private String messageHash(String rawBody, String source, String messageId) throws Exception {
        Mac digest = Mac.getInstance("HmacSHA256");
        digest.init(new SecretKeySpec(configuration.pseudonymSecret(), "HmacSHA256"));
        byte[] hash = digest.doFinal((source + "\n" + messageId + "\n" + rawBody)
                .getBytes(StandardCharsets.UTF_8));
        return Base64.getUrlEncoder().withoutPadding().encodeToString(hash);
    }

    private int maxRawBytes(String contentType) {
        return "application/hl7-v2".equals(contentType)
                ? Hl7v2Adapter.MAX_MESSAGE_BYTES : TwCoreFhirAdapter.MAX_RESOURCE_BYTES;
    }

    private static InteropValidationException invalid(int status, String code) {
        return new InteropValidationException(status, code);
    }

    record AuthenticatedEnvelope(String source, String messageHash, byte[] body) {
        AuthenticatedEnvelope {
            body = body.clone();
        }

        @Override
        public byte[] body() {
            return body.clone();
        }
    }
}
