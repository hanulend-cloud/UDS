# 확산모델 자료 모음

UDS 확산판(Milky) 계산 모델의 조사 · 설계 · LightTools(LT) 비교 자료를 한곳에 모았습니다.

## 한눈에 보기

- **계산 모델**: 화면 입력은 Milky(0~10) 하나이고, 내부 계산은 모두 **Mie 입자 산란**입니다. HG는 내부 가속용으로만 씁니다.
- **Milky 눈금**: Milky = 10·(1 − T(2 mm)/T(0)). Milky 10은 빛을 50% 가리며, 이 값이 최댓값이자 최적화 상한입니다 (2026-11-20부터).
- **비드**:
  - 일반 Milky는 수지별 기본 비드(Mie 프리셋)를 씁니다.
  - 사용자가 비드 사양을 넣으면 그 비드로 Mie 계산을 합니다.
  - 비드 정보가 있는 소재는 항상 Mie로 계산합니다.
- **작은 꺾임 생략**: 3D 추적에서는 10° 미만의 꺾임을 직진으로 묶습니다 (Milky 5 초과는 5°). Mie 전체와 비교한 퍼짐 각도 차이는 1° 이내입니다.
- **HPA**: 퍼짐 각도(HPA)는 산란된 빛만으로 계산하고, 직진 성분은 뺍니다.
- **다음 단계**: 측정기(고니오미터)를 도입하면 실측 데이터에 **게겐바우어** 모델을 맞춰 모든 확산판에 적용할 계획입니다. 근거는 [주간회의 자료](주간회의/2026-12-07_확산모델_조사.md) §2에 있습니다.

## LightTools 비교 (flat-1row)

| 항목 | 내용 |
|---|---|
| 조건 | 보는 각도 ±30°, 1 mm 칸, Milky 2 (PC + PMMA 3 µm 비드). 도면 = 투명 바가 있는 원본 `examples/flat-1row/lighttools/flat-1row-lt.uds` (예제 flat-1row 는 2026-12-20 에 바를 뺌) |
| 폭 방향 분포 차이의 원인 | LT 수신기의 기본 data smoothing(3 bin). 보는 각도나 투명 바 접촉 때문이 아니었음 |
| 조치 (2026-12-08) | UDS에 Data smoothing 추가. 기본값 **3칸 1:2:1** (관측면 › 상세 › Data smoothing) |

폭 방향 상대 밝기 (중심 = 100%):

| 위치 | UDS smoothing 끔 | UDS 1:2:1 | LT |
|---|---|---|---|
| ±1 mm | 99 | 88 | 87 |
| ±2 mm | 54 | 53 | 51 |
| ±3 mm | 5 | 16 | 16 |
| ±4 mm | 2.8 | 3.1 | 2 |

- Data smoothing을 끄면 같은 설계도 균일도가 4~12%p 낮게 나옵니다. 광속과 효율은 smoothing과 무관합니다.
- LT 빌드 절차와 결과 입력 방법은 `examples/flat-1row/lighttools/`에 있고, 최신 비교표는 `docs/lighttools-compare/flat-1row_UDS-vs-LightTools_평활121.xlsx`입니다 (폭 1D RMS 차이: smoothing 끔 6.2%p → 1:2:1 1.3%p).

## 파일

| 분류 | 파일 | 내용 |
|---|---|---|
| 주간회의 | [주간회의/2026-12-07_확산모델_조사.md](주간회의/2026-12-07_확산모델_조사.md) | 확산 모델 조사 요약: 모델 비교, 논문 조사, UDS와 LT의 차이 (그림 3개 포함) |
| 발표자료 | [발표자료/UDS_LT_확산_광추적_요약.pptx](발표자료/UDS_LT_확산_광추적_요약.pptx) | 주간회의용 요약 슬라이드 |
| 발표자료 | [발표자료/확산_산란_모델_비교.pptx](발표자료/확산_산란_모델_비교.pptx) | 상세 슬라이드 32장: 모델별 원리, 게겐바우어, 논문, Q&A |
| 설계 | [../superpowers/specs/2026-11-20-diffuser-mie-model-design.md](../superpowers/specs/2026-11-20-diffuser-mie-model-design.md) | Mie 전환 설계: Milky 눈금, 기본 비드, 흡수 |
| 설계 | [../superpowers/specs/2026-10-07-l2-diffusion-solver-design.md](../superpowers/specs/2026-10-07-l2-diffusion-solver-design.md) | 2D 확산 계산기 설계 |
| 구현 계획 | [../superpowers/plans/2026-11-20-diffuser-mie-phase1.md](../superpowers/plans/2026-11-20-diffuser-mie-phase1.md) · [phase2a](../superpowers/plans/2026-11-21-diffuser-mie-phase2a.md) | Mie 1단계 · 2a단계 구현 계획 |
| LT 비교 | `../lighttools-compare/flat-1row_UDS-vs-LightTools_평활121.xlsx` | **최신** UDS(smoothing 1:2:1) 대 LT 비교표 — [평활비교] 시트에 끔 / 1:2:1 / LT 폭 분포 |
| LT 비교 | `../lighttools-compare/flat-1row_UDS-vs-LightTools.xlsx` | 원본 비교표 (2026-12-02, smoothing 없음) |
| LT 비교 | `../../examples/flat-1row/lighttools/` | LT 빌드 사양(`lt_spec.json`), AI 빌드 가이드, 결과 입력 스크립트 |

## 관련 코드

- `src/engine/l2/mie.js`, `mie-material.js`, `milky.js`, `material-fit.js`: Mie 계산, Milky 환산, 측정값 맞춤
- `src/engine/mech3d/mc3d.js`, `gpu-trace.js`: 3D 추적 (위상표 샘플링, 작은 꺾임 생략)
- `src/engine/mech3d/tally.js` `smoothAccs`: Data smoothing (LT 비교용, 기본 1:2:1)
