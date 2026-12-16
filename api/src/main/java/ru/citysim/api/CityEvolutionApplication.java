package ru.citysim.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Сервер эволюционного градостроительного симулятора: REST + WebSocket + PostgreSQL. */
@SpringBootApplication
public class CityEvolutionApplication {
    public static void main(String[] args) {
        SpringApplication.run(CityEvolutionApplication.class, args);
    }
}
