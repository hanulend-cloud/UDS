// 파일 메뉴 항목(2026-12-14 사용자: 새로 시작·불러오기가 복잡 → 목적별 묶음). 기능은 그대로, 자리만 옮김.
// 시작(새 프로젝트·열기·예제) / 저장 / 가져오기 ▸ / 내보내기 ▸ / 초기화. 열기… = 프로젝트(.uds·.json)·기구 STEP 모두(파일 종류로 판단)
// examples = examples/index.json 목록(받기 전·실패 = null → '예제 고르기…' 한 줄). 예제 항목 id = 'ex:번호'
export function fileMenuItems({ admin, m3, canExportLed, examples }) {
  const notAdmin = () => !admin();
  return [
    { id: 'new', label: '새 프로젝트' },
    { id: 'open', label: '열기…', key: 'Ctrl+O', tip: '프로젝트(.uds·.json) 또는 기구 STEP(.stp·.step)' },
    { label: '예제 열기', items: examples?.length ? examples.map((x, i) => ({ id: `ex:${i}`, label: x.title, tip: x.about ?? '' })) : [{ id: 'open-sample', label: '예제 고르기…' }] },
    '-',
    { id: 'save-json', label: '저장', key: 'Ctrl+S' },
    { id: 'save-as', label: '다른 이름으로 저장…', key: 'Ctrl+Shift+S' },
    '-',
    { label: '가져오기', items: [
      { id: 'import-mech', label: '기구 STEP…', tip: '도면이 열려 있으면 그 도면에 부품 추가' },
      { id: 'import-mech-whole', label: '기구 STEP, 통째로…', tip: '나누지 않고 읽기 — 느림', hidden: notAdmin },
      { id: 'import-led', label: 'LED STEP…', enabled: m3 },
      '-',
      { id: 'mat-import', label: '소재·표면 DB…', hidden: notAdmin },
    ] },
    { label: '내보내기', items: [
      { id: 'export-mech', label: '기구 STEP', tip: '수정 반영', enabled: m3 },
      { id: 'export-led', label: 'LED STEP', tip: '현재 배치', enabled: canExportLed },
      { id: 'cad-change', label: 'CAD 변경표…', tip: '원래 도면 대비 · TXT', enabled: m3 },
      '-',
      { id: 'mat-export', label: '소재·표면 DB', tip: 'JSON 파일', hidden: notAdmin },
    ] },
    '-',
    { id: 'reset', label: '기본값으로 초기화…' },
  ];
}
