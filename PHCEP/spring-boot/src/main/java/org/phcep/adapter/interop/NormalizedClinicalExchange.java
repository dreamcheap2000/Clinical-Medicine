package org.phcep.adapter.interop;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.util.List;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record NormalizedClinicalExchange(
        int exchangeVersion,
        String source,
        String format,
        String messageHash,
        String twCoreVersion,
        String fhirVersion,
        String patientReference,
        Encounter encounter,
        List<Coding> conditions,
        List<Observation> observations,
        List<Coding> procedures,
        List<Coding> serviceRequests,
        List<DiagnosticReport> diagnosticReports,
        List<ImagingStudy> imagingStudies,
        int omittedTextCount,
        int resourceCount,
        String validationMode) {

    public record Encounter(
            String resourceReference,
            String profile,
            String status,
            String classCode,
            String startedAt,
            String endedAt) {}

    public record Coding(String system, String code) {}

    public record Observation(
            String resourceReference,
            String profile,
            String status,
            Coding code,
            BigDecimal numericValue,
            String unit,
            Coding codedValue,
            String effectiveAt,
            String encounterReference) {}

    public record DiagnosticReport(
            String resourceReference,
            String profile,
            String status,
            Coding code,
            String effectiveAt,
            List<String> resultReferences,
            List<String> imagingStudyReferences) {}

    public record ImagingStudy(
            String resourceReference,
            String profile,
            String status,
            String startedAt,
            List<String> modalities) {}
}
