Как проверять изменения

Для сервера нужны JDK 17+ и Maven 3.9. Проверки клиента запускались на Node.js 22.21 без установки npm-пакетов. В [README](./README.md) описан запуск игры.

Тесты

В корневом каталоге запустите mvn -B test. Если на машине доступен только Docker, есть [test.cmd](./scripts/test.cmd) и [test.sh](./scripts/test.sh). Для [JdbcRunStoreTest](./api/src/test/java/ru/citysim/api/persistence/JdbcRunStoreTest.java) требуется работающий Docker, доступный процессу теста. Без него Testcontainers пропускает интеграционный тест. Контейнер со сборкой по умолчанию не получает сокет Docker.

Все проверки браузерной логики можно выполнить в PowerShell

```powershell
foreach ($test in Get-ChildItem scripts -Filter 'check-*.mjs') {
    node $test.FullName
    if ($LASTEXITCODE) { throw $test.Name }
}
```

[CheckEvolution.java](./scripts/CheckEvolution.java) сравнивает родительский и отобранный геномы при фиксированном seed. [check-learning.mjs](./scripts/check-learning.mjs) проверяет выбор штаба после четырёх автоматических попыток. Для сравнения алгоритмов записывайте также размер карты, начальный геном, параметры отбора и историю штаба. Результат с одного seed годится для поиска регрессий, но слабо характеризует качество на других мирах.

Как посмотреть результаты на сервере

Для эксперимента без браузера запустите docker compose --profile headless run --rm headless --size=64 --seed=42 --population=24. Этот профиль сохраняет результаты в PostgreSQL. Отдельный [ExperimentCli](./api/src/main/java/ru/citysim/api/core/ExperimentCli.java) использует хранилище в памяти.

GET /api/runs возвращает список запусков и статусы.

GET /api/runs/{id}/generations возвращает оценки по поколениям и разнообразие.

GET /api/runs/{id}/genomes возвращает сохранённые стратегии.

GET /api/runs/{id}/snapshots возвращает индекс снимков для просмотра.

GET /api/runs/{id}/metrics возвращает метрики по месяцам.

GET /api/genome/schema возвращает имена и смысл генов.

У [записи генома](./api/src/main/java/ru/citysim/api/core/RunManager.java#L217-L246) три режима. inject добавляет кандидата в текущий поиск, fork создаёт отдельный запуск, live меняет стратегию уже живущего города.

Как обновить автономные страницы

HTML в docs содержит копии данных и модулей. Правьте исходники в client и шаблоны в scripts. Чтобы собрать новые снимки и обновить демонстрации, выполните в PowerShell

```powershell
$src = Get-ChildItem city-model/src/main,simulation-engine/src/main -Recurse -Filter *.java
javac --release 17 -encoding UTF-8 -d target/demo $src.FullName scripts/UrbanSample.java scripts/CrisisMap.java
$cp = 'target/demo;city-model/src/main/resources'
java -cp $cp ru.citysim.simulation.UrbanSample
java -cp $cp CrisisMap
node scripts/preview-transport.mjs
node scripts/preview-crisis.mjs
```

UrbanSample даёт четыре снимка для транспорта. CrisisMap ищет город IV эпохи после 550-го месяца. Это примеры на базовом геноме. Проверка GA запускается отдельно. Пересборка заменяет страницы демонстраций и может изменить картинку. На дату аудита встроенный снимок штаба содержит 5 599 жителей, повторная сборка текущего исходника дала 5 601. У транспорта все пять входных JSON воспроизвелись побайтово.

Видео

После подготовки снимков UrbanSample выполните node scripts/render-trailer.mjs. Рендер использует локальный Edge и FFmpeg. Пути можно указать в BROWSER_EXE и FFMPEG. Для контрольных кадров доступен --preview. [Монтажный лист](./scripts/trailer-cuts.mjs) задаёт время кадров и переходов.

node scripts/trailer-sound.mjs --mux собирает голоса и эффекты. Для версии с музыкой добавьте --music. [Список имён](./scripts/trailer-sound.mjs#L87) включает семь записей и две музыкальные дорожки. По умолчанию скрипт ищет их в Downloads текущего пользователя, другой каталог задаётся через TRAILER_AUDIO. Исходные MP3 и готовый ролик с музыкой остаются на компьютере автора. В репозитории есть только видеоряд без звука.

При монтаже использованы два эффекта под лицензией CC0, [радиопомехи xhunterko](https://opengameart.org/content/static) и [стук копыт EZduzziteh](https://opengameart.org/content/horse-trotting).
