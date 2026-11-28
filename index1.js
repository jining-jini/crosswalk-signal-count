/* =====================================================================
   1. 데이터  (시각은 모두 한국 시각. 측정은 차량 녹색, 화면은 보행 녹색)
   ===================================================================== */

// 횡단보도(방향) 5개. x, y = 지도 위 동그라미 중심 (지도 가로·세로의 %), tx, ty = 시각 두 줄 위치
const CROSSWALKS = {
  1: { name: "정문약국 앞",   x: 46.3, y: 41.1, tx: 50.6, ty: 37.9 },
  2: { name: "빽다방 앞",     x: 64.0, y: 46.9, tx: 68.2, ty: 43.6 },
  3: { name: "집 앞",         x: 60.3, y: 57.8, tx: 62.8, ty: 60.2 },
  4: { name: "대학약국 쪽",   x: 44.8, y: 57.5, tx: 42.0, ty: 60.6 },
  5: { name: "충북대병원 쪽", x: 38.0, y: 46.7, tx: 32.9, ty: 49.8 },
};

// 처음 열었을 때 화면 한가운데에 올 지점 = 오거리 중심 (횡단보도 5개 위치의 평균)
const CENTER = {
  x: Object.values(CROSSWALKS).reduce((a, c) => a + c.x, 0) / 5,   // 지도 가로의 %
  y: Object.values(CROSSWALKS).reduce((a, c) => a + c.y, 0) / 5,   // 지도 세로의 %
};

// 한 바퀴 순서: 4번에서 시작 (제어기가 4번 녹색부터 바퀴를 세고, 전환도 4번부터 시작)
const ORDER = [4, 5, 1, 2, 3];

// 시간표 계획 (주기 C초짜리 바퀴가 계속 반복)
//   base = 그날 0시부터 세어서, 4번 녹색이 켜지는 위치 (C로 나눈 나머지, 초)
//   g[n] = [녹색 켜짐, 녹색 꺼짐(노란불)]  4번 녹색 켜짐을 0초로 놓은 값
//   (방향 사이: 노란불 켜지고 4.1초 뒤 다음 방향 녹색)
const PLANS = {
  am: {        // 180초. 11/22(일) 08시 영상, 11/27 10시 영상, 수·목·금 08:49 측정
    C: 180, base: 115.0, label: "오전 계획",
    g: { 4: [0, 35.8], 5: [39.9, 64.8], 1: [68.9, 104.2], 2: [108.3, 136.2], 3: [140.3, 175.9] },
  },
  midday: {    // 180초. 11/18 3번 영상, 11/19·20 캡처, 11/27 10시 영상
    C: 180, base: 19.0, label: "낮 계획",
    g: { 4: [0, 34.9], 5: [39.0, 64.5], 1: [68.6, 104.4], 2: [108.5, 136.5], 3: [140.6, 175.9] },
  },
  evening: {   // 180초. 11/17 영상(1번 22:56:30.5~22:57:05.5), 11/18 영상(4번 23:01:23.5)
    C: 180, base: 83.5, label: "저녁 계획",
    g: { 4: [0, 35.0], 5: [40.0, 64.0], 1: [67.0, 102.0], 2: [107.0, 135.0], 3: [138.0, 168.0] },
  },
  evening_we: {  // 180초. 주말 낮~저녁 (토 13:29·17:05, 일 18:56 캡처): 평일 저녁보다 약 1.2초 늦음
    C: 180, base: 84.7, label: "주말 저녁 계획",
    g: { 4: [0, 35.0], 5: [40.0, 64.0], 1: [67.0, 102.0], 2: [107.0, 135.0], 3: [138.0, 168.0] },
  },
  night: {     // 170초. 11/18 23시 영상 + 11/19 자정 영상 (매일 0시 기준으로 같은 위치)
    C: 170, base: 149.8, label: "밤 계획",
    g: { 4: [0, 33.95], 5: [38.05, 63.0], 1: [67.1, 101.0], 2: [105.1, 133.0], 3: [137.1, 166.0] },
  },
};

// 전환 바퀴: 영상에서 직접 잰 녹색 [켜짐, 꺼짐] (매일 같은 시각에 똑같이 일어남)
// 전환은 4번 녹색부터 한 바퀴를 길게 늘려서 새 계획 위치에 맞춤
const TRANSITIONS = {
  t00: {   // 자정 맞춤: 210초 (평소 170 + 40)
    label: "자정 맞춤 바퀴 (210초)", src: "11/19 자정 영상",
    g: {
      4: ["00:01:49.9", "00:02:31.9"],
      5: ["00:02:36.0", "00:03:07.9"],
      1: ["00:03:12.0", "00:03:54.9"],
      2: ["00:03:59.0", "00:04:34.9"],
      3: ["00:04:39.0", "00:05:15.9"],
    },
  },
  t08: {   // 밤 → 오전: 약 225초 (170 + 55)
    label: "08시 전환 바퀴 (약 225초)", src: "11/22 08시 영상",
    g: {
      4: ["08:04:09.8", "08:04:53.0"],
      5: ["08:04:57.1", "08:05:31.7"],
      1: ["08:05:35.8", "08:06:20.8"],
      2: ["08:06:24.9", "08:07:00.8"],
      3: ["08:07:04.9", "08:07:50.9"],
    },
  },
  t10: {   // 오전 → 낮: 264초 (180 + 84)
    label: "10시 전환 바퀴 (264초)", src: "11/27 10시 영상",
    g: {
      4: ["10:01:55.0", "10:02:47.4"],
      5: ["10:02:51.5", "10:03:30.4"],
      1: ["10:03:34.5", "10:04:29.4"],
      2: ["10:04:33.5", "10:05:17.4"],
      3: ["10:05:21.5", "10:06:14.9"],
    },
  },
  t23: {   // 저녁 → 밤: 226초
    label: "23시 전환 바퀴 (226초)", src: "11/17·18 23시 영상",
    g: {
      4: ["23:01:23.5", "23:02:08.5"],
      5: ["23:02:12.6", "23:02:47.5"],
      1: ["23:02:51.6", "23:03:38.6"],
      2: ["23:03:42.6", "23:04:21.5"],
      3: ["23:04:25.6", "23:05:05.5"],
    },
  },
};

// 보행 녹색 (실제로 보여 주는 값). 차량 녹색이 켜지고 δ초 뒤에 켜져서 G초 동안 녹색
//   180초 계획: 11/17 19:47 보행 영상 (저녁)  → 오전·낮도 같은 값 사용
//   170초 계획: 11/14 06:24 보행 영상 (밤)
//   전환 바퀴: 차량 녹색만 길어지고 보행 녹색은 전환 직전 계획과 같음 (차량 녹색 시작 기준으로 붙임)
const PED = {
  p180: { d: { 4: 1.2, 5: 1.2, 1: 1.2, 2: 1.2, 3: 1.2 },
          G: { 4: 32.82, 5: 21.83, 1: 32.80, 2: 25.79, 3: 27.80 } },
  p170: { d: { 4: 0.13, 5: 2.08, 1: 0.10, 2: 1.11, 3: 0.10 },
          G: { 4: 32.82, 5: 21.87, 1: 32.80, 2: 25.79, 3: 27.80 } },
};
// 어느 보행 값을 쓰는지 (전환 바퀴는 전환 직전 계획을 따름)
const PED_OF = { am: "p180", midday: "p180", evening: "p180", evening_we: "p180", night: "p170",
                 t00: "p170", t08: "p170", t10: "p180", t23: "p180" };
// 차량 녹색 켜짐 시각(ms) → 보행 녹색 구간
const pedIv = (key, n, vOnMs) => {
  const P = PED[PED_OF[key]], on = vOnMs + P.d[n] * 1000;
  return { on, off: on + P.G[n] * 1000 };
};

// 하루 시간표 (그날 0시 기준. "24:01:48"처럼 24시를 넘는 값은 다음날 새벽까지 이어짐)
// 경계는 4번 녹색이 켜지기 조금 전으로 잡음 (전환은 항상 4번 녹색부터 시작)
// 평일 (월~금)
const WEEKDAY_PLAN = [
  { type: "trans", id: "t00",       from: "00:01:48",   to: "00:05:18" },
  { type: "grid",  plan: "night",   from: "00:05:18",   to: "08:04:08" },
  { type: "trans", id: "t08",       from: "08:04:08",   to: "08:07:53" },
  { type: "grid",  plan: "am",      from: "08:07:53",   to: "10:01:53" },
  { type: "trans", id: "t10",       from: "10:01:53",   to: "10:06:17" },
  { type: "grid",  plan: "midday",  from: "10:06:17",   to: "15:00:20" },   // 4번 15:00:19 녹색은 확실히 켜짐 (길이만 모름)
  { type: "unknown", label: "15시 전환 (아직 측정 전)", from: "15:00:20", to: "15:07:21",
    src: "낮 → 저녁. 4번이 15:00:19 또는 15:03:19부터 64.5초 늘어날 예정 (예측)" },
  { type: "grid",  plan: "evening", from: "15:07:21",   to: "23:01:21.5" },
  { type: "trans", id: "t23",       from: "23:01:21.5", to: "23:05:08" },
  { type: "grid",  plan: "night",   from: "23:05:08",   to: "24:01:48" },   // 자정을 넘어 다음날 00:01:48까지
];

// 주말 (토·일): 오전까지는 평일과 같고, 10시에 오전 → 주말 저녁 계획으로 바로 넘어감 (낮 계획 없음)
const WEEKEND_PLAN = [
  { type: "trans", id: "t00",       from: "00:01:48",   to: "00:05:18" },
  { type: "grid",  plan: "night",   from: "00:05:18",   to: "08:04:08" },
  { type: "trans", id: "t08",       from: "08:04:08",   to: "08:07:53" },
  { type: "grid",  plan: "am",      from: "08:07:53",   to: "10:01:56" },   // 4번 10:01:55 녹색은 확실히 켜짐
  { type: "unknown", label: "10시 전환 (주말, 아직 측정 전)", from: "10:01:56", to: "10:10:23",
    src: "오전 → 주말 저녁. 4번 위치를 30.3초 당기거나 149.7초 미는 바퀴 (모양 모름)" },
  { type: "grid",  plan: "evening_we", from: "10:10:23", to: "23:01:22.7" },
  { type: "trans", id: "t23", shift: 1.2, from: "23:01:22.7", to: "23:05:08" },   // 평일 23시 바퀴를 1.2초 늦춰서 사용
  { type: "grid",  plan: "night",   from: "23:05:08",   to: "24:01:48" },
];
const DAY_PLANS = { weekday: WEEKDAY_PLAN, weekend: WEEKEND_PLAN };
// d0(그날 한국 0시, ms)의 요일로 시간표 고르기: 토(6)·일(0) = 주말
const planOfDay = d0 => { const w = new Date(d0 + 9 * 3600 * 1000).getUTCDay(); return (w === 0 || w === 6) ? "weekend" : "weekday"; };

/* =====================================================================
   2. 시계: 기기 시계 대신 서버 시각에 맞춤
      HEAD 요청을 여러 번 보내 응답의 Date(초 단위)가 바뀌는 순간을 잡아서,
      "서버 시각 − 기기 시각" 차이를 0.1초 안쪽으로 구함 (time.ms와 같은 원리)
   ===================================================================== */

let clockErr = 0;        // 서버 시각 − 기기 시각 (ms). 보정 전에는 0 = 기기 시계 그대로
let clockAcc = null;     // 보정 정확도 ±ms (null = 아직 보정 안 됨 / 실패)
const nowMs = () => Date.now() + clockErr;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let syncing = false;

async function syncClock() {
  if (syncing) return;
  syncing = true;
  const url = location.href.split("#")[0];
  const join = url.includes("?") ? "&" : "?";
  let lo = -Infinity, hi = Infinity, n = 0;
  for (let i = 0; i < 18; i++) {
    const s = Date.now();                          // 보낸 시각 (기기)
    let res;
    try { res = await fetch(`${url}${join}sync=${s}${i}`, { method: "HEAD", cache: "no-store" }); }
    catch (e) { break; }
    const r = Date.now();                          // 받은 시각 (기기)
    const d = Date.parse(res.headers.get("Date") || "");   // 서버가 응답을 만든 시각 (초 단위로 잘림)
    if (!isFinite(d)) break;
    // 서버 시각은 d ~ d+1초 사이, 그때 기기 시각은 s ~ r 사이 → 차이가 들어갈 수 있는 범위를 좁혀 감
    lo = Math.max(lo, d - r);
    hi = Math.min(hi, d + 1000 - s);
    n++;
    if (n >= 4 && hi - lo < 150) break;            // 충분히 좁혀지면 끝
    await sleep(110);                              // 초가 바뀌는 순간을 지나가도록 조금씩 간격
  }
  if (n >= 2) {
    clockErr = (lo + hi) / 2;
    clockAcc = Math.abs(hi - lo) / 2;
  }
  syncing = false;
  showSyncInfo();
}

function showSyncInfo() {
  const el = document.getElementById("syncInfo");
  if (!el) return;
  if (clockAcc === null) { el.textContent = "시계: 서버 시각을 못 받아서 기기 시계를 그대로 씁니다."; return; }
  const dev = -clockErr / 1000;   // 기기가 얼마나 빠른지 (+) / 느린지 (−)
  el.textContent = `시계: 서버 시각에 맞춤 (±${(clockAcc / 1000).toFixed(2)}초). ` +
    `이 기기 시계는 ${Math.abs(dev).toFixed(2)}초 ${dev >= 0 ? "빠름" : "느림"}.`;
}

syncClock();
setInterval(syncClock, 10 * 60 * 1000);                        // 10분마다 다시 맞춤
document.addEventListener("visibilitychange", () => { if (!document.hidden) syncClock(); });   // 다시 열면 맞춤

/* =====================================================================
   3. 계산  (녹색 구간 목록을 미리 만들어 두고, 지금 시각으로 찾기)
   ===================================================================== */

const KST = 9 * 3600 * 1000;
const sec = hms => { const [h, m, s] = hms.split(":").map(Number); return h * 3600 + m * 60 + s; };
const todOf = ms => (((ms + KST) / 1000) % 86400 + 86400) % 86400;   // 한국 자정부터 지난 초
const dayStartOf = ms => ms - todOf(ms) * 1000;                        // 그날 한국 자정 (ms)

for (const list of Object.values(DAY_PLANS)) for (const seg of list) { seg.a = sec(seg.from); seg.b = sec(seg.to); }

// 하루치 보행 녹색 구간 만들기. d0 = 그날 한국 0시 (ms). 모르는 구간은 unk:true 로 표시
function buildDay(d0, out, segs) {
  for (const seg of DAY_PLANS[planOfDay(d0)]) {
    segs.push({ a: d0 + seg.a * 1000, b: d0 + seg.b * 1000, seg });
    if (seg.type === "unknown") {
      for (const n of ORDER) out[n].push({ on: d0 + seg.a * 1000, off: d0 + seg.b * 1000, unk: true });
    } else if (seg.type === "trans") {
      const T = TRANSITIONS[seg.id];
      for (const n of ORDER) {
        const [on] = T.g[n];                                  // 차량 녹색 켜짐 (영상 실측)
        out[n].push(pedIv(seg.id, n, d0 + (sec(on) + (seg.shift || 0)) * 1000));
      }
    } else {
      const P = PLANS[seg.plan];
      for (const n of ORDER) {
        const [r0] = P.g[n];
        let t = P.base + r0 + Math.ceil((seg.a - P.base - r0) / P.C) * P.C;   // 구간 안 첫 차량 녹색
        for (; t < seg.b; t += P.C) out[n].push(pedIv(seg.plan, n, d0 + t * 1000));
      }
    }
  }
}

// 어제~모레 구간을 만들어 두고, 날짜가 바뀌면 다시 만듦
let cache = { day: null, g: null, segs: null };
function ensure(t) {
  const d0 = dayStartOf(t);
  if (cache.day === d0) return;
  const g = { 1: [], 2: [], 3: [], 4: [], 5: [] }, segs = [];
  for (let k = -1; k <= 2; k++) buildDay(d0 + k * 86400 * 1000, g, segs);
  for (const n of ORDER) g[n].sort((x, y) => x.on - y.on);
  cache = { day: d0, g, segs };
}

// 지금 n번 상태: 녹색인지, 남은 초, 다음·다다음 녹색 켜짐 (모르면 null)
function stateNow(n, t) {
  ensure(t);
  let green = false, left = 0, inUnk = false;
  const next = [];
  for (const iv of cache.g[n]) {
    if (iv.off <= t) continue;                                   // 이미 지난 구간
    if (iv.unk) {                                                // 모르는 구간: 그 안에 녹색이 있을 수 있음
      if (iv.on <= t) inUnk = true;
      next.push(null);
    } else if (iv.on <= t) {
      green = true; left = (iv.off - t) / 1000;                   // 지금 녹색
      continue;
    } else {
      next.push(iv.on);
    }
    if (next.length === 2) break;
  }
  const known = !inUnk && (green || next[0] != null);
  if (known && !green) left = (next[0] - t) / 1000;
  return { known, green, left, next };
}

// 지금 어느 구간인지 (화면 아래 줄 표시용)
function segNow(t) {
  ensure(t);
  const s = cache.segs.find(x => x.a <= t && t < x.b);
  if (!s) return "";
  const seg = s.seg;
  if (seg.type === "unknown") return seg.label;
  if (seg.type === "trans") return TRANSITIONS[seg.id].label;
  const P = PLANS[seg.plan];
  return `${P.label} (${P.C}초)`;
}

/* =====================================================================
   4. 지도 확대·이동 (브라우저 확대 대신 직접 처리 → 아래 시계는 크기 그대로)
   ===================================================================== */

const pz = document.getElementById("pz");          // 손가락을 받는 창
const stage = document.getElementById("stage");    // 지도 판 (1000 x 1333px 기준)
const W0 = 1000, H0 = W0 * 4 / 3;
const MAX_FIRST_W = 760;   // 넓은 화면(컴퓨터)에서 처음 지도 너비 상한 (px)
const MAX_ZOOM = 5;        // 처음 크기의 몇 배까지 확대

let vw = 0, vh = 0;                  // 창 크기
let s = 1, tx = 0, ty = 0;           // 지금 배율, 이동량
let sFirst = 1, sMin = 1, sMax = 5;  // 처음 배율, 최소, 최대

function measure() {
  vw = pz.clientWidth; vh = pz.clientHeight;
  const cover = Math.max(vw / W0, vh / H0);     // 빈 곳 없이 화면을 채우는 배율
  const contain = Math.min(vw / W0, vh / H0);   // 지도 전체가 다 보이는 배율
  sFirst = Math.min(cover, MAX_FIRST_W / W0);
  sMin = Math.min(contain, sFirst);
  sMax = sFirst * MAX_ZOOM;
}

// 지도가 창 밖으로 빠져나가 빈 곳이 생기지 않게 제한
function clampView() {
  s = Math.min(sMax, Math.max(sMin, s));
  const w = W0 * s, h = H0 * s;
  // 지도가 창보다 크면: 창 안에 빈 곳이 안 생기게 / 작으면: 지도가 창 밖으로 안 나가게
  tx = w >= vw ? Math.min(0, Math.max(vw - w, tx)) : Math.max(0, Math.min(vw - w, tx));
  ty = h >= vh ? Math.min(0, Math.max(vh - h, ty)) : Math.max(0, Math.min(vh - h, ty));
}

function applyView() {
  clampView();
  stage.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
  // 확대할수록 신호 표시를 거꾸로 줄여서 화면에서 보이는 크기는 그대로 (축소할 땐 지도와 같이 작아짐)
  stage.style.setProperty("--k", Math.min(1, sFirst / s));
}

// 오거리 중심을 화면 한가운데로
function goHome() {
  measure();
  s = sFirst;
  tx = vw / 2 - (CENTER.x / 100) * W0 * s;
  ty = vh / 2 - (CENTER.y / 100) * H0 * s;
  applyView();
}

// (px, py) 지점을 고정한 채로 f 배 확대
function zoomAt(px, py, f) {
  const ns = Math.min(sMax, Math.max(sMin, s * f));
  const k = ns / s;
  tx = px - (px - tx) * k;
  ty = py - (py - ty) * k;
  s = ns;
  applyView();
}

// 손가락 (마우스 포함) 처리: 한 손가락 = 이동, 두 손가락 = 확대·축소
const pts = new Map();
let pair = null;   // 두 손가락일 때 직전 중심점과 거리
function pairInfo() {
  const [a, b] = [...pts.values()];
  return { mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
}
pz.addEventListener("pointerdown", e => {
  try { pz.setPointerCapture(e.pointerId); } catch (_) {}
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  pair = pts.size === 2 ? pairInfo() : null;
});
pz.addEventListener("pointermove", e => {
  const p = pts.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.x = e.clientX; p.y = e.clientY;
  if (pts.size === 1) {
    tx += dx; ty += dy; applyView();
  } else if (pts.size === 2 && pair) {
    const now = pairInfo(), r = pz.getBoundingClientRect();
    tx += now.mx - pair.mx; ty += now.my - pair.my;                       // 두 손가락 같이 끌기
    if (pair.d > 0) zoomAt(now.mx - r.left, now.my - r.top, now.d / pair.d); // 벌리기·오므리기
    else applyView();
    pair = now;
  }
});
function pointerEnd(e) {
  pts.delete(e.pointerId);
  pair = pts.size === 2 ? pairInfo() : null;
}
pz.addEventListener("pointerup", pointerEnd);
pz.addEventListener("pointercancel", pointerEnd);

// 컴퓨터: 마우스 휠·트랙패드로 확대
pz.addEventListener("wheel", e => {
  e.preventDefault();
  const r = pz.getBoundingClientRect();
  const dy = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
  zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
}, { passive: false });

// 아이폰 사파리: 페이지 전체 확대 제스처 막기 (지도 확대는 위에서 직접 처리)
for (const t of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(t, e => e.preventDefault());
}

// 화면 크기가 바뀌면 (회전 등) 보고 있던 곳과 배율을 유지
let started = false;
function onResize() {
  if (!started) { started = true; goHome(); return; }
  const cx = (vw / 2 - tx) / s, cy = (vh / 2 - ty) / s;   // 지금 화면 가운데의 지도 위치
  const ratio = s / sFirst;
  measure();
  s = sFirst * ratio;
  tx = vw / 2 - cx * s; ty = vh / 2 - cy * s;
  applyView();
}
if ("ResizeObserver" in window) new ResizeObserver(onResize).observe(pz);
else { window.addEventListener("resize", onResize); onResize(); }

document.getElementById("homeBtn").addEventListener("click", goHome);

// 정보 창 열고 닫기
const panel = document.getElementById("panel");
document.getElementById("infoBtn").addEventListener("click", () => panel.classList.toggle("hide"));
document.getElementById("panelClose").addEventListener("click", () => panel.classList.add("hide"));
document.addEventListener("keydown", e => { if (e.key === "Escape") panel.classList.add("hide"); });

/* =====================================================================
   5. 화면
   ===================================================================== */

const pad = (x, n = 2) => String(x).padStart(n, "0");
function hms(ms) {
  const t = todOf(ms);
  return `${pad(Math.floor(t / 3600))}:${pad(Math.floor(t / 60) % 60)}:${pad(Math.floor(t) % 60)}`;
}
const hmsR = ms => hms(Math.round(ms / 1000) * 1000);   // 예정 시각은 가까운 초로 반올림
function countText(s) {
  const v = Math.ceil(s - 1e-6);
  return v < 100 ? String(v) : `${Math.floor(v / 60)}:${pad(v % 60)}`;
}

// 신호 표시 만들기: 동그라미와 시각 두 줄을 한 묶음(.sig)으로
const ui = {};
for (const n of [1, 2, 3, 4, 5]) {
  const c = CROSSWALKS[n];
  const sig = document.createElement("div");
  sig.className = "sig";
  sig.style.left = c.x + "%"; sig.style.top = c.y + "%";
  sig.title = `${n}번 ${c.name}`;
  sig.innerHTML = `<div class="dot"></div><div class="times"><div class="l1"></div><div class="l2"></div></div>`;
  // 시각 두 줄: 동그라미 기준 상대 위치 (지도 % → cqw. 세로는 지도가 가로의 4/3)
  const times = sig.querySelector(".times");
  times.style.left = `calc(3.6cqw + ${(c.tx - c.x).toFixed(2)}cqw)`;
  times.style.top = `calc(3.6cqw + ${((c.ty - c.y) * 4 / 3).toFixed(2)}cqw)`;
  stage.appendChild(sig);
  ui[n] = { sig, dot: sig.querySelector(".dot"), l1: times.querySelector(".l1"), l2: times.querySelector(".l2") };
}

// 근거 표
const hm = s => { const v = sec(s) % 86400; return `${pad(Math.floor(v / 3600))}:${pad(Math.floor(v / 60) % 60)}`; };
const segRow = s => {
  let name, len, src;
  if (s.type === "unknown") { name = s.label; len = "?"; src = s.src; }
  else if (s.type === "trans") { const T = TRANSITIONS[s.id]; name = T.label; len = "한 바퀴만 길게"; src = T.src; }
  else { const P = PLANS[s.plan]; name = P.label; len = P.C + "초"; src = `4번 녹색 = 0시 기준 ${P.C}초 칸의 ${P.base}초째`; }
  return `<tr><td>${hm(s.from)} ~ ${hm(s.to)}<br><small>${name}</small></td><td>${len}</td><td>${src}</td></tr>`;
};
document.getElementById("segTable").innerHTML =
  `<tr><td colspan="3"><b>평일 (월~금)</b></td></tr>` + WEEKDAY_PLAN.map(segRow).join("") +
  `<tr><td colspan="3"><b>주말 (토·일)</b></td></tr>` + WEEKEND_PLAN.map(segRow).join("");
document.getElementById("cwTable").innerHTML = ORDER.map(n =>
  `<tr><td>${n}번 ${CROSSWALKS[n].name}</td><td>${PED.p180.G[n].toFixed(1)}초</td><td>${PED.p170.G[n].toFixed(1)}초</td></tr>`).join("");
showSyncInfo();

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
let last = 0;

function frame() {
  const now = nowMs();                    // 서버 시각에 맞춘 지금 시각
  const tod = todOf(now);
  const k = new Date(now + KST);

  document.body.className = (tod >= 6 * 3600 && tod < 18 * 3600) ? "day" : "night";   // 지도 색: 06~18시 밝게
  document.getElementById("clock").innerHTML = `${hms(now)}<small>.${Math.floor(k.getUTCMilliseconds() / 100)}</small>`;
  const dateText = `${k.getUTCFullYear()}.${pad(k.getUTCMonth() + 1)}.${pad(k.getUTCDate())} (${WEEK[k.getUTCDay()]})`;

  if (now - last >= 100 || now < last) {
    last = now;
    const sync = clockAcc === null ? "기기 시계" : "서버 시각";
    document.getElementById("plan").textContent = `${dateText} · ${segNow(now)} · 보행 녹색 · ${sync}`;

    for (const n of ORDER) {
      const st = stateNow(n, now), u = ui[n];
      u.sig.classList.toggle("unk", !st.known);
      u.sig.classList.toggle("go", st.known && st.green === true);
      const txt = st.known ? countText(st.left) : "?";
      u.dot.textContent = txt;
      u.dot.classList.toggle("long", txt.length > 2);
      const show = x => (x === undefined ? "" : x === null ? "?" : hmsR(x));
      u.l1.textContent = show(st.next[0]);   // 다음 녹색
      u.l2.textContent = show(st.next[1]);   // 다다음 녹색
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
