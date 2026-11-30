package org.phcep.adapter.interop;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class Hl7v2AdapterTest {
    private Hl7v2Adapter adapter;

    @BeforeEach
    void setup() {
        ObjectMapper mapper = new ObjectMapper();
        adapter = new Hl7v2Adapter(
                new Pseudonymizer("test-only-pseudonym-key-32-bytes-min".getBytes(StandardCharsets.UTF_8)),
                TwCoreContract.load(mapper));
    }

    @Test
    void mapsOruR01ToSafeTwCoreSubsetWithoutNamesOrDirectIdentifiers() throws Exception {
        String oru = msh("ORU^R01") + "\r" +
                segment("PID", Map.of(3, "PRIVATE-PATIENT^^^HOSP^MR", 5, "PRIVATE^NAME")) + "\r" +
                segment("PV1", Map.of(2, "E", 19, "PRIVATE-VISIT^^^HOSP^VN")) + "\r" +
                segment("OBR", Map.of(4, "PANEL^Stroke panel^LN", 7, "20261129100100+0800",
                        25, "F")) + "\r" +
                segment("OBX", Map.of(2, "NM", 3, "8480-6^Systolic BP^LN", 5, "180",
                        6, "mm[Hg]^mmHg^UCUM", 11, "F", 14, "20261129100200+0800")) + "\r" +
                segment("OBX", Map.of(2, "TX", 3, "NOTE^Narrative^LOCAL", 5, "PRIVATE NARRATIVE", 11, "F"));
        NormalizedClinicalExchange result = adapter.normalize("TCH-HIS", "message-safe-hash",
                oru.getBytes(StandardCharsets.UTF_8));
        assertEquals(1, result.observations().size());
        assertEquals("8480-6", result.observations().get(0).code().code());
        assertEquals("180", result.observations().get(0).numericValue().toPlainString());
        assertEquals(1, result.omittedTextCount());
        assertEquals(1, result.diagnosticReports().size());
        assertEquals("final", result.diagnosticReports().get(0).status());
        assertTrue(result.patientReference().startsWith("urn:phcep:patient:"));
        String serialized = new ObjectMapper().writeValueAsString(result);
        assertFalse(serialized.contains("PRIVATE-PATIENT"));
        assertFalse(serialized.contains("PRIVATE-VISIT"));
        assertFalse(serialized.contains("PRIVATE NARRATIVE"));
        assertFalse(serialized.contains("PRIVATE^NAME"));
    }

    @Test
    void mapsAdtAndClinicalCodesToAnEncounterWithoutRejectingRoutineCodes() throws Exception {
        String adt = msh("ADT^A01") + "\r" +
                segment("PID", Map.of(3, "A123^^^HOSP^MR")) + "\r" +
                segment("PV1", Map.of(2, "I", 19, "V123^^^HOSP^VN", 44, "20261129100000+0800")) + "\r" +
                segment("DG1", Map.of(3, "I63.9^Cerebral infarction^I10")) + "\r" +
                segment("PR1", Map.of(3, "03CG0ZZ^Extirpation^I10P"));
        NormalizedClinicalExchange result = adapter.normalize("TCH-HIS", "adt-hash",
                adt.getBytes(StandardCharsets.UTF_8));
        assertEquals("IMP", result.encounter().classCode());
        assertEquals("in-progress", result.encounter().status());
        assertEquals("I63.9", result.conditions().get(0).code());
        assertEquals("http://hl7.org/fhir/sid/icd-10-cm", result.conditions().get(0).system());
        assertEquals("03CG0ZZ", result.procedures().get(0).code());
    }

    @Test
    void rejectsMalformedUnsupportedAndAmbiguousMessages() {
        assertCode("NOT-HL7", "HL7_MSH_REQUIRED");
        String base = msh("ADT^A01") + "\r" +
                segment("PID", Map.of(3, "A123^^^HOSP^MR")) + "\r" +
                segment("PV1", Map.of(2, "E", 19, "V123^^^HOSP^VN"));
        assertCode(base.replace("ADT^A01", "MDM^T02"), "HL7_MESSAGE_TYPE_UNSUPPORTED");
        assertCode(base.replace("MSG001|P|2.5", "MSG001|P|1"), "HL7_MESSAGE_HEADER_INVALID");
        assertCode(base.replace("A123^^^HOSP^MR", "A123"), "HL7_PATIENT_ID_REQUIRED");
        assertCode(msh("ADT^A01") + "\r" +
                segment("PID", Map.of(3, "A123^^^HOSP^MR")) + "\r" +
                segment("PV1", Map.of(2, "E", 19, "V123^^^HOSP^VN", 44, "202699991200")),
                "HL7_DATE_INVALID");
        assertCode(base + "\rZDS|unexpected", "HL7_SEGMENT_UNSUPPORTED");
    }

    private String msh(String messageType) {
        return "MSH|^~\\&|HIS|TCH|PHCEP|TCH|20261130093000+0800||" +
                messageType + "|MSG001|P|2.5";
    }

    private String segment(String name, Map<Integer, String> values) {
        int max = values.keySet().stream().mapToInt(value -> value.intValue()).max().orElse(1);
        String[] fields = new String[max + 1];
        Arrays.fill(fields, "");
        fields[0] = name;
        values.forEach((key, value) -> fields[key] = value);
        return String.join("|", fields);
    }

    private void assertCode(String input, String code) {
        InteropValidationException error = assertThrows(InteropValidationException.class, () ->
                adapter.normalize("TCH-HIS", "safe-hash", input.getBytes(StandardCharsets.UTF_8)));
        assertEquals(code, error.code());
    }
}
