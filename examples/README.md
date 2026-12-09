# 예제 도면

프로그램에서 **파일 › 예제 불러오기…**(또는 시작 화면의 [예제 불러오기])를 누르면 아래 목록에서 골라 엽니다.
목록은 `examples/index.json`, 예제마다 폴더 하나입니다. 프로그램이 여는 파일은 `<폴더>/<폴더>.uds`(설정 + 기구·LED STEP 통합) 하나이고,
폴더의 STEP · `project.json` 은 그 `.uds` 를 만드는 원본입니다. `.uds` 는 **파일 › 프로젝트 열기**로 직접 열어도 됩니다.

| 폴더 | 내용 | 설정 |
|---|---|---|
| `flat-1row` | 평판 1열 — 하우징 120×20×12 · 확산판 116×16×2 (Milky 2) · 도광 바 폭 4 mm (투명) · LED STEP 10개 1열 | 소재·관측면·LED 지정됨 |
| `flat-2row` | 평판 2열 — 1열과 같은 하우징·확산판, 도광 바 폭 12 mm · LED STEP 2열×10개 (y 7·13 mm) | 소재·관측면·LED 지정됨 |
| `ring-12led` | 링 확산판 + LED 12개 (도면 안 LED) | 기구만 — 소재·관측면 직접 |
| `bent-diffuser-40led` | ㄱ자로 휜 400 mm 확산 부품 + LED 40개 (도면 안 LED) | 기구만 — 소재·관측면 직접 |
| `monitor-ring-72led` | 모니터 뒷면 링 조명 — 뒷커버 620×370 + 미세 타공 그릴 8장(구멍 약 2.5만 개) + 링 PCB · LED 72개 · 링 확산판(r 95~118). STEP 약 100 MB — `node test/fixtures/monitor-ring-72led.mjs` 로 만듦(STEP 은 git 에 없음) | 기구만 — 소재·관측면 직접 |

1열·2열은 케이스 백색 85% · 목표 0.80/0.80 으로 조건을 맞춰 두어 그대로 비교할 수 있습니다.
Data smoothing은 모든 예제가 기본 **3칸 1:2:1**(LightTools 수신기 smoothing 3 bin 과 가장 비슷, 2026-12-08) — 1열·2열은 `project.json` 에 `smooth: "tri3"` 로 적어 두었고, 관측면이 없는 예제도 열면 같은 기본값. 끄면(관측면 › 상세 › Data smoothing › 끔) 균일도가 4~12%p 낮게 나옵니다.

## 1열 vs 2열 비교 기록 (2026-11-07, Milky 최적화 기준)

| 기구 | Milky | 길이 | 폭 | 광효율 |
|---|---|---|---|---|
| 1열 · Milky 2 시작 | 2 | 0.52 | 0.09 | – |
| 1열 · 위치+형상 최적화 | 3.58 | 0.81 | 0.45 | 47.6% |
| 2열 · Milky 2 시작 | 2 | 0.52 | 0.29 | 62.5% |
| 2열 · Milky 최적화 | 4.08 | 0.63 | 0.48 | 45.4% |

폭 한계는 '폭 가장자리 감쇠' — 열 수보다 가장자리 구조(케이스 면 등)의 영향이 큼.

## 다시 만들기

원본(STEP · `project.json`)을 고친 뒤 `node examples/make-uds.mjs` 로 `.uds` 를 다시 만듭니다.
2열 STEP: `node examples/make-flat-2row.mjs` · 1열 STEP 원본 생성기: `test/fixtures/mech3d-sample.mjs`, `mech3d-led-sample.mjs`.
