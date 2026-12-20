# AI 작업 지시서 — flat-1row 를 LightTools `.lts` 로 만들고 UDS 와 비교

LightTools 가 설치된 PC 의 AI 가 읽는 문서입니다. 이 묶음은 LightTools 가 없는 PC 에서 만들었고, **LightTools 쪽 단계는 아직 한 번도 실행해 보지 않았습니다.**

## 입력

| 파일 | 쓰임 |
|---|---|
| `lt_spec.json` | 면 하나하나의 광학 조건(.uds + STEP 에서 자동 생성). **값의 기준은 이 파일** |
| `mech3d-sample.stp`(투명 바 포함) · `../mech3d-led-sample.stp` | 형상. `lt_spec.json` 의 sha256 과 같은지 먼저 확인 |
| `flat-1row-lt.uds` | 비교 원본(투명 바가 있는 도면). 예제 `../flat-1row.uds` 는 2026-12-20 에 바를 뺐으므로 비교에 쓰지 않음. 값이 의심되면 저장소 최상위에서 `npm install` 뒤 `node tools/make-lt-spec.mjs examples/flat-1row/lighttools/flat-1row-lt.uds out.json` 으로 다시 생성 |
| `fill_results.py` | LightTools 메쉬 → 비교 엑셀 (Python + openpyxl) |
| `docs/lighttools-compare/flat-1row_UDS-vs-LightTools.xlsx` | 비교표(원본은 고치지 말 것) |
| `docs/lighttools-compare/flat-1row_UDS-vs-LightTools_평활121.xlsx` | **최신 비교표**(2026-12-09) — UDS 값이 3칸 1:2:1 data smoothing(LightTools 수신기 smoothing 3 bin 기본과 맞춤). LightTools 는 smoothing 기본값 그대로 두고 결과를 이 파일에 채움: `python fill_results.py --xlsx <이 파일> ...` |

## 지킬 것

1. `.lts` 를 글자로 직접 쓰지 않는다. **LightTools 가 저장한 것만** 결과물이다.
2. 명령·속성 이름을 기억으로 쓰지 않는다. 이 PC 의 LightTools 버전을 확인하고, 설치 폴더의 COM/매크로 도움말과 예제에서 **이름을 찾은 뒤** 쓴다. 못 찾으면 그 단계만 사람에게 GUI 로 부탁한다(메뉴 순서는 엑셀 `[LT 입력방법]`).
3. 값을 쓴 뒤 **반드시 다시 읽어** `lt_spec.json` 과 비교한다. 오류 없이 무시되는 명령이 있을 수 있다.
4. 결과를 UDS 에 맞추려고 조건을 바꾸지 않는다. 다르게 넣은 것은 모두 기록한다.
5. 면은 번호가 아니라 `center`·`normal`·`area_mm2` 로 찾는다(좌표 = STEP 그대로).

## 0단계 — 자동화 길 정하기

- 버전 · COM/매크로 사용 가능 여부 · Mie 체적 산란 · 면별 각도 필터 수신기 라이선스를 확인하고 보고.
- 작은 시험: 새 모델 → 상자 1개 → 값 1개 쓰기·읽기 → 저장 → 다시 열기. 실패하면 GUI 로 진행.

## 1단계 — 모델 만들기

1. 단위 mm, 파장 0.55 µm 단색. STEP 2개를 이동·회전 0 으로 불러오기.
2. 부품 확인: 크기(`bbox`)·부피가 spec 과 0.1 % 안. 기구 3개, LED STEP 11개(PCB 1 + LED 10).
3. 소재(`material`)
   - `opaque`: 불투명, 면 특성만.
   - `transparent`: n, 흡수계수(/mm), 체적 산란 없음.
   - `volumeScatter`: n 과 `absorption_per_mm` 를 바탕 소재에, 산란은 Mie. 로그정규를 쓸 수 있으면 `lightToolsInput.fullLognormal`, 없으면 `singleDiameter` 농도.
     흡수 단위(계수인지 투과율인지), 농도 단위, 지름/반지름, σ 정의(ln 인지 아닌지)를 도움말에서 확인.
4. 면(`property`): `lambertian` = 반사 R 완전 확산, 나머지 흡수 · `fresnel` = 매끈한 굴절·반사(편광 고려).
   - 확산판 옆 4면과 바 끝 2면은 **하우징과 붙은 면**이라 R 85 % 확산이 spec 에 들어 있다. 하우징과 겹친 면이 이중으로 계산되거나 얇은 공기층이 생기지 않는지 확인.
   - `opticalContactWith`: 확산판 아랫면 ↔ 바 윗면은 틈 0(공기층 없음).
5. LED 몸체·PCB 면(`ledParts`), 면광원 10개(`sources`: 2×2 mm, Lambertian, 1 lm, +z). LED 윗면에 겹치면 위로 0.001 mm 만.
6. 수신기(`receiver`): 확산판 윗면, **밖으로 나가는 빛만**, 법선 기준 ±30°. 조도 메쉬 x 2→118, y 1.5→18.5 를 **232×34(0.5 mm)** 권장, 또는 116×17(1 mm). ±10° 수신기(평균 휘도)도 하나.
7. 편광 추적 켬. `flat-1row.lts` 로 저장.

## 2단계 — 본 계산 전 점검 (하나라도 틀리면 멈추고 고침)

| 점검 | 기대 |
|---|---|
| 다시 읽은 값 ↔ spec | 전부 일치(표로 저장: `readback.csv`) |
| Mie 결과 | μs 2.850 /mm ±1 % · g 0.991 ±0.001. 다르면 단위·분포부터 확인, 그래도 다르면 **농도를 조정해 μs 를 맞춤**(기록) |
| 확산판 ↔ 바 | 같은 n 이라 경계 반사·굴절 0 (광선 1개로 확인) |
| 산란 끔 + 광선 소량 | 에너지 합(수신+흡수+손실) 100 % ±0.5 % · 잃어버린 광선 0.1 % 이하 |
| 좌우 대칭 | x 60 · y 10 기준 양쪽 광속 차이가 노이즈 안 |
| 저장 → 다시 열기 | 같은 값 |

## 3단계 — 본 계산과 비교

1. 광선 1,700만 이상(칸 노이즈 1 % 이하). 계산 시간·PC 사양 기록.
2. 조도 메쉬를 텍스트로 내보내 머리글을 지우고 숫자만 남김(행 = y 1.5→18.5, 열 = x 2→118). 행이 거꾸로면 뒤집기.
3. 실행:

```
python fill_results.py --selftest
python fill_results.py --mesh mesh.csv --power30 <±30° 광속 lm> --source-lm 10 --lum10 <±10° 휘도> --out flat-1row_결과.xlsx
```

4. 결과 엑셀 `[AI 안내]` 6절의 노란 칸(버전·광선 수·시간·노이즈·다르게 넣은 것)을 채움.

UDS 기대값(노이즈 ±0.9 %): 광 효율 24.4 % · 길이 균일도 14.4 % · 폭 균일도 2.4 % · ±10° 평균 휘도 1640 cd/m².
폭 최저값은 아주 어두운 칸이라 칸 노이즈에 민감하다(±0.2 %p 정도는 차이로 보지 말 것).

## 원리상 다른 점

- UDS 는 10° 미만 산란을 직진으로 합침(δ-절단, Milky ≤ 5) — LightTools 는 Mie 전체.
- UDS 는 로그정규를 ±2.5σ 에서 자름 — 농도 환산은 spec 에 반영.
- UDS 비드 흡수 몫(0.4 %)은 바탕 흡수에 합쳐 넣음.

## 넘겨줄 것

`flat-1row.lts` · 사용한 매크로/스크립트 · `readback.csv` · 메쉬 원본 · `flat-1row_결과.xlsx` · 다르게 넣은 것 목록.
