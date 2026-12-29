// 큰 부품의 윤곽 계산 중에도 화면 회전과 선택을 계속할 수 있게 한다.
import { hardEdges } from './edge-lines.js';

self.onmessage = ({ data: [positions, triangles] }) => {
  const edges = hardEdges(positions, triangles, 25);
  self.postMessage(edges, [edges.buffer]);
};
