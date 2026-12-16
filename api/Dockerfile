# syntax=docker/dockerfile:1
# Сервер: сборка Maven внутри Docker (JDK на компьютере не нужен), запуск на JRE.
# Контекст сборки — корень репозитория (см. docker-compose.yml).

FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /src
COPY pom.xml .
COPY city-model/pom.xml city-model/
COPY simulation-engine/pom.xml simulation-engine/
COPY evolution-core/pom.xml evolution-core/
COPY api/pom.xml api/
COPY city-model/src city-model/src
COPY simulation-engine/src simulation-engine/src
COPY evolution-core/src evolution-core/src
COPY api/src api/src
RUN --mount=type=cache,target=/root/.m2 mvn -B -q -DskipTests -pl api -am package

FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /src/api/target/city-evolution.jar app.jar
ENV JAVA_OPTS="-XX:MaxRAMPercentage=75 -XX:+UseParallelGC"
EXPOSE 8080
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar app.jar \"$@\"", "--"]
