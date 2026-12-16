Журнал очистки

Список составлен 16 декабря 2026 года перед очисткой рабочей папки. Все пути указаны относительно корня. В первой части списка 480 отдельных файлов и 41 каталог временной сборки. Внутренние файлы одноразовых профилей сгруппированы по каталогу. В трёх папках target/trailer/edge-* оставлены вложенные LICENSE и README.md сторонних компонентов. Файлы проекта с этими именами, конфигурации, зависимости и рабочие тесты сохранены.

Что убрано

1. Одноразовые профили Edge, созданные проверками и рендером. Включают кэши, временные базы, журналы и резервные копии браузера

    target/check/edge/
    target/check/edge-bench/
    target/check/edge-drop/
    target/check/edge-filmnew/
    target/check/edge-final/
    target/check/edge-frame3/
    target/check/edge-frame6/
    target/check/edge-frame9/
    target/check/edge-heli/
    target/check/edge-lift/
    target/check/edge-news/
    target/check/edge-perftest/
    target/check/edge-q2/
    target/check/edge-qinspect/
    target/check/edge-qten/
    target/check/edge-result/
    target/check/edge-scenecloud/
    target/check/edge-sceneplane/
    target/check/edge-sceneten/
    target/check/edge-shot2boom/
    target/check/edge-shot2clip3/
    target/check/edge-shot2clip6/
    target/check/edge-shot3boom/
    target/check/edge-shot3over/
    target/check/edge-shot3retry/
    target/check/edge-shotafter/
    target/check/edge-shotblast/
    target/check/edge-shotflight/
    target/check/edge-shotshowcase/
    target/check/edge-still/
    target/check/edge-ten/
    target/check/edge-twelve/
    target/check/edge-v2/
    target/trailer/edge-film/
    target/trailer/edge-render/
    target/trailer/edge-trailer/

2. Результаты локальной компиляции Java. Во время повторной проверки в target/audit-classes также создавались семь контрольных JSON, их сравнили с оригиналами и удалили

target/audit-classes/, target/urban-classes/, target/check/classes/, target/check/control/

3. Временная копия Mermaid, локальные страницы для проверки схем и съёмки, контрольные миниатюры и отдельный профиль для снимков

target/report-work/, target/mermaid.min.js

4. Пробные страницы проверки графики, режимов камеры, анимации и слоёв. Сохранены демонстрации в docs

    target/action.html
    target/after-same.html
    target/after.html
    target/alert.html
    target/before-same.html
    target/before.html
    target/bench-split.html
    target/bench.html
    target/blast.html
    target/boom.html
    target/break-live.html
    target/busy.html
    target/cast.html
    target/checkblast.html
    target/city-gallery.html
    target/clip3.html
    target/clip6.html
    target/clip9.html
    target/cloud.html
    target/dark.html
    target/debug-q.html
    target/debug-roof.html
    target/drop.html
    target/final.html
    target/flight.html
    target/fly-view.html
    target/focus1.html
    target/focus2.html
    target/focus3.html
    target/focus4.html
    target/focus5.html
    target/focus6.html
    target/gallery-test.html
    target/gate-army.html
    target/gate-best.html
    target/gate-live.html
    target/gate-watch.html
    target/heli.html
    target/hq-ops.html
    target/hq-roof.html
    target/inspect-layers.html
    target/inspect.html
    target/inspect2.html
    target/life-base.html
    target/life-base2.html
    target/life-hq.html
    target/life-lab.html
    target/life-porch.html
    target/life-roof.html
    target/life-tank.html
    target/lift.html
    target/load-check.html
    target/moreCrowd.html
    target/near1.html
    target/near2.html
    target/near3.html
    target/near4.html
    target/newswall.html
    target/noise.html
    target/optimized.html
    target/originalCrowd.html
    target/over.html
    target/patrol-view.html
    target/phase2.html
    target/phase3.html
    target/plane.html
    target/profile.html
    target/quarantinePerf.html
    target/real.html
    target/retry.html
    target/rise.html
    target/roof-best.html
    target/roof-close.html
    target/roof-diag.html
    target/roof-diag2.html
    target/roof-duo.html
    target/roof-live.html
    target/roof-pair.html
    target/roof-test16.html
    target/roof-test36.html
    target/roof-test52.html
    target/roof-wide.html
    target/ruins.html
    target/safe.html
    target/same-crowd.html
    target/seven.html
    target/showcase.html
    target/sweep.html
    target/tasks.html
    target/ten.html
    target/three.html
    target/truck-live.html
    target/twelve.html
    target/units.html
    target/urban-air.html
    target/urban-bus.html
    target/urban-city.html
    target/urban-depot.html
    target/urban-era.html
    target/urban-lot.html
    target/urban-rail.html
    target/urban-ramp.html
    target/urban-site.html
    target/urban-train.html
    target/v2.html
    target/verify-hq.html
    target/zones-off.html
    target/zones.html

5. Промежуточные кадры тестирования и эскизы, включая сравнения до и после. Презентационные PNG находятся в docs/presentation

    target/action.png
    target/action2.png
    target/action3.png
    target/action4.png
    target/action5.png
    target/after-last.png
    target/after-same.png
    target/alert-cr.png
    target/all.png
    target/all.svg
    target/before-same.png
    target/before.png
    target/bench-busy.png
    target/bench-optimized.png
    target/bench-originalCrowd.png
    target/bench-same-crowd.png
    target/bench-shade.png
    target/bench-split.png
    target/bench-tasks.png
    target/bench-tuned.png
    target/bench.png
    target/bench2-optimized.png
    target/bench2-originalCrowd.png
    target/bench2-same-crowd.png
    target/blast7.png
    target/blast8.png
    target/boom.png
    target/boomdone.png
    target/boomok.png
    target/break-live.png
    target/carrier-street.png
    target/cast-patrol.png
    target/cast.png
    target/cast2.png
    target/cast3.png
    target/cast4.png
    target/check-safe.png
    target/checkblast.png
    target/clip3.png
    target/clip3ok.png
    target/clip6.png
    target/clip6ok.png
    target/clip9.png
    target/cloud47.png
    target/cloud54.png
    target/cloud57.png
    target/cloud6.png
    target/cloud66.png
    target/compare.svg
    target/crisis.png
    target/dark.png
    target/dbg-q.png
    target/debug-roof.png
    target/depth.png
    target/depth2.png
    target/dispatch-final.png
    target/drop.png
    target/drop2.png
    target/end.png
    target/end2.png
    target/end3.png
    target/end4.png
    target/featured.svg
    target/final-cr.png
    target/final-v2.png
    target/final3.png
    target/flight8.png
    target/flight9.png
    target/fly-view.png
    target/focus1.png
    target/focus3.png
    target/focus5.png
    target/focus6.png
    target/gate-army.png
    target/gate-best.png
    target/gate-live.png
    target/gate-watch.png
    target/heli.png
    target/heli2.png
    target/homes.svg
    target/hq-audit.png
    target/hq-final.png
    target/hq-fixed1.png
    target/hq-fixed2.png
    target/hq-ops.png
    target/hq-patrol.png
    target/hq-sync.png
    target/inspect-layers.png
    target/inspect5.png
    target/last.png
    target/layers.png
    target/layers.svg
    target/life-base.png
    target/life-base2.png
    target/life-hq.png
    target/life-lab.png
    target/life-porch.png
    target/life-roof.png
    target/life-tank.png
    target/lift.png
    target/lift2.png
    target/near1.png
    target/near2.png
    target/near3.png
    target/near4.png
    target/new-action.png
    target/new-break-live.png
    target/new-gate-live.png
    target/new-roof-live.png
    target/new-safe.png
    target/new.png
    target/new2.png
    target/news4.png
    target/newswall.png
    target/noise.png
    target/nowCrowd.png
    target/oldCrowd.png
    target/overdone.png
    target/patrol-view.png
    target/patrol.png
    target/phase2.png
    target/phase3.png
    target/plane6.png
    target/profile.png
    target/q-final.png
    target/q-latest.png
    target/q-retry.png
    target/q-seven.png
    target/q-three.png
    target/qPerf.png
    target/quarantine.png
    target/real.png
    target/retrydone.png
    target/rise.png
    target/roof-best.png
    target/roof-close.png
    target/roof-diag.png
    target/roof-diag2.png
    target/roof-duo.png
    target/roof-live.png
    target/roof-pair.png
    target/roof-test16.png
    target/roof-test36.png
    target/roof-test52.png
    target/roof-wide.png
    target/safe-final.png
    target/safe-patrol.png
    target/safe-ui.png
    target/safe-ui2.png
    target/safe.png
    target/seven.png
    target/showcase.png
    target/showcase9.png
    target/small.png
    target/sprite-check.png
    target/support.png
    target/ten.png
    target/ten3.png
    target/ten4.png
    target/ten5.png
    target/ten6.png
    target/traceCrowd.png
    target/truck-live.png
    target/twelve3.png
    target/units-final.png
    target/units-life.png
    target/units.png
    target/urban-air.png
    target/urban-bus.png
    target/urban-depot.png
    target/urban-era.png
    target/urban-lot.png
    target/urban-ramp.png
    target/urban-site.png
    target/urban-train.png
    target/v2.png
    target/verified.png
    target/verified2.png
    target/zones.png

6. Разовые диагностики и эксперименты с пробными версиями клиента. Рабочие проверки в scripts сохранены

    target/action.mjs
    target/angles-full.mjs
    target/angles.mjs
    target/audit-life.mjs
    target/audit-units-id-full.mjs
    target/audit-units-id.mjs
    target/audit-units.mjs
    target/bench.mjs
    target/camp.mjs
    target/cast.mjs
    target/check-speeds.mjs
    target/check-v3.mjs
    target/compare.mjs
    target/count-life.mjs
    target/fastmovie.mjs
    target/groups.mjs
    target/homes.mjs
    target/hpreview.mjs
    target/inspect-cars.mjs
    target/inspect-zones.mjs
    target/layer-before.mjs
    target/layers.mjs
    target/life.mjs
    target/mini-film.mjs
    target/movie.mjs
    target/near.mjs
    target/newswall.mjs
    target/ops-id-full.mjs
    target/ops-id.mjs
    target/ops.mjs
    target/packs.mjs
    target/patrol-id.mjs
    target/patrol.mjs
    target/perf.mjs
    target/pressure.mjs
    target/problem.mjs
    target/q-check.mjs
    target/real.mjs
    target/roadcheck.mjs
    target/roof-log.mjs
    target/shortcheck.mjs
    target/showcase.mjs
    target/sizes.mjs
    target/speeds2.mjs
    target/stress.mjs
    target/testcr.mjs
    target/times.mjs
    target/trailer-inspect.mjs
    target/tune.mjs
    target/v2.mjs

7. Локальные преобразования предыдущих версий исходников, генераторы отладочных страниц и измерения. В сборку и штатные проверки не входят

    target/a-cases.cjs
    target/a-correct.cjs
    target/a-ops.cjs
    target/a-packs.cjs
    target/a-roof.cjs
    target/a-roof2.cjs
    target/a-roof3.cjs
    target/apply.cjs
    target/audit-docs.cjs
    target/audit-units.cjs
    target/audit-view.cjs
    target/bench-tasks.cjs
    target/check-page.cjs
    target/check-patrol.cjs
    target/connect-v2.cjs
    target/count-life.cjs
    target/debug-q.cjs
    target/full-map.cjs
    target/heli.cjs
    target/impact.cjs
    target/inspect-sim.cjs
    target/inspect-ticks.cjs
    target/layers.cjs
    target/mass.cjs
    target/news.cjs
    target/noise.cjs
    target/perf-components.cjs
    target/profile.cjs
    target/qtest.cjs
    target/routes-off.cjs
    target/routes.cjs
    target/scenes-life.cjs
    target/scenes.cjs
    target/separate.cjs
    target/services.cjs
    target/set-gates.cjs
    target/shelter-preview.cjs
    target/show-layers.cjs
    target/show-sites.cjs
    target/show-transit.cjs
    target/showops.cjs
    target/small.cjs
    target/sprite-check.cjs
    target/sweep.cjs
    target/switch-cam.cjs
    target/test-zones.cjs
    target/update-streets.cjs

8. Ранние варианты тестовых запусков. Для повторной проверки используйте scripts/CheckEvolution.java и scripts/UrbanSample.java

target/Smoke.java, target/UrbanSample.java

9. Разовая проверка расположения фасадов

target/check/Sample.java

10. Вывод диагностики, проверок и хода рендера

target/diagnose.txt, target/evolution-check.txt, target/gallery-check.txt, target/trailer-log.txt, target/trailer/progress.txt, target/trailer/render.log

11. Контрольные кадры рендера. Готовые ролики сохранены в docs

    target/trailer/last.png
    target/trailer/opening.png
    target/trailer/outbreak-board.png
    target/trailer/outbreak-check.png
    target/trailer/sheet0.jpg
    target/trailer/sheet30.jpg
    target/trailer/still-00.jpg
    target/trailer/still-01.jpg
    target/trailer/still-02.jpg
    target/trailer/still-03.jpg
    target/trailer/still-04.jpg
    target/trailer/still-05.jpg
    target/trailer/still-06.jpg
    target/trailer/still-07.jpg
    target/trailer/still-08.jpg
    target/trailer/still-09.jpg
    target/trailer/still-10.jpg
    target/trailer/still-11.jpg
    target/trailer/still-12.jpg
    target/trailer/still-13.jpg
    target/trailer/still-14.jpg
    target/trailer/still-15.jpg
    target/trailer/still-16.jpg
    target/trailer/still-17.jpg
    target/trailer/still-18.jpg
    target/trailer/still-19.jpg
    target/trailer/still-20.jpg
    target/trailer/still-21.jpg
    target/trailer/still-22.jpg
    target/trailer/still-23.jpg
    target/trailer/still-24.jpg
    target/trailer/still-25.jpg
    target/trailer/still-26.jpg
    target/trailer/still-27.jpg
    target/trailer/still-28.jpg
    target/trailer/still-29.jpg
    target/trailer/still-30.jpg
    target/trailer/still-31.jpg
    target/trailer/still-32.jpg
    target/trailer/still-33.jpg
    target/trailer/still-34.jpg
    target/trailer/still-35.jpg
    target/trailer/still-36.jpg
    target/trailer/still-37.jpg
    target/trailer/still-38.jpg
    target/trailer/still-39.jpg
    target/trailer/still-40.jpg
    target/trailer/still-41.jpg
    target/trailer/still-42.jpg
    target/trailer/still-43.jpg
    target/trailer/still-44.jpg
    target/trailer/still-45.jpg
    target/trailer/still-46.jpg
    target/trailer/still-47.jpg
    target/trailer/still-48.jpg
    target/trailer/still-49.jpg
    target/trailer/still-50.jpg
    target/trailer/still-51.jpg
    target/trailer/still-52.jpg
    target/trailer/still-53.jpg
    target/trailer/still-54.jpg
    target/trailer/still-55.jpg
    target/trailer/still-56.jpg
    target/trailer/still-57.jpg
    target/trailer/still-58.jpg
    target/trailer/still-59.jpg
    target/trailer/still-60.jpg
    target/trailer/still-61.jpg
    target/trailer/verify.jpg

12. Черновая синтетическая озвучка и промежуточные аудиомиксы. Редактор создаёт дорожки заново из исходных MP3

    target/trailer/escape.raw
    target/trailer/escape.wav
    target/trailer/jet.raw
    target/trailer/jet.wav
    target/trailer/lab.raw
    target/trailer/lab.wav
    target/trailer/live.raw
    target/trailer/live.wav
    target/trailer/mix-music.pcm
    target/trailer/mix-music.wav
    target/trailer/mix.pcm
    target/trailer/mix.wav
    target/trailer/report.raw
    target/trailer/report.wav

13. Временные загрузки звуков. Используемые версии сохранены в scripts/trailer-static.wav и scripts/trailer-trot.ogg

target/trailer/ScatterNoise1.mp3, target/trailer/Trot.ogg

14. Дубль docs/zeron-clean.mp4. Перед очисткой совпали SHA-256 обеих копий

target/trailer/zeron-clean.mp4

Проверка после очистки не нашла в проекте файлов *.log, *.tmp, *.bak и *.old. Временная сборка и профиль снимков удалены. В папках профилей прежнего рендера оставлены десять лицензий и одно стороннее описание.

15. Старые снимки, монтаж и архив презентации

После обновления галереи удалён ещё 21 файл. На эти 18 старых снимков нет ссылок в рабочих страницах и сборке. Актуальные кадры находятся в docs/presentation.

    docs/city.png
    docs/crisis-breach.png
    docs/crisis-checkpoint.png
    docs/crisis-news.png
    docs/crisis-npc.png
    docs/crisis-quarantine.png
    docs/crisis-roof.png
    docs/crisis-stars.png
    docs/crisis-street.png
    docs/crisis-truck.png
    docs/crisis-umbrella.png
    docs/crisis-units.png
    docs/crisis.png
    docs/finale.png
    docs/flyover.png
    docs/helicopters.png
    docs/homes.png
    docs/layers.png

В docs/zeron-clean.mp4 лежал ранний видеоряд.

Промежуточный монтаж docs/project-outbreak.mp4 можно заново собрать из видеоряда и эффектов.

Вместо docs/zeron-presentation.zip теперь доступен [новый архив](./docs/city-presentation.zip).

В репозитории оставлен [видеоряд](./docs/project-outbreak-clean.mp4). Ролик с музыкой хранится только локально.

Что сохранено

Генератор снимка кризиса перенесён из target/CrisisMap.java в [scripts/CrisisMap.java](./scripts/CrisisMap.java), чтобы его не потерять при следующей очистке сборки. Семь входных JSON в target/ используются скриптами подготовки демо и видео. Файлы JUnit и FFmpeg оставлены там, где их использовали локальные проверки.

Проектных *.py, дубликатов с указанными суффиксами, кэшей pytest и PowerShell-обёрток для тестов не обнаружено. При просмотре Java, JS и шаблонов не найдено явно отключённых блоков старой реализации. Комментарии с пояснением формул и метки шаблонов для подстановки модулей сохранены.

Требует подтверждения

scripts/trailer-voice.ps1 генерировал озвучку старого ролика. Не является тестовой обёрткой и больше не вызывается сборкой трейлера.

В target/legacy/ лежат старое сохранение v2.dat, каталог и проверка совместимости.

В target/check/Planner.java сохранилась другая версия планировщика. Её можно сравнить с действующей.

В target/art.txt и target/details.txt есть эскизы зданий. Часть кода может отсутствовать в текущем рендере.

[К проекту](./README.md)
