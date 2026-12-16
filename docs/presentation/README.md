Материалы для презентации

[Презентация «Город 24» в PDF](../Город%2024.%20Пять%20эпох%20одного%20города.pdf)

[Построчный разбор кода в PDF](../Город%2024.%20Разбор%20кода.pdf)

[Скачать PowerPoint с заметками докладчика](../Город%2024.%20Пять%20эпох%20одного%20города.pptx)

[Открыть галерею с результатами опытов](./index.html)

[Скачать архив для показа без сети](../city-presentation.zip)

На слайдах 3–7 видно, как меняется центр одного города на карте 48 × 48 с seed 2. Слайды 8 и 9 показывают жителей и транспорт. Слайды 13–15 разбирают код на Java. Экстренный выпуск начинается на слайде 18. На слайде 25 показан выбор плана в JavaScript.

В архиве лежат девять кадров и восемь фрагментов кода в формате 16∶9. Код ниже можно копировать.

Кадры из игры

Кадры 01–06 сняты в [демо транспорта](../transport.html), кадры 07–09 в [демо штаба](../crisis.html). Для съёмки камера и время зафиксированы. У демо штаба свой снимок и seed 1. Цифры в отчёте на экране относятся к этой партии, [эксперимент с seed 42](../../AUDIT.md) проводился отдельно.

[I эпоха](./01-village.png)

[IV эпоха](./02-city.png)

[Промзона](./03-industry.png)

[Загрязнение](./04-pollution.png)

[Шум](./05-noise.png)

[Поезд](./06-rail.png)

[Прорыв](./07-alert.png)

[Штаб](./08-staff.png)

[Итог](./09-report.png)

Фрагменты исходников

Как появляется новое поколение

[PNG для слайда](./10-selection.png), [EvolutionEngine.java L170–178](../../evolution-core/src/main/java/ru/citysim/evolution/EvolutionEngine.java#L170-L178)

Алгоритм выбирает две стратегии и смешивает их параметры. Мутация может изменить часть полученных значений. Лучшие стратегии переходят в следующее поколение отдельно.

```java
        List<Genome> children = new ArrayList<>(count);
        while (children.size() < count) {
            Individual a = GeneticOperators.select(sorted, cfg, rng);
            Individual b = GeneticOperators.select(sorted, cfg, rng);
            double[] child = GeneticOperators.crossover(a.genome().toArray(), b.genome().toArray(), cfg, rng);
            child = GeneticOperators.mutate(child, cfg, sigmaScale, rng);
            children.add(new Genome(child));
        }
        return children;
```

Что меняется при мутации

[PNG для слайда](./11-genes.png), [GeneticOperators.java L74–80](../../evolution-core/src/main/java/ru/citysim/evolution/GeneticOperators.java#L74-L80)

У каждого из 37 генов есть вероятность изменения. Величина сдвига случайна, а clamp удерживает значение в пределах от 0 до 1.

```java
        double[] g = genes.clone();
        double sigma = cfg.mutationSigma() * sigmaScale;
        for (int i = 0; i < g.length; i++) {
            if (rng.chance(cfg.mutationRate())) {
                g[i] = clamp(g[i] + rng.gaussian() * sigma);
            }
        }
```

За что город получает баллы

[PNG для слайда](./12-fitness.png), [Fitness.java L52–57](../../simulation-engine/src/main/java/ru/citysim/simulation/Fitness.java#L52-L57)

Чем чище воздух, тем выше балл за экологию. Пробки и расходы уменьшают результат. Ниже в функции учитываются прогресс эпохи и провал.

```java
        double g = 1 - st.avgPollution();
        double t = clamp(st.avgCongestion() / 1.5, 0, 1);
        double cost = es.money && st.incomeSum() > 0 ? clamp(st.expensesSum() / st.incomeSum(), 0, 1)
                : es.money ? 1 : 0;
        double[] terms = {p, s, e, g, t, cost};
        double fitness = w[0] * p + w[1] * s + w[2] * e + w[3] * g - w[4] * t - w[5] * cost;
```

Как пробки влияют на воздух

[PNG для слайда](./13-pollution.png), [Services.java L71–80](../../simulation-engine/src/main/java/ru/citysim/simulation/Services.java#L71-L80)

У дорог с уровнем от 3 нагрузка добавляет кварталу шум и загрязнение. Здесь же железная дорога даёт отдельный вклад в шум.

```java
        for (int i = 0; i < c.map.size(); i++) {
            int level = c.map.road[i];
            if (level < 3 && !c.map.railAt(i)) continue;
            int d = ds.of(i);
            if (c.map.railAt(i)) c.noise[d] += .017f;
            if (level < 3) continue;
            double traffic = Math.min(1.6, c.congestion[i]);
            c.noise[d] += traffic * .065 + (Tiles.highway(c.map.roadKind[i]) ? .017 : .001);
            p[d] += traffic * .014;
        }
```

Откуда берётся промышленный шум

[PNG для слайда](./14-factories.png), [Services.java L81–92](../../simulation-engine/src/main/java/ru/citysim/simulation/Services.java#L81-L92)

Вклад завода зависит от занятости. Зоны отдыха с отрицательным показателем загрязнения уменьшают и шум.

```java
        for (Building b : c.buildings) {
            if (!b.operating()) {
                continue;
            }
            BuildingType t = c.type(b);
            double noise = switch (t.category) {
                case INDUSTRY -> .26 * (.3 + .7 * staffing(b,t));
                case AIRPORT -> .75;
                case BUS, RAIL -> .19;
                case LEISURE -> t.pollution < 0 ? -.14 : 0;
                default -> 0;
            };
```

Где строить жильё

[PNG для слайда](./15-planning.png), [Planner.java L488–498](../../simulation-engine/src/main/java/ru/citysim/simulation/Planner.java#L488-L498)

Планировщик поощряет близость парков и служб. Геном меняет их приоритеты, а штраф за грязный воздух и шум зафиксирован в коде.

```java
            case HOUSING -> {
                score += frontage(c, x0, y0);
                if (near(c, x0, y0, t.w, t.h, Category.INDUSTRY, radius)) {
                    score -= 1.6 * s.industryDistance;
                }
                score += 0.8 * s.parksNearHousing * c.coverage(Category.LEISURE, d);
                score += 0.8 * s.servicesNearHousing * (c.coverage(Category.HEALTH, d)
                        + c.coverage(Category.POLICE, d) + c.coverage(Category.EDUCATION, d)) / 3;
                score += .5 * c.coverage(Category.COMMERCE, d);
                score -= .9 * c.pollution[d] + .86 * c.noise[d];
            }
```

Как штаб выбирает план

[PNG для слайда](./16-hq.png), [crisis-engine.js L17–22](../../client/js/crisis-engine.js#L17-L22)

Сначала штаб пробует каждый план. Затем к среднему баллу добавляет бонус за редкие попытки. Сами четыре набора весов остаются прежними.

```js
export function choosePlan(log) {
  const values = plans.map((_,i) => log.filter(r=>r.plan===i).map(r=>r.score));
  const utility = values.map(v=>v.length ? v.reduce((a,b)=>a+b)/v.length +
    14*Math.sqrt(Math.log(log.length+1)/v.length) : Infinity);
  return utility.indexOf(Math.max(...utility));
}
```

Как колонна ищет дорогу

[PNG для слайда](./17-path.png), [outbreak.js L120–130](../../client/js/outbreak.js#L120-L130)

Поиск в ширину обходит связанные клетки дороги. Закрытые участки пропускаются. Если пути нет, функция возвращает null.

<pre><code>  const parent=new Int32Array(w*h).fill(-1),queue=[a];
  parent[a]=a;
  for(let i=0;i&lt;queue.length&amp;&amp;parent[b]&lt;0;i++){
    const k=queue[i];
    for(const n of [k+w,k+1,k-w,k-1]){
      if(parent[n]&gt;=0&#124;&#124;!connected(map,k,n))continue;
      if(closed(n%w,Math.floor(n/w)))continue;
      parent[n]=k;queue.push(n);
    }
  }
  if(parent[b]&lt;0)return null;</code></pre>
