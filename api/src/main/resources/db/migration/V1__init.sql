-- Схема эволюционного градостроительного симулятора.

CREATE TABLE run (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(120) NOT NULL,
    config      JSONB        NOT NULL,
    status      VARCHAR(20)  NOT NULL,
    epoch       INT          NOT NULL DEFAULT 0,
    message     TEXT,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Параметры эволюции и множители весов фитнеса запуска.
CREATE TABLE evolution_config (
    run_id   BIGINT PRIMARY KEY REFERENCES run (id) ON DELETE CASCADE,
    params   JSONB NOT NULL,
    weights  JSONB NOT NULL
);

-- Прохождение эпохи: чемпион (геном + seed) воспроизводит город точно.
CREATE TABLE epoch_run (
    run_id       BIGINT NOT NULL REFERENCES run (id) ON DELETE CASCADE,
    epoch        INT    NOT NULL,
    genes        JSONB  NOT NULL,
    seed         BIGINT NOT NULL,
    fitness      DOUBLE PRECISION,
    attempts     INT    NOT NULL,
    generations  INT    NOT NULL,
    start_tick   INT    NOT NULL,
    end_tick     INT    NOT NULL,
    population   INT    NOT NULL,
    PRIMARY KEY (run_id, epoch)
);

CREATE TABLE generation (
    id               BIGSERIAL PRIMARY KEY,
    run_id           BIGINT NOT NULL REFERENCES run (id) ON DELETE CASCADE,
    epoch            INT    NOT NULL,
    attempt          INT    NOT NULL,
    generation       INT    NOT NULL,
    best             DOUBLE PRECISION,
    average          DOUBLE PRECISION,
    worst            DOUBLE PRECISION,
    reached          INT,
    failed           INT,
    diversity        DOUBLE PRECISION,
    millis           BIGINT,
    best_genes       JSONB,
    best_seed        BIGINT,
    best_population  DOUBLE PRECISION,
    best_happiness   DOUBLE PRECISION
);
CREATE INDEX generation_run_idx ON generation (run_id, id);

CREATE TABLE genome (
    id          BIGSERIAL PRIMARY KEY,
    run_id      BIGINT      NOT NULL REFERENCES run (id) ON DELETE CASCADE,
    epoch       INT         NOT NULL,
    attempt     INT         NOT NULL,
    generation  INT         NOT NULL,
    origin      VARCHAR(16) NOT NULL,
    genes       JSONB       NOT NULL,
    fitness     DOUBLE PRECISION,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX genome_run_idx ON genome (run_id, id);

-- Снапшоты: kind = 'view' — JSON для реплея (gzip), 'state' — полное состояние города (CityState).
CREATE TABLE city_snapshot (
    run_id  BIGINT     NOT NULL REFERENCES run (id) ON DELETE CASCADE,
    kind    VARCHAR(8) NOT NULL,
    epoch   INT        NOT NULL,
    tick    INT        NOT NULL,
    data    BYTEA      NOT NULL,
    PRIMARY KEY (run_id, kind, epoch, tick)
);
CREATE INDEX city_snapshot_tick_idx ON city_snapshot (run_id, kind, tick);

CREATE TABLE event_log (
    id        BIGSERIAL PRIMARY KEY,
    run_id    BIGINT      NOT NULL REFERENCES run (id) ON DELETE CASCADE,
    tick      INT         NOT NULL,
    epoch     INT         NOT NULL,
    type      VARCHAR(24) NOT NULL,
    text      TEXT        NOT NULL,
    x         INT,
    y         INT,
    severity  INT         NOT NULL,
    source    VARCHAR(12) NOT NULL
);
CREATE INDEX event_log_run_tick_idx ON event_log (run_id, tick);

CREATE TABLE metric_sample (
    run_id  BIGINT NOT NULL REFERENCES run (id) ON DELETE CASCADE,
    tick    INT    NOT NULL,
    epoch   INT    NOT NULL,
    data    JSONB  NOT NULL,
    PRIMARY KEY (run_id, tick)
);

-- Каталог (копия catalog.json, синхронизируется при старте сервера).
CREATE TABLE epoch (
    id     VARCHAR(20) PRIMARY KEY,
    idx    INT  NOT NULL,
    title  TEXT NOT NULL,
    data   JSONB NOT NULL
);

CREATE TABLE building_type (
    id        VARCHAR(40) PRIMARY KEY,
    idx       INT         NOT NULL,
    epoch     VARCHAR(20) NOT NULL REFERENCES epoch (id),
    category  VARCHAR(20) NOT NULL,
    name      TEXT        NOT NULL,
    w         INT         NOT NULL,
    h         INT         NOT NULL,
    data      JSONB       NOT NULL
);

CREATE TABLE upgrade_rule (
    from_type  VARCHAR(40) PRIMARY KEY REFERENCES building_type (id),
    to_type    VARCHAR(40) NOT NULL REFERENCES building_type (id)
);
