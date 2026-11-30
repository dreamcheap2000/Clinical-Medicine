package org.phcep.adapter.interop;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Year;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

final class TwCoreFhirAdapter {
    static final int MAX_RESOURCE_BYTES = 512 * 1024;
    private static final int MAX_ENTRIES = 100;
    private static final int MAX_COMPONENTS = 24;
    private static final Set<String> ENCOUNTER_STATUSES = Set.of(
            "planned", "arrived", "triaged", "in-progress", "onleave", "finished",
            "cancelled", "entered-in-error", "unknown");
    private static final Set<String> OBSERVATION_STATUSES = Set.of(
            "registered", "preliminary", "final", "amended", "corrected", "cancelled",
            "entered-in-error", "unknown");
    private static final Set<String> DIAGNOSTIC_REPORT_STATUSES = Set.of(
            "registered", "partial", "preliminary", "final", "amended", "corrected",
            "appended", "cancelled", "entered-in-error", "unknown");
    private static final Set<String> PROCEDURE_STATUSES = Set.of(
            "preparation", "in-progress", "not-done", "on-hold", "stopped", "completed",
            "entered-in-error", "unknown");
    private static final Set<String> SERVICE_REQUEST_STATUSES = Set.of(
            "draft", "active", "on-hold", "revoked", "completed", "entered-in-error", "unknown");
    private static final Set<String> SERVICE_REQUEST_INTENTS = Set.of(
            "proposal", "plan", "directive", "order", "original-order", "reflex-order",
            "filler-order", "instance-order", "option");
    private static final Set<String> IMAGING_STUDY_STATUSES = Set.of(
            "registered", "available", "cancelled", "entered-in-error", "unknown");
    private final ObjectMapper mapper;
    private final Pseudonymizer pseudonymizer;
    private final TwCoreContract contract;

    TwCoreFhirAdapter(ObjectMapper mapper, Pseudonymizer pseudonymizer, TwCoreContract contract) {
        this.mapper = mapper;
        this.pseudonymizer = pseudonymizer;
        this.contract = contract;
    }

    NormalizedClinicalExchange normalize(String source, String messageHash, byte[] body)
            throws InteropValidationException {
        if (body.length > MAX_RESOURCE_BYTES) throw invalid(413, "FHIR_PAYLOAD_TOO_LARGE");
        JsonNode root;
        try {
            root = mapper.reader()
                    .with(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
                    .with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .readTree(body);
        } catch (Exception failure) {
            throw invalid(400, "FHIR_INVALID_JSON");
        }
        if (root == null || !root.isObject() || !root.path("resourceType").isTextual()) {
            throw invalid(400, "FHIR_RESOURCE_REQUIRED");
        }
        List<JsonNode> resources = resources(root);
        Set<String> patientReferences = new HashSet<>();
        Set<String> encounterReferences = new HashSet<>();
        List<NormalizedClinicalExchange.Coding> conditions = new ArrayList<>();
        List<NormalizedClinicalExchange.Observation> observations = new ArrayList<>();
        List<NormalizedClinicalExchange.Coding> procedures = new ArrayList<>();
        List<NormalizedClinicalExchange.Coding> serviceRequests = new ArrayList<>();
        List<NormalizedClinicalExchange.DiagnosticReport> reports = new ArrayList<>();
        List<NormalizedClinicalExchange.ImagingStudy> studies = new ArrayList<>();
        NormalizedClinicalExchange.Encounter encounter = null;
        boolean sawPatient = false;
        int omittedText = 0;

        for (JsonNode resource : resources) {
            String type = text(resource, "resourceType", 40, true);
            String profile = profile(resource, type);
            String id = resourceId(resource);
            String resourceReference = pseudonymizer.reference(source, type, id);
            rejectEmbeddedPayload(resource, type);
            switch (type) {
                case "Patient" -> {
                    sawPatient = true;
                    patientReferences.add(resourceReference);
                }
                case "Encounter" -> {
                    String patient = referenceSubject(source, resource, true);
                    patientReferences.add(patient);
                    String encounterRef = resourceReference;
                    encounterReferences.add(encounterRef);
                    if (encounter != null) throw invalid(400, "FHIR_MULTIPLE_ENCOUNTERS");
                    encounter = new NormalizedClinicalExchange.Encounter(
                            encounterRef, profile, status(resource, "status", ENCOUNTER_STATUSES),
                            coding(resource.path("class"), "system", "code").code(),
                            date(resource.path("period").path("start")),
                            date(resource.path("period").path("end")));
                }
                case "Condition" -> {
                    patientReferences.add(referenceSubject(source, resource, true));
                    if (!hasCode(resource, "code")) throw invalid(400, "FHIR_CLINICAL_CODE_REQUIRED");
                    conditions.add(code(resource.path("code")));
                }
                case "Observation" -> {
                    String patient = referenceSubject(source, resource, true);
                    patientReferences.add(patient);
                    String encounterReference = optionalEncounter(source, resource.path("encounter"));
                    if (encounterReference != null) encounterReferences.add(encounterReference);
                    String status = status(resource, "status", OBSERVATION_STATUSES);
                    omittedText += observationsFrom(resource, resourceReference, profile, status,
                            encounterReference, observations);
                }
                case "Procedure" -> {
                    patientReferences.add(referenceSubject(source, resource, true));
                    if (!hasCode(resource, "code")) throw invalid(400, "FHIR_CLINICAL_CODE_REQUIRED");
                    status(resource, "status", PROCEDURE_STATUSES);
                    procedures.add(code(resource.path("code")));
                }
                case "ServiceRequest" -> {
                    patientReferences.add(referenceSubject(source, resource, true));
                    if (!hasCode(resource, "code")) throw invalid(400, "FHIR_CLINICAL_CODE_REQUIRED");
                    status(resource, "status", SERVICE_REQUEST_STATUSES);
                    status(resource, "intent", SERVICE_REQUEST_INTENTS);
                    serviceRequests.add(code(resource.path("code")));
                }
                case "DiagnosticReport" -> {
                    patientReferences.add(referenceSubject(source, resource, true));
                    if (!resource.path("conclusion").isMissingNode()
                            || !resource.path("presentedForm").isMissingNode()) omittedText++;
                    List<String> results = referenceList(source, "Observation", resource.path("result"));
                    List<String> imaging = referenceList(source, "ImagingStudy", resource.path("imagingStudy"));
                    reports.add(new NormalizedClinicalExchange.DiagnosticReport(
                            resourceReference, profile, status(resource, "status", DIAGNOSTIC_REPORT_STATUSES),
                            code(resource.path("code")), date(resource.path("effectiveDateTime")),
                            results, imaging));
                }
                case "ImagingStudy" -> {
                    patientReferences.add(referenceSubject(source, resource, true));
                    String encounterReference = optionalEncounter(source, resource.path("encounter"));
                    if (encounterReference != null) encounterReferences.add(encounterReference);
                    studies.add(new NormalizedClinicalExchange.ImagingStudy(
                            resourceReference, profile, status(resource, "status", IMAGING_STUDY_STATUSES),
                            date(resource.path("started")), modalities(resource.path("series"))));
                }
                case "MessageHeader" -> {
                    // Routing metadata is validated by the envelope/profile but not exposed.
                }
                default -> throw invalid(400, "FHIR_UNSUPPORTED_RESOURCE");
            }
        }
        if (!sawPatient || patientReferences.size() != 1) throw invalid(400, "FHIR_ONE_PATIENT_REQUIRED");
        if (encounterReferences.size() != 1 || encounter == null) {
            throw invalid(400, "FHIR_ONE_ENCOUNTER_REQUIRED");
        }
        String patientReference = patientReferences.iterator().next();
        return new NormalizedClinicalExchange(
                1, source, "FHIR_R4_TW_CORE", messageHash, contract.version(), contract.fhirVersion(),
                patientReference, encounter, List.copyOf(conditions), List.copyOf(observations),
                List.copyOf(procedures), List.copyOf(serviceRequests), List.copyOf(reports),
                List.copyOf(studies), omittedText, resources.size(),
                "TW_CORE_PROFILE_AND_MINIMUM_NECESSARY_SUBSET");
    }

    private List<JsonNode> resources(JsonNode root) throws InteropValidationException {
        if (!"Bundle".equals(root.path("resourceType").textValue())) {
            return List.of(root);
        }
        profile(root, "Bundle");
        String type = text(root, "type", 20, true);
        if (!Set.of("collection", "searchset", "message").contains(type)) {
            throw invalid(400, "FHIR_WRITE_BUNDLE_REJECTED");
        }
        JsonNode entries = root.path("entry");
        if (!entries.isArray() || entries.size() == 0 || entries.size() > MAX_ENTRIES) {
            throw invalid(400, "FHIR_BUNDLE_ENTRY_LIMIT");
        }
        List<JsonNode> values = new ArrayList<>();
        for (JsonNode entry : entries) {
            if (!entry.path("request").isMissingNode()) throw invalid(400, "FHIR_WRITE_BUNDLE_REJECTED");
            JsonNode resource = entry.path("resource");
            if (!resource.isObject()) throw invalid(400, "FHIR_BUNDLE_RESOURCE_REQUIRED");
            values.add(resource);
        }
        if ("message".equals(type)) {
            if (values.isEmpty() || !"MessageHeader".equals(values.get(0).path("resourceType").textValue())) {
                throw invalid(400, "FHIR_MESSAGE_HEADER_REQUIRED");
            }
            if (!contract.allows("Bundle", contract.canonical() + "Bundle-message-twcore")
                    || !profile(root, "Bundle").equals(contract.canonical() + "Bundle-message-twcore")) {
                throw invalid(400, "FHIR_MESSAGE_PROFILE_REQUIRED");
            }
        } else if (!profile(root, "Bundle").equals(contract.canonical() + "Bundle-twcore")) {
            throw invalid(400, "FHIR_BUNDLE_PROFILE_REQUIRED");
        }
        return values;
    }

    private String profile(JsonNode resource, String type) throws InteropValidationException {
        JsonNode values = resource.path("meta").path("profile");
        if (!values.isArray() || values.isEmpty()) throw invalid(400, "FHIR_PROFILE_REQUIRED");
        for (JsonNode value : values) {
            if (value.isTextual() && contract.allows(type, value.textValue())) return value.textValue();
        }
        throw invalid(400, "FHIR_UNSUPPORTED_PROFILE");
    }

    private void rejectEmbeddedPayload(JsonNode resource, String type) throws InteropValidationException {
        if (Set.of("Binary", "Media", "DocumentReference").contains(type)) {
            throw invalid(400, "FHIR_EMBEDDED_DATA_FORBIDDEN");
        }
        if (!resource.path("contained").isMissingNode()) throw invalid(400, "FHIR_CONTAINED_FORBIDDEN");
        if (resource.hasNonNull("presentedForm") || resource.hasNonNull("content")) {
            throw invalid(400, "FHIR_EMBEDDED_DATA_FORBIDDEN");
        }
        for (JsonNode value : resource.findValues("data")) {
            if (value.isTextual() && !value.textValue().isBlank()) {
                throw invalid(400, "FHIR_EMBEDDED_DATA_FORBIDDEN");
            }
        }
    }

    private String resourceId(JsonNode resource) throws InteropValidationException {
        String id = text(resource, "id", 64, true);
        if (!id.matches("[A-Za-z0-9\\-.]{1,64}")) throw invalid(400, "FHIR_RESOURCE_ID_INVALID");
        return id;
    }

    private String referenceSubject(String source, JsonNode resource, boolean required)
            throws InteropValidationException {
        JsonNode reference = resource.path("subject").path("reference");
        if (!reference.isTextual() || reference.textValue().isBlank()) {
            if (required) throw invalid(400, "FHIR_SUBJECT_REQUIRED");
            return null;
        }
        return reference(source, "Patient", reference.textValue());
    }

    private String optionalEncounter(String source, JsonNode value) throws InteropValidationException {
        if (value.isMissingNode() || !value.has("reference") || value.path("reference").isNull()) return null;
        if (!value.path("reference").isTextual()) throw invalid(400, "FHIR_ENCOUNTER_REFERENCE_INVALID");
        return reference(source, "Encounter", value.path("reference").textValue());
    }

    private List<String> referenceList(String source, String type, JsonNode values)
            throws InteropValidationException {
        if (values.isMissingNode()) return List.of();
        if (!values.isArray() || values.size() > 100) throw invalid(400, "FHIR_REFERENCE_LIST_INVALID");
        List<String> result = new ArrayList<>();
        for (JsonNode value : values) {
            if (!value.path("reference").isTextual()) throw invalid(400, "FHIR_REFERENCE_INVALID");
            result.add(reference(source, type, value.path("reference").textValue()));
        }
        return List.copyOf(result);
    }

    private String reference(String source, String expectedType, String value)
            throws InteropValidationException {
        if (value.startsWith("http://") || value.startsWith("https://")) {
            throw invalid(400, "FHIR_EXTERNAL_REFERENCE_FORBIDDEN");
        }
        String prefix = expectedType + "/";
        if (!value.startsWith(prefix)) throw invalid(400, "FHIR_REFERENCE_TYPE_INVALID");
        String id = value.substring(prefix.length());
        if (!id.matches("[A-Za-z0-9\\-.]{1,64}")) throw invalid(400, "FHIR_REFERENCE_INVALID");
        return pseudonymizer.reference(source, expectedType, id);
    }

    private int observationsFrom(JsonNode resource, String reference, String profile, String status,
            String encounterReference, List<NormalizedClinicalExchange.Observation> target)
            throws InteropValidationException {
        int omitted = 0;
        String effectiveAt = date(resource.path("effectiveDateTime"));
        NormalizedClinicalExchange.Observation main = observation(
                resource, resource.path("code"), reference, profile, status, effectiveAt, encounterReference);
        if (main != null) target.add(main);
        JsonNode components = resource.path("component");
        if (!components.isMissingNode()) {
            if (!components.isArray() || components.size() > MAX_COMPONENTS) {
                throw invalid(400, "FHIR_OBSERVATION_COMPONENT_LIMIT");
            }
            for (int index = 0; index < components.size(); index++) {
                NormalizedClinicalExchange.Observation component = observation(
                        components.get(index), components.get(index).path("code"),
                        reference + "#" + (index + 1), profile, status, effectiveAt, encounterReference);
                if (component != null) target.add(component);
            }
        }
        if (target.stream().noneMatch(item -> item.resourceReference().startsWith(reference))) omitted++;
        if (resource.hasNonNull("valueString") || resource.hasNonNull("valueMarkdown")) omitted++;
        return omitted;
    }

    private NormalizedClinicalExchange.Observation observation(JsonNode holder, JsonNode codeNode,
            String reference, String profile, String status, String effectiveAt, String encounterReference)
            throws InteropValidationException {
        JsonNode quantity = holder.path("valueQuantity");
        JsonNode coded = holder.path("valueCodeableConcept");
        if (!quantity.isObject() && !coded.isObject()) return null;
        return new NormalizedClinicalExchange.Observation(
                reference, profile, status, code(codeNode),
                quantity.isObject() ? decimal(quantity.path("value")) : null,
                quantity.isObject() ? boundedText(quantity.path("unit"), 40, false) : null,
                coded.isObject() ? code(coded) : null,
                effectiveAt, encounterReference);
    }

    private NormalizedClinicalExchange.Coding code(JsonNode value) throws InteropValidationException {
        return coding(value, "system", "code");
    }

    private NormalizedClinicalExchange.Coding coding(JsonNode value, String systemName, String codeName)
            throws InteropValidationException {
        JsonNode coding = value;
        if (value.path("coding").isArray()) {
            if (value.path("coding").isEmpty()) throw invalid(400, "FHIR_CODING_REQUIRED");
            coding = value.path("coding").get(0);
        }
        String system = boundedText(coding.path(systemName), 256, true);
        String code = boundedText(coding.path(codeName), 120, true);
        if (!system.matches("(http|https|urn):[A-Za-z0-9:/_.?&=#%+-]+")) {
            throw invalid(400, "FHIR_CODE_SYSTEM_INVALID");
        }
        if (!code.matches("[A-Za-z0-9._+:/-]{1,120}")) {
            throw invalid(400, "FHIR_CODE_INVALID");
        }
        return new NormalizedClinicalExchange.Coding(system, code);
    }

    private boolean hasCode(JsonNode resource, String field) {
        JsonNode value = resource.path(field);
        return value.isObject() && value.path("coding").isArray() && !value.path("coding").isEmpty();
    }

    private List<String> modalities(JsonNode series) throws InteropValidationException {
        if (series.isMissingNode() || !series.isArray()) return List.of();
        if (series.size() > 50) throw invalid(400, "FHIR_IMAGING_SERIES_LIMIT");
        List<String> values = new ArrayList<>();
        for (JsonNode item : series) {
            String code = boundedText(item.path("modality").path("code"), 24, false);
            if (code != null && !values.contains(code)) values.add(code);
        }
        return List.copyOf(values);
    }

    private String status(JsonNode resource, String field, Set<String> allowed)
            throws InteropValidationException {
        String value = boundedText(resource.path(field), 40, true);
        if (!allowed.contains(value)) throw invalid(400, "FHIR_STATUS_INVALID");
        return value;
    }

    private BigDecimal decimal(JsonNode value) throws InteropValidationException {
        if (!value.isNumber()) throw invalid(400, "FHIR_NUMERIC_VALUE_REQUIRED");
        BigDecimal number = value.decimalValue();
        if (number.abs().compareTo(new BigDecimal("1000000000000")) > 0
                || number.scale() > 20 || number.scale() < -20) {
            throw invalid(400, "FHIR_VALUE_OUT_OF_RANGE");
        }
        return number;
    }

    private String date(JsonNode value) throws InteropValidationException {
        if (value.isMissingNode() || value.isNull()) return null;
        String text = boundedText(value, 35, true);
        try {
            if (text.matches("\\d{4}")) {
                Year.parse(text);
            } else if (text.matches("\\d{4}-\\d{2}")) {
                YearMonth.parse(text);
            } else if (text.matches("\\d{4}-\\d{2}-\\d{2}")) {
                LocalDate.parse(text);
            } else if (text.matches("\\d{4}-\\d{2}-\\d{2}T.*")) {
                if (text.endsWith("Z") || text.matches(".*[+-]\\d{2}:\\d{2}$")) {
                    DateTimeFormatter.ISO_OFFSET_DATE_TIME.parse(text);
                } else {
                    LocalDateTime.parse(text, DateTimeFormatter.ISO_LOCAL_DATE_TIME);
                }
            } else {
                throw invalid(400, "FHIR_DATE_INVALID");
            }
        } catch (DateTimeParseException failure) {
            throw invalid(400, "FHIR_DATE_INVALID");
        }
        return text;
    }

    private String text(JsonNode parent, String field, int max, boolean required)
            throws InteropValidationException {
        return boundedText(parent.path(field), max, required);
    }

    private String boundedText(JsonNode value, int max, boolean required)
            throws InteropValidationException {
        if (!value.isTextual()) {
            if (required) throw invalid(400, "FHIR_TEXT_REQUIRED");
            return null;
        }
        String text = value.textValue();
        if ((required && text.isBlank()) || text.length() > max
                || text.chars().anyMatch(c -> c < 32 && c != 9 || c == 127)) {
            throw invalid(400, "FHIR_TEXT_INVALID");
        }
        return text;
    }

    private static InteropValidationException invalid(int status, String code) {
        return new InteropValidationException(status, code);
    }
}
