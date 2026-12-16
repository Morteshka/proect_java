@echo off
rem Тесты в Docker (JDK и Maven на компьютере не нужны).
cd /d "%~dp0\.."
docker run --rm -v "%cd%":/src -v city-evolution-m2:/root/.m2 -w /src maven:3.9-eclipse-temurin-17 mvn -B test
