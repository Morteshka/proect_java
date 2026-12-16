package ru.citysim.api.config;

import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import ru.citysim.api.core.InMemoryRunStore;
import ru.citysim.api.core.RunManager;
import ru.citysim.api.core.RunStore;
import ru.citysim.api.persistence.JdbcRunStore;
import ru.citysim.model.catalog.Catalog;

/** Бины приложения: каталог, хранилище, менеджер запусков, CORS. */
@Configuration
public class AppConfig implements WebMvcConfigurer {

    @Bean
    public Catalog catalog() {
        return Catalog.defaults();
    }

    /** PostgreSQL — по умолчанию. */
    @Bean
    @Profile("!memory")
    public RunStore jdbcRunStore(JdbcTemplate jdbc) {
        return new JdbcRunStore(jdbc);
    }

    /** Профиль memory — без базы, всё в памяти (для быстрого локального запуска). */
    @Bean
    @Profile("memory")
    public RunStore memoryRunStore() {
        return new InMemoryRunStore();
    }

    @Bean(destroyMethod = "shutdown")
    public RunManager runManager(Catalog catalog, RunStore store, MeterRegistry registry) {
        RunManager manager = new RunManager(catalog, store);
        manager.setMetrics(new MicrometerMetrics(registry, manager));
        return manager;
    }

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/api/**").allowedOriginPatterns("*").allowedMethods("GET", "POST", "PUT", "DELETE");
    }
}
