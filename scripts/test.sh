#!/bin/sh
# Тесты в Docker (JDK и Maven на компьютере не нужны). Интеграционный тест с PostgreSQL
# (Testcontainers) запускается, если контейнеру доступен Docker; иначе пропускается.
cd "$(dirname "$0")/.." && docker run --rm -v "$PWD":/src -v city-evolution-m2:/root/.m2 -w /src maven:3.9-eclipse-temurin-17 mvn -B test
