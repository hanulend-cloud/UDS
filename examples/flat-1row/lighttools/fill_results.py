# -*- coding: utf-8 -*-
"""LightTools 수신기 메쉬 → 비교 엑셀 채우기 (원본은 그대로, 새 파일로 저장)
  python fill_results.py --mesh mesh.csv --power30 2.44 --source-lm 10 [--lum10 1640] --out 결과.xlsx
  python fill_results.py --selftest       # UDS 자기 값으로 스크립트 점검
mesh.csv = 숫자만 있는 표(쉼표·탭·공백). 머리글·좌표 열은 지울 것.
  행 = 폭 y 1.5→18.5 (17행) · 열 = 길이 x 2→118 (116열), 1 mm 칸.  0.5 mm 칸(34×232)도 받음 — 가장자리 0.5 mm 제외가 UDS 와 똑같아짐.
값 = 조도(단위 면적당). 칸 총 광속(lm)이어도 칸 크기가 같으면 됨."""
import argparse, os, re, sys
import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
CAND = [os.path.join(HERE, '..', '..', '..', 'docs', 'lighttools-compare', 'flat-1row_UDS-vs-LightTools.xlsx'),
        os.path.join(HERE, 'flat-1row_UDS-vs-LightTools.xlsx'), os.path.join(HERE, '..', 'flat-1row_UDS-vs-LightTools.xlsx')]
NS, NW = 116, 17
mean = lambda v: sum(v) / len(v)
pct = lambda v: [100 * x / max(v) for x in v]
ratio = lambda v: min(v) / max(v)


def read_mesh(path):
    for enc in ('utf-8-sig', 'utf-16', 'cp949'):
        try:
            text = open(path, encoding=enc).read()
            break
        except UnicodeError:
            continue
    else:
        sys.exit('파일 글자 코드를 읽지 못함')
    rows = []
    for i, line in enumerate(text.splitlines(), 1):
        if not line.strip():
            continue
        try:
            rows.append([float(t) for t in re.split(r'[,\t; ]+', line.strip()) if t])
        except ValueError:
            sys.exit(f'{i}행에 숫자가 아닌 값이 있음: {line[:60]!r} — 머리글을 지울 것')
    return rows


def normalise(rows):
    """→ 17행 × 116열. 가로세로가 바뀌었으면 돌려놓고, 0.5 mm 칸은 가장자리 0.5 mm 를 뺀 뒤 1 mm 로 합침"""
    if len({len(r) for r in rows}) != 1:
        sys.exit('행마다 칸 수가 다름')
    shape = (len(rows), len(rows[0]))
    if shape in ((NS, NW), (2 * NS, 2 * NW)):
        rows = [list(c) for c in zip(*rows)]
        shape = shape[::-1]
    if any(v < 0 for r in rows for v in r):
        sys.exit('음수 값이 있음')
    if shape == (NW, NS):
        return rows, False
    if shape == (2 * NW, 2 * NS):
        out = []
        for j in range(NW):
            line = []
            for i in range(NS):
                xs = [1] if i == 0 else [2 * i] if i == NS - 1 else [2 * i, 2 * i + 1]
                line.append(mean([rows[y][x] for y in (2 * j, 2 * j + 1) for x in xs]))
            out.append(line)
        return out, True
    sys.exit(f'메쉬 크기 {shape} — 17×116(1 mm) 또는 34×232(0.5 mm) 이어야 함')


def analyse(m):
    core = m[1:NW - 1]                                  # 폭 중심 −7..7 (UDS 판정 범위 ±7.5 mm)
    length = [mean([r[i] for r in core]) for i in range(NS)]
    width = [mean(r) for r in core]
    edges = [round(k * 11.6) for k in range(11)]
    wins = [ratio([mean(r[a:b]) for r in core]) for a, b in zip(edges, edges[1:])]
    return length, width, min(wins)


def uds(wb):
    L = [r[1] for r in wb['길이1D'].iter_rows(min_row=2, max_row=1 + NS, values_only=True)]
    W = [r[2] for r in wb['폭1D'].iter_rows(min_row=2, max_row=NW - 1, values_only=True)]
    return L, W


def summary(m, wb):
    length, width, win = analyse(m)
    L, W = uds(wb)
    d = [a - b for a, b in zip(pct(length), L)]
    e = [a - b for a, b in zip(pct(width), W)]
    rms = lambda v: (sum(x * x for x in v) / len(v)) ** 0.5
    return length, width, dict(len_u=ratio(length), len_uds=ratio(L), wid_win=win, wid_u=ratio(width), wid_uds=ratio(W),
                               len_rms=rms(d), len_max=max(map(abs, d)), wid_rms=rms(e), wid_max=max(map(abs, e)))


def main():
    for s in (sys.stdout, sys.stderr):
        s.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--mesh'), ap.add_argument('--xlsx'), ap.add_argument('--out')
    ap.add_argument('--power30', type=float, help='±30° 수신기 총 광속(lm)')
    ap.add_argument('--source-lm', type=float, default=10.0)
    ap.add_argument('--lum10', type=float, help='±10° 평균 휘도 cd/m²')
    ap.add_argument('--selftest', action='store_true')
    a = ap.parse_args()
    src = a.xlsx or next((p for p in CAND if os.path.exists(p)), None)
    if not src:
        sys.exit('비교 엑셀을 찾지 못함 — --xlsx 로 지정')
    vals = openpyxl.load_workbook(src, data_only=True)
    if a.selftest:
        mesh = {}
        for r in vals['2D_UDS'].iter_rows(values_only=True):
            if isinstance(r[0], (int, float)):
                mesh[int(r[0])] = list(r[1:NS + 1])
        m = [mesh[k] for k in range(-8, 9)]
        s = summary(m, vals)[2]
        fine = [[v for v in r for _ in (0, 1)] for r in m for _ in (0, 1)]
        same = all(abs(x - y) < 1e-9 for p, q in zip(normalise(fine)[0], m) for x, y in zip(p, q))
        tr = normalise([list(c) for c in zip(*m)])[0] == m
        good = s['len_rms'] < 0.2 and s['wid_rms'] < 0.3 and abs(s['wid_win'] - 0.024) < 0.003 and same and tr
        print(s, '\n점검', '통과' if good else '실패')
        sys.exit(0 if good else 1)
    if not a.mesh or not a.out:
        ap.error('--mesh 와 --out 이 필요함')
    if os.path.abspath(a.out) == os.path.abspath(src):
        sys.exit('원본 엑셀을 덮어쓰지 않음 — 다른 --out 이름을 쓸 것')
    m, half = normalise(read_mesh(a.mesh))
    length, width, s = summary(m, vals)
    wb = openpyxl.load_workbook(src)
    for i, v in enumerate(length):
        wb['길이1D'].cell(2 + i, 3).value = v
    for i, v in enumerate(width):
        wb['폭1D'].cell(2 + i, 4).value = v
    R = wb['결과비교']
    if a.power30 is not None:
        R['D5'] = a.power30 / a.source_lm
    R['D6'], R['D8'] = s['len_u'], s['wid_win']
    if a.lum10 is not None:
        R['D10'] = a.lum10
    wb.calculation.fullCalcOnLoad = True
    wb.save(a.out)
    print('저장:', a.out)
    if not half:
        print('참고: 1 mm 칸은 가장자리 0.5 mm 가 포함됨 → 길이 끝 칸이 약 0.4 %p 달라질 수 있음(0.5 mm 칸이면 없음)')
    p = lambda x: f'{100 * x:.1f}%'
    if a.power30 is not None:
        print(f"광 효율      UDS {p(vals['결과비교']['C5'].value)}  LT {p(a.power30 / a.source_lm)}")
    print(f"길이 균일도  UDS {p(s['len_uds'])}  LT {p(s['len_u'])}")
    print(f"폭(최저 창)  UDS {p(vals['결과비교']['C8'].value)}  LT {p(s['wid_win'])}")
    print(f"폭(길이 평균) UDS {p(s['wid_uds'])}  LT {p(s['wid_u'])}")
    print(f"길이 1D 차이 RMS {s['len_rms']:.2f} %p · 최대 {s['len_max']:.2f} %p")
    print(f"폭 1D 차이   RMS {s['wid_rms']:.2f} %p · 최대 {s['wid_max']:.2f} %p")
    print('합격 기준(일치율 식)은 아직 정하지 않음 — 위 값만 보고할 것')


if __name__ == '__main__':
    main()
