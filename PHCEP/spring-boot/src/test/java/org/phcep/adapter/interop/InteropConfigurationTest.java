package org.phcep.adapter.interop;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class InteropConfigurationTest {
    @Test
    void disabledByDefaultRequiresNoSecrets() {
        InteropConfiguration config = InteropConfiguration.from(new MockEnvironment());
        assertFalse(config.enabled());
        assertEquals(0, config.signingSecret().length);
    }

    @Test
    void enabledRequiresDistinctSecretsAndExactAllowlistedSources() {
        MockEnvironment environment = new MockEnvironment()
                .withProperty("PHCEP_INTEROPERABILITY_ENABLED", "true")
                .withProperty("LINE_CHANNEL_SECRET", "line-secret-distinct-and-not-reused")
                .withProperty("GATEWAY_SIGNING_SECRET", "gateway-secret-distinct-and-not-reused")
                .withProperty("PHCEP_INTEROPERABILITY_SIGNING_SECRET",
                        "interop-signing-secret-at-least-32-characters")
                .withProperty("PHCEP_INTEROPERABILITY_PSEUDONYM_SECRET",
                        "interop-pseudonym-secret-at-least-32-characters")
                .withProperty("PHCEP_INTEROPERABILITY_ALLOWED_SOURCES", "TCH-HIS,TCH-PACS");
        InteropConfiguration config = InteropConfiguration.from(environment);
        assertTrue(config.enabled());
        assertEquals(2, config.allowedSources().size());
        assertThrows(IllegalStateException.class, () -> InteropConfiguration.from(
                environment.withProperty("PHCEP_INTEROPERABILITY_PSEUDONYM_SECRET",
                        "interop-signing-secret-at-least-32-characters")));
        assertThrows(IllegalStateException.class, () -> InteropConfiguration.from(
                environment.withProperty("PHCEP_INTEROPERABILITY_ALLOWED_SOURCES", "TCH-HIS, bad source")));
        assertThrows(IllegalStateException.class, () -> InteropConfiguration.from(
                environment.withProperty("PHCEP_INTEROPERABILITY_ALLOWED_SOURCES",
                        "REPLACE_HIS_SOURCE")));
    }
}
