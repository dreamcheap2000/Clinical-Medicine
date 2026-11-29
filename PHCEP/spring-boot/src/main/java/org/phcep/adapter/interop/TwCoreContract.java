package org.phcep.adapter.interop;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

final class TwCoreContract {
    private static final String RESOURCE =
            "/org/phcep/adapter/interop/twcore-1.0.0.json";
    private final String version;
    private final String fhirVersion;
    private final String canonical;
    private final Map<String, Set<String>> profiles;

    private TwCoreContract(String version, String fhirVersion, String canonical,
            Map<String, Set<String>> profiles) {
        this.version = version;
        this.fhirVersion = fhirVersion;
        this.canonical = canonical;
        this.profiles = profiles;
    }

    static TwCoreContract load(ObjectMapper mapper) {
        try (InputStream input = TwCoreContract.class.getResourceAsStream(RESOURCE)) {
            if (input == null) throw new IOException("TW Core contract missing");
            JsonNode root = mapper.readTree(input);
            if (!"tw.gov.mohw.twcore".equals(root.path("packageId").textValue())
                    || !"1.0.0".equals(root.path("version").textValue())
                    || !"4.0.1".equals(root.path("fhirVersion").textValue())
                    || !"2025-12-10".equals(root.path("releaseDate").textValue())
                    || !"https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/"
                            .equals(root.path("canonical").textValue())
                    || !root.path("profiles").isObject()) {
                throw new IOException("TW Core contract metadata mismatch");
            }
            Map<String, Set<String>> profiles = new HashMap<>();
            root.path("profiles").properties().forEach(entry -> {
                Set<String> urls = new HashSet<>();
                entry.getValue().forEach(id -> urls.add(root.path("canonical").textValue() + id.textValue()));
                profiles.put(entry.getKey(), Set.copyOf(urls));
            });
            return new TwCoreContract(root.path("version").textValue(),
                    root.path("fhirVersion").textValue(), root.path("canonical").textValue(),
                    Map.copyOf(profiles));
        } catch (IOException failure) {
            throw new IllegalStateException("TW Core contract could not be loaded", failure);
        }
    }

    String version() {
        return version;
    }

    String fhirVersion() {
        return fhirVersion;
    }

    String canonical() {
        return canonical;
    }

    Set<String> profiles(String resourceType) {
        return profiles.getOrDefault(resourceType, Set.of());
    }

    boolean allows(String resourceType, String profile) {
        return profiles(resourceType).contains(profile);
    }

    Set<String> supportedResourceTypes() {
        return profiles.keySet();
    }
}
