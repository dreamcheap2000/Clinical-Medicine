package org.phcep.adapter.interop;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

@Configuration(proxyBeanMethods = false)
public class InteropBeans {
    @Bean
    InteropConfiguration interopConfiguration(Environment environment) {
        return InteropConfiguration.from(environment);
    }

    @Bean
    TwCoreContract twCoreContract(ObjectMapper mapper) {
        return TwCoreContract.load(mapper);
    }

    @Bean
    Pseudonymizer interopPseudonymizer(InteropConfiguration configuration) {
        return new Pseudonymizer(configuration.pseudonymSecret());
    }

    @Bean
    TwCoreFhirAdapter twCoreFhirAdapter(ObjectMapper mapper, Pseudonymizer pseudonymizer,
            TwCoreContract contract) {
        return new TwCoreFhirAdapter(mapper, pseudonymizer, contract);
    }

    @Bean
    Hl7v2Adapter hl7v2Adapter(Pseudonymizer pseudonymizer, TwCoreContract contract) {
        return new Hl7v2Adapter(pseudonymizer, contract);
    }

    @Bean
    InteropEnvelopeCodec interopEnvelopeCodec(ObjectMapper mapper,
            InteropConfiguration configuration) {
        return new InteropEnvelopeCodec(mapper, configuration, Clock.systemUTC());
    }

    @Bean
    InteropAuditSink interopAuditSink() {
        return new StructuredInteropAuditSink();
    }
}
