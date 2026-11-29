package org.phcep.adapter.interop;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import org.springframework.core.env.Environment;

record InteropConfiguration(
        boolean enabled,
        byte[] signingSecret,
        byte[] pseudonymSecret,
        Set<String> allowedSources,
        String twCoreVersion) {

    InteropConfiguration {
        signingSecret = signingSecret.clone();
        pseudonymSecret = pseudonymSecret.clone();
        allowedSources = Set.copyOf(allowedSources);
    }

    @Override
    public byte[] signingSecret() {
        return signingSecret.clone();
    }

    @Override
    public byte[] pseudonymSecret() {
        return pseudonymSecret.clone();
    }

    static InteropConfiguration from(Environment environment) {
        String enabledValue = environment.getProperty("PHCEP_INTEROPERABILITY_ENABLED", "false");
        if (!Set.of("true", "false").contains(enabledValue)) {
            throw new IllegalStateException("PHCEP_INTEROPERABILITY_ENABLED must be true or false");
        }
        if (enabledValue.equals("false")) {
            return new InteropConfiguration(false, new byte[0], new byte[0], Set.of(), "1.0.0");
        }
        String signing = environment.getProperty("PHCEP_INTEROPERABILITY_SIGNING_SECRET");
        String pseudonym = environment.getProperty("PHCEP_INTEROPERABILITY_PSEUDONYM_SECRET");
        if (!validSecret(signing) || !validSecret(pseudonym) || signing.equals(pseudonym)) {
            throw new IllegalStateException("Distinct interoperability signing and pseudonym secrets are required");
        }
        String line = environment.getProperty("LINE_CHANNEL_SECRET", "");
        String gateway = environment.getProperty("GATEWAY_SIGNING_SECRET", "");
        if (Set.of(signing, pseudonym).stream().anyMatch(value -> value.equals(line) || value.equals(gateway))) {
            throw new IllegalStateException("Interoperability secrets must differ from LINE and gateway secrets");
        }
        String sourcesValue = environment.getProperty("PHCEP_INTEROPERABILITY_ALLOWED_SOURCES");
        if (sourcesValue == null || sourcesValue.isBlank()
                || sourcesValue.toUpperCase(Locale.ROOT).contains("REPLACE")) {
            throw new IllegalStateException("PHCEP_INTEROPERABILITY_ALLOWED_SOURCES is required");
        }
        Set<String> sources = new LinkedHashSet<>();
        Arrays.stream(sourcesValue.split(",")).map(value -> value.trim()).forEach(source -> {
            if (!source.matches("[A-Za-z0-9._-]{1,80}")) {
                throw new IllegalStateException("Invalid interoperability source name");
            }
            sources.add(source);
        });
        if (sources.isEmpty()) {
            throw new IllegalStateException("At least one interoperability source is required");
        }
        String version = environment.getProperty("PHCEP_INTEROPERABILITY_TW_CORE_VERSION", "1.0.0");
        if (!"1.0.0".equals(version)) {
            throw new IllegalStateException("Only TW Core 1.0.0 is supported");
        }
        byte[] signingKey = signing.getBytes(StandardCharsets.UTF_8);
        byte[] pseudonymKey = decodeSecret(pseudonym);
        if (MessageDigest.isEqual(signingKey, pseudonymKey)) {
            throw new IllegalStateException("Signing and pseudonym secrets must have distinct key bytes");
        }
        return new InteropConfiguration(true, signingKey, pseudonymKey, Set.copyOf(sources), version);
    }

    private static boolean validSecret(String value) {
        if (value == null || value.length() < 32 || value.getBytes(StandardCharsets.UTF_8).length < 32
                || value.matches(".*\\s.*") || value.toUpperCase(Locale.ROOT).contains("REPLACE")) {
            return false;
        }
        return true;
    }

    private static byte[] decodeSecret(String value) {
        try {
            byte[] decoded = Base64.getDecoder().decode(value);
            if (decoded.length == 32 && Base64.getEncoder().encodeToString(decoded).equals(value)) {
                return decoded;
            }
        } catch (IllegalArgumentException ignored) {
            // A 32-character non-base64 random secret is accepted below.
        }
        return value.getBytes(StandardCharsets.UTF_8);
    }
}
