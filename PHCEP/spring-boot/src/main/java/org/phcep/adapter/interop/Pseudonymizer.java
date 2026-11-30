package org.phcep.adapter.interop;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Base64;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

final class Pseudonymizer {
    private final byte[] key;

    Pseudonymizer(byte[] key) {
        this.key = key.clone();
    }

    String reference(String source, String resourceType, String value) {
        if (value == null || value.isBlank() || value.length() > 256
                || !value.matches("[A-Za-z0-9._~!$&'()*+,;=:@/-]{1,256}")) {
            throw new IllegalArgumentException("INVALID_REFERENCE");
        }
        return digest(source, resourceType, value);
    }

    String value(String source, String namespace, String value) {
        if (value == null || value.isBlank() || value.length() > 512
                || value.chars().anyMatch(c -> c < 32 && c != 9 || c == 127)) {
            throw new IllegalArgumentException("INVALID_IDENTIFIER");
        }
        return digest(source, namespace, value);
    }

    private String digest(String source, String resourceType, String value) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            byte[] digest = mac.doFinal((source + "\n" + resourceType + "\n" + value)
                    .getBytes(StandardCharsets.UTF_8));
            return "urn:phcep:" + resourceType.toLowerCase(Locale.ROOT) + ":"
                    + Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
        } catch (GeneralSecurityException impossible) {
            throw new IllegalStateException("HMAC unavailable");
        }
    }
}
