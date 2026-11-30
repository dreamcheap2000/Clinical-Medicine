package org.phcep.adapter.interop;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class TwCoreFhirAdapterTest {
    private ObjectMapper mapper;
    private TwCoreFhirAdapter adapter;

    @BeforeEach
    void setup() {
        mapper = new ObjectMapper();
        TwCoreContract contract = TwCoreContract.load(mapper);
        assertEquals("1.0.0", contract.version());
        assertEquals("4.0.1", contract.fhirVersion());
        assertTrue(contract.allows("Patient",
                "https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Patient-twcore"));
        adapter = new TwCoreFhirAdapter(mapper,
                new Pseudonymizer("test-only-pseudonym-key-32-bytes-min".getBytes(StandardCharsets.UTF_8)),
                contract);
    }

    @Test
    void normalizesAllowlistedTwCoreResourcesAndNeverExportsNarrativeOrDirectIds() throws Exception {
        String json = """
                {
                  "resourceType":"Bundle",
                  "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Bundle-twcore"]},
                  "type":"collection",
                  "entry":[
                    {"resource":{"resourceType":"Patient","id":"patient-real-id",
                      "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Patient-twcore"]},
                      "name":[{"text":"PRIVATE NAME"}],"birthDate":"1960-01-01"}},
                    {"resource":{"resourceType":"Encounter","id":"encounter-real-id",
                      "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Encounter-twcore"]},
                      "status":"in-progress","class":{"system":"http://terminology.hl7.org/CodeSystem/v3-ActCode","code":"EMER"},
                      "subject":{"reference":"Patient/patient-real-id"},
                      "period":{"start":"2026-11-29T10:00:00+08:00"}}},
                    {"resource":{"resourceType":"Observation","id":"observation-1",
                      "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Observation-laboratoryResult-twcore"]},
                      "status":"final","subject":{"reference":"Patient/patient-real-id"},
                      "encounter":{"reference":"Encounter/encounter-real-id"},
                      "code":{"coding":[{"system":"http://loinc.org","code":"8480-6"}]},
                      "effectiveDateTime":"2026-11-29T10:01:00+08:00",
                      "valueQuantity":{"value":180,"unit":"mmHg"}}},
                    {"resource":{"resourceType":"Condition","id":"condition-1",
                      "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Condition-twcore"]},
                      "subject":{"reference":"Patient/patient-real-id"},
                      "code":{"coding":[{"system":"http://hl7.org/fhir/sid/icd-10-cm","code":"I63.9"}]}}},
                    {"resource":{"resourceType":"ImagingStudy","id":"imaging-1",
                      "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/ImagingStudy-twcore"]},
                      "status":"available","subject":{"reference":"Patient/patient-real-id"},
                      "encounter":{"reference":"Encounter/encounter-real-id"},
                      "started":"2026-11-29T09:55:00+08:00",
                      "series":[{"modality":{"system":"http://dicom.nema.org/resources/ontology/DCM","code":"CT"}}]}}
                  ]
                }
                """;
        NormalizedClinicalExchange result =
                adapter.normalize("TCH-HIS", "safe-message-hash", json.getBytes(StandardCharsets.UTF_8));
        assertEquals("TCH-HIS", result.source());
        assertEquals("final", result.observations().get(0).status());
        assertEquals("8480-6", result.observations().get(0).code().code());
        assertEquals(1, result.conditions().size());
        assertEquals(1, result.imagingStudies().size());
        assertEquals(5, result.resourceCount());
        String output = mapper.writeValueAsString(result);
        assertFalse(output.contains("patient-real-id"));
        assertFalse(output.contains("encounter-real-id"));
        assertFalse(output.contains("PRIVATE NAME"));
        assertFalse(output.contains("1960-01-01"));
        assertTrue(result.patientReference().startsWith("urn:phcep:patient:"));
    }

    @Test
    void requiresProfilesAndExactlyOnePatientEncounter() {
        String noProfile = """
                {"resourceType":"Patient","id":"a"}
                """;
        assertCode(noProfile, "FHIR_PROFILE_REQUIRED");
        String twoPatients = validBundle().replace("\"entry\":[", """
                "entry":[
                  {"resource":{"resourceType":"Patient","id":"second",
                    "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Patient-twcore"]}}},
                """);
        assertCode(twoPatients, "FHIR_ONE_PATIENT_REQUIRED");
        assertCode(validBundle().replace("\"status\":\"in-progress\"",
                "\"status\":\"not-a-real-status\""), "FHIR_STATUS_INVALID");
        assertCode(validBundle().replace("2026-11-29T09:55:00+08:00",
                "2026-99-29T09:55:00+08:00"), "FHIR_DATE_INVALID");
    }

    @Test
    void rejectsExternalReferencesWriteBundlesAndEmbeddedData() {
        assertCode(validBundle().replace("Patient/patient", "https://outside.invalid/Patient/patient"),
                "FHIR_EXTERNAL_REFERENCE_FORBIDDEN");
        assertCode("""
                {"resourceType":"Bundle",
                 "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Bundle-twcore"]},
                 "type":"transaction","entry":[{"request":{"method":"POST","url":"Patient"},"resource":{}}]}
                """, "FHIR_WRITE_BUNDLE_REJECTED");
        assertCode(validBundle().replace(
                "\"started\":\"2026-11-29T09:55:00+08:00\"",
                "\"started\":\"2026-11-29T09:55:00+08:00\",\"presentedForm\":[{\"data\":\"UEhJ\"}]"),
                "FHIR_EMBEDDED_DATA_FORBIDDEN");
        assertCode(validBundle().replace(
                "\"resourceType\":\"ImagingStudy\"",
                "\"resourceType\":\"Media\""),
                "FHIR_UNSUPPORTED_PROFILE");
    }

    private String validBundle() {
        return """
                {"resourceType":"Bundle",
                 "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Bundle-twcore"]},
                 "entry":[
                   {"resource":{"resourceType":"Patient","id":"patient",
                     "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Patient-twcore"]}}},
                   {"resource":{"resourceType":"Encounter","id":"encounter",
                     "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/Encounter-twcore"]},
                     "status":"in-progress","class":{"system":"http://terminology.hl7.org/CodeSystem/v3-ActCode","code":"EMER"},
                     "subject":{"reference":"Patient/patient"}}},
                   {"resource":{"resourceType":"ImagingStudy","id":"imaging",
                     "meta":{"profile":["https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/ImagingStudy-twcore"]},
                     "status":"available","subject":{"reference":"Patient/patient"},
                     "encounter":{"reference":"Encounter/encounter"},
                     "started":"2026-11-29T09:55:00+08:00",
                     "series":[]}}
                 ],
                 "type":"collection"}
                """;
    }

    private void assertCode(String input, String code) {
        InteropValidationException error = assertThrows(InteropValidationException.class, () ->
                adapter.normalize("TCH-HIS", "safe-message-hash", input.getBytes(StandardCharsets.UTF_8)));
        assertEquals(code, error.code());
    }
}
