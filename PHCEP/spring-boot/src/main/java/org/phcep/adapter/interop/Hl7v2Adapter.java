package org.phcep.adapter.interop;

import java.math.BigDecimal;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Year;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class Hl7v2Adapter {
    static final int MAX_MESSAGE_BYTES = 256 * 1024;
    private static final int MAX_SEGMENTS = 300;
    private static final int MAX_FIELDS = 80;
    private static final int MAX_FIELD_LENGTH = 4096;
    private static final Set<String> ADT_EVENTS = Set.of("A01", "A02", "A03", "A04", "A08");
    private final Pseudonymizer pseudonymizer;
    private final TwCoreContract contract;

    Hl7v2Adapter(Pseudonymizer pseudonymizer, TwCoreContract contract) {
        this.pseudonymizer = pseudonymizer;
        this.contract = contract;
    }

    NormalizedClinicalExchange normalize(String source, String messageHash, byte[] body)
            throws InteropValidationException {
        if (body.length > MAX_MESSAGE_BYTES) throw invalid(413, "HL7_PAYLOAD_TOO_LARGE");
        String message;
        try {
            message = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(body)).toString();
        } catch (Exception failure) {
            throw invalid(400, "HL7_INVALID_UTF8");
        }
        if (message.length() == 0 || message.chars().anyMatch(ch ->
                ch < 32 && ch != 9 && ch != 10 && ch != 13 || ch == 127)) {
            throw invalid(400, "HL7_CONTROL_CHARACTER_FORBIDDEN");
        }
        message = message.replace("\r\n", "\r").replace('\n', '\r').strip();
        String[] lines = message.split("\r", -1);
        if (lines.length > MAX_SEGMENTS || !lines[0].startsWith("MSH")
                || lines[0].length() < 8) throw invalid(400, "HL7_MSH_REQUIRED");
        char fieldSeparator = lines[0].charAt(3);
        String encoding = lines[0].substring(4, 8);
        if (encoding.length() != 4 || fieldSeparator == '\\') {
            throw invalid(400, "HL7_SEPARATOR_INVALID");
        }
        char component = encoding.charAt(0);
        char repetition = encoding.charAt(1);
        char escape = encoding.charAt(2);
        char subcomponent = encoding.charAt(3);
        if (component == repetition || component == escape || repetition == escape
                || new String(new char[] { fieldSeparator, component, repetition, escape, subcomponent })
                .chars().distinct().count() != 5) {
            throw invalid(400, "HL7_SEPARATOR_INVALID");
        }

        List<String[]> segments = new ArrayList<>();
        Map<String, Integer> counts = new HashMap<>();
        for (String line : lines) {
            if (line.isEmpty()) continue;
            String[] fields = line.split(java.util.regex.Pattern.quote(String.valueOf(fieldSeparator)), -1);
            if (fields.length > MAX_FIELDS || fields[0].length() != 3
                    || !fields[0].matches("[A-Z][A-Z0-9]{2}")) {
                throw invalid(400, "HL7_SEGMENT_INVALID");
            }
            for (String field : fields) {
                if (field.length() > MAX_FIELD_LENGTH) throw invalid(400, "HL7_FIELD_TOO_LARGE");
            }
            segments.add(fields);
            counts.merge(fields[0], 1, (left, right) -> left + right);
        }
        if (!Integer.valueOf(1).equals(counts.get("MSH")) || !Integer.valueOf(1).equals(counts.get("PID"))) {
            throw invalid(400, "HL7_SINGLE_MSH_PID_REQUIRED");
        }
        if (counts.getOrDefault("PV1", 0) > 1 || counts.getOrDefault("ORC", 0) > 100
                || counts.getOrDefault("OBR", 0) > 100 || counts.getOrDefault("OBX", 0) > 200
                || counts.getOrDefault("DG1", 0) > 100 || counts.getOrDefault("PR1", 0) > 100) {
            throw invalid(400, "HL7_SEGMENT_LIMIT");
        }

        Separators separators = new Separators(fieldSeparator, component, repetition, escape, subcomponent);
        String[] msh = find(segments, "MSH");
        String[] pid = find(segments, "PID");
        String[] pv1 = find(segments, "PV1");
        String trigger = componentValue(mshField(msh, 9), 1, separators.component());
        String event = componentValue(mshField(msh, 9), 2, separators.component());
        String hl7Version = mshField(msh, 12);
        if (mshField(msh, 10).isBlank() || !hl7Version.matches("2\\.[A-Za-z0-9.]{1,8}")) {
            throw invalid(400, "HL7_MESSAGE_HEADER_INVALID");
        }
        if (!"ADT".equals(trigger) && !"ORU".equals(trigger) || event.isBlank()
                || "ADT".equals(trigger) && !ADT_EVENTS.contains(event)
                || "ORU".equals(trigger) && !"R01".equals(event)) {
            throw invalid(400, "HL7_MESSAGE_TYPE_UNSUPPORTED");
        }
        if (pv1 == null) throw invalid(400, "HL7_PV1_REQUIRED");
        String patientKey = field(pid, 3);
        if (patientKey.isBlank()) throw invalid(400, "HL7_PATIENT_ID_REQUIRED");
        String firstPatient = firstRepetition(patientKey, repetition);
        String patientId = componentValue(firstPatient, 1, component);
        String assigningAuthority = componentValue(firstPatient, 4, component);
        if (patientId.isBlank() || assigningAuthority.isBlank()) {
            throw invalid(400, "HL7_PATIENT_ID_REQUIRED");
        }
        String patientReference = pseudonymizer.value(source, "Patient",
                assigningAuthority + "^" + patientId);
        String visitNumber = componentValue(firstRepetition(field(pv1, 19), repetition), 1, component);
        if (visitNumber.isBlank()) throw invalid(400, "HL7_VISIT_ID_REQUIRED");
        String visitAuthority = componentValue(firstRepetition(field(pv1, 19), repetition), 4, component);
        String encounterReference = pseudonymizer.value(source, "Encounter",
                (visitAuthority.isBlank() ? "LOCAL" : visitAuthority) + "^" + visitNumber);
        String eventStatus = encounterStatus(event);
        String classCode = mapEncounterClass(field(pv1, 2));
        String startedAt = hl7DateTime(field(pv1, 44));
        String endedAt = hl7DateTime(field(pv1, 45));
        if ("ADT".equals(trigger) && "A03".equals(event) && endedAt == null) {
            endedAt = hl7DateTime(mshField(msh, 7));
        }
        NormalizedClinicalExchange.Encounter encounter = new NormalizedClinicalExchange.Encounter(
                encounterReference, contract.canonical() + "Encounter-twcore",
                eventStatus, classCode, startedAt, endedAt);

        List<NormalizedClinicalExchange.Coding> conditions = new ArrayList<>();
        List<NormalizedClinicalExchange.Observation> observations = new ArrayList<>();
        List<NormalizedClinicalExchange.Coding> procedures = new ArrayList<>();
        List<NormalizedClinicalExchange.Coding> serviceRequests = new ArrayList<>();
        List<NormalizedClinicalExchange.DiagnosticReport> reports = new ArrayList<>();
        int omittedText = 0;
        int obrIndex = 0;
        String[] currentObr = null;
        List<String> currentResults = new ArrayList<>();
        for (String[] segment : segments) {
            switch (segment[0]) {
                case "DG1" -> addCoding(conditions, hl7Coding(field(segment, 3), separators, source));
                case "PR1" -> addCoding(procedures, hl7Coding(field(segment, 3), separators, source));
                case "OBR" -> {
                    if (currentObr != null) {
                        addReport(reports, source, messageHash, currentObr, currentResults, obrIndex, separators);
                    }
                    obrIndex++;
                    currentObr = segment;
                    currentResults = new ArrayList<>();
                }
                case "OBX" -> {
                    NormalizedClinicalExchange.Observation observation =
                            observation(segment, source, messageHash, separators, encounterReference,
                                    observations.size() + 1);
                    if (observation == null) {
                        omittedText++;
                    } else {
                        observations.add(observation);
                        currentResults.add(observation.resourceReference());
                    }
                }
                case "ORC", "NTE", "AL1", "NK1", "PD1" -> {
                    // These segments are parsed for size and control-character safety but not exported.
                }
                default -> {
                    if (!Set.of("MSH", "EVN", "PID", "PV1").contains(segment[0])) {
                        throw invalid(400, "HL7_SEGMENT_UNSUPPORTED");
                    }
                }
            }
        }
        if (currentObr != null) {
            addReport(reports, source, messageHash, currentObr, currentResults, obrIndex, separators);
        }
        if ("ORU".equals(trigger) && reports.isEmpty()) throw invalid(400, "HL7_OBR_REQUIRED");

        return new NormalizedClinicalExchange(
                1, source, "HL7_V2", messageHash, contract.version(), contract.fhirVersion(),
                patientReference, encounter, List.copyOf(conditions), List.copyOf(observations),
                List.copyOf(procedures), List.copyOf(serviceRequests), List.copyOf(reports),
                List.of(), omittedText, segments.size(),
                "HL7_V2_TO_TW_CORE_MINIMUM_NECESSARY_SUBSET");
    }

    private void addReport(List<NormalizedClinicalExchange.DiagnosticReport> reports, String source,
            String messageHash, String[] obr, List<String> results, int index, Separators separators)
            throws InteropValidationException {
        NormalizedClinicalExchange.Coding code = hl7Coding(field(obr, 4), separators, source);
        String status = switch (field(obr, 25)) {
            case "P" -> "preliminary";
            case "C" -> "corrected";
            case "X" -> "cancelled";
            case "D" -> "entered-in-error";
            case "F" -> "final";
            default -> "unknown";
        };
        reports.add(new NormalizedClinicalExchange.DiagnosticReport(
                pseudonymizer.value(source, "DiagnosticReport", messageHash + "#" + index),
                contract.canonical() + "DiagnosticReport-twcore", status, code,
                hl7DateTime(field(obr, 7)), List.copyOf(results), List.of()));
    }

    private NormalizedClinicalExchange.Observation observation(String[] obx, String source,
            String messageHash, Separators separators, String encounterReference, int index)
            throws InteropValidationException {
        String type = field(obx, 2);
        String raw = field(obx, 5);
        if (raw.isBlank()) return null;
        NormalizedClinicalExchange.Coding code = hl7Coding(field(obx, 3), separators, source);
        BigDecimal numeric = null;
        String unit = null;
        NormalizedClinicalExchange.Coding coded = null;
        if ("NM".equals(type)) {
            numeric = numeric(raw);
            unit = safeOutputText(componentValue(field(obx, 6), 1, separators.component()), 40);
        } else if ("SN".equals(type)) {
            numeric = numeric(componentValue(raw, 2, separators.component()));
            unit = safeOutputText(componentValue(field(obx, 6), 1, separators.component()), 40);
        } else if (Set.of("CWE", "CNE", "CE").contains(type)) {
            coded = hl7Coding(raw, separators, source);
        } else {
            return null;
        }
        String status = switch (field(obx, 11)) {
            case "P" -> "preliminary";
            case "C" -> "corrected";
            case "X" -> "cancelled";
            case "D" -> "entered-in-error";
            case "F", "S", "U" -> "final";
            default -> "unknown";
        };
        return new NormalizedClinicalExchange.Observation(
                pseudonymizer.value(source, "Observation", messageHash + "#" + index),
                contract.canonical() + "Observation-laboratoryResult-twcore",
                status, code, numeric, unit, coded, hl7DateTime(field(obx, 14)), encounterReference);
    }

    private NormalizedClinicalExchange.Coding hl7Coding(String raw, Separators separators, String source)
            throws InteropValidationException {
        String value = firstRepetition(raw, separators.repetition());
        String code = componentValue(value, 1, separators.component());
        String system = componentValue(value, 3, separators.component());
        if (code.isBlank() || system.isBlank() || code.length() > 120 || system.length() > 120) {
            throw invalid(400, "HL7_CODE_REQUIRED");
        }
        String uri = switch (system.toUpperCase()) {
            case "LN", "LN2", "LOINC" -> "http://loinc.org";
            case "ICD10", "I10", "ICD10CM" -> "http://hl7.org/fhir/sid/icd-10-cm";
            case "ICD10PCS", "I10P" -> "http://www.cms.gov/Medicare/Coding/ICD10";
            case "SNM", "SNOMED", "SNOMEDCT" -> "http://snomed.info/sct";
            default -> pseudonymizer.value(source, "hl7-code-system", system);
        };
        if (!code.matches("[A-Za-z0-9._+:/-]{1,120}")) {
            throw invalid(400, "HL7_CODE_INVALID");
        }
        return new NormalizedClinicalExchange.Coding(uri, code);
    }

    private String safeOutputText(String value, int max) throws InteropValidationException {
        if (value.isBlank()) return null;
        if (value.length() > max || value.chars().anyMatch(ch -> ch < 32 || ch == 127)) {
            throw invalid(400, "HL7_TEXT_INVALID");
        }
        return value;
    }

    private BigDecimal numeric(String value) throws InteropValidationException {
        try {
            BigDecimal number = new BigDecimal(value.strip());
            if (number.abs().compareTo(new BigDecimal("1000000000000")) > 0
                    || number.scale() > 20 || number.scale() < -20) {
                throw invalid(400, "HL7_VALUE_OUT_OF_RANGE");
            }
            return number;
        } catch (NumberFormatException failure) {
            throw invalid(400, "HL7_NUMERIC_VALUE_REQUIRED");
        }
    }

    private String hl7DateTime(String value) throws InteropValidationException {
        if (value.isBlank()) return null;
        String zone = "";
        String base = value;
        int zoneIndex = Math.max(value.indexOf('+'), value.indexOf('-'));
        if (zoneIndex >= 8) {
            zone = value.substring(zoneIndex);
            base = value.substring(0, zoneIndex);
            if (!zone.matches("[+-]\\d{4}") || base.length() < 12) {
                throw invalid(400, "HL7_DATE_INVALID");
            }
            zone = zone.substring(0, 3) + ":" + zone.substring(3);
        }
        try {
            return switch (base.length()) {
                case 4 -> Year.parse(base).toString();
                case 6 -> YearMonth.parse(base, DateTimeFormatter.ofPattern("yyyyMM")).toString();
                case 8 -> LocalDate.parse(base, DateTimeFormatter.BASIC_ISO_DATE)
                        .format(DateTimeFormatter.ISO_LOCAL_DATE) + zone;
                case 12 -> LocalDateTime.parse(base, DateTimeFormatter.ofPattern("yyyyMMddHHmm"))
                        .format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm")) + zone;
                case 14 -> LocalDateTime.parse(base, DateTimeFormatter.ofPattern("yyyyMMddHHmmss"))
                        .format(DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss")) + zone;
                default -> throw new DateTimeParseException("HL7 length", base, 0);
            };
        } catch (DateTimeParseException failure) {
            throw invalid(400, "HL7_DATE_INVALID");
        }
    }

    private String encounterStatus(String event) {
        return "A03".equals(event) ? "finished" : "in-progress";
    }

    private String mapEncounterClass(String value) {
        return switch (value) {
            case "I" -> "IMP";
            case "E" -> "EMER";
            case "O" -> "AMB";
            case "P" -> "PRENC";
            default -> "OTHER";
        };
    }

    private void addCoding(List<NormalizedClinicalExchange.Coding> values,
            NormalizedClinicalExchange.Coding value) {
        if (value != null && !values.contains(value)) values.add(value);
    }

    private String[] find(List<String[]> segments, String name) {
        return segments.stream().filter(segment -> segment[0].equals(name)).findFirst().orElse(null);
    }

    private String field(String[] segment, int index) {
        return index < segment.length ? segment[index] : "";
    }

    private String firstRepetition(String value, char repetition) {
        return componentValue(value, 1, repetition);
    }

    private String mshField(String[] segment, int index) {
        return field(segment, index - 1);
    }

    private String componentValue(String value, int index, char separator) {
        String[] values = value.split(java.util.regex.Pattern.quote(String.valueOf(separator)), -1);
        return index >= 1 && index <= values.length ? values[index - 1] : "";
    }

    private static InteropValidationException invalid(int status, String code) {
        return new InteropValidationException(status, code);
    }

    private record Separators(char field, char component, char repetition, char escape, char subcomponent) {}
}
