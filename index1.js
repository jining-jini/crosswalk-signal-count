/* =====================================================================
   1. 데이터  (시각은 모두 한국 시각. 신호 시각은 "차량 녹색" 기준)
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
const PLANS = {
  evening: {   // 180초. 11/17 영상(1번 22:56:30.5~22:57:05.5), 11/18 영상(4번 23:01:23.5), 11/17 19:47 보행 영상
    C: 180, base: 83.5, label: "저녁 계획",
    g: { 4: [0, 35.0], 5: [40.0, 64.0], 1: [67.0, 102.0], 2: [107.0, 135.0], 3: [138.0, 168.0] },
  },
  night: {     // 170초. 11/18 23시 영상 + 11/19 자정 영상 (매일 0시 기준으로 같은 위치)
    C: 170, base: 149.8, label: "밤 계획",
    g: { 4: [0, 33.95], 5: [38.05, 63.0], 1: [67.1, 101.0], 2: [105.1, 133.0], 3: [137.1, 166.0] },
  },
};

// 전환 바퀴: 영상에서 직접 잰 녹색 [켜짐, 꺼짐] (매일 같은 시각에 똑같이 일어남)
const TRANSITIONS = {
  t00: {   // 자정 맞춤: 4번 녹색부터 한 바퀴 210초 (평소 170초 + 40초, 방향마다 7~9초씩)
    label: "자정 맞춤 바퀴 (210초)", src: "11/19 자정 영상",
    g: {
      4: ["00:01:49.9", "00:02:31.9"],
      5: ["00:02:36.0", "00:03:07.9"],
      1: ["00:03:12.0", "00:03:54.9"],
      2: ["00:03:59.0", "00:04:34.9"],
      3: ["00:04:39.0", "00:05:15.9"],
    },
  },
  t23: {   // 저녁 → 밤: 4번 녹색부터 한 바퀴 226초 (방향마다 10~12초씩)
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

// 하루 시간표 (그날 0시 기준. "24:01:48" 처럼 24시를 넘는 값은 다음날 새벽까지 이어짐)
// 경계는 4번 녹색이 켜지기 조금 전으로 잡음 (전환은 항상 4번 녹색부터 시작)
const DAY_PLAN = [
  { type: "trans", id: "t00", from: "00:01:48",   to: "00:05:18" },
  { type: "grid",  plan: "night",   from: "00:05:18",   to: "08:04:08" },
  { type: "grid",  plan: "evening", from: "08:04:08",   to: "23:01:21.5",
    note: "낮 계획 미반영", src: "낮(08:04~저녁 전)은 오전·낮 계획이 아직 안 들어가서 저녁 계획으로 표시 — 이 시간엔 틀림" },
  { type: "trans", id: "t23", from: "23:01:21.5", to: "23:05:08" },
  { type: "grid",  plan: "night",   from: "23:05:08",   to: "24:01:48" },   // 자정을 넘어 다음날 00:01:48까지
];

/* =====================================================================
   2. 계산  (녹색 구간 목록을 미리 만들어 두고, 지금 시각으로 찾기)
   ===================================================================== */

const KST = 9 * 3600 * 1000;
const sec = hms => { const [h, m, s] = hms.split(":").map(Number); return h * 3600 + m * 60 + s; };
const todOf = ms => (((ms + KST) / 1000) % 86400 + 86400) % 86400;   // 한국 자정부터 지난 초
const dayStartOf = ms => ms - todOf(ms) * 1000;                        // 그날 한국 자정 (ms)

for (const seg of DAY_PLAN) { seg.a = sec(seg.from); seg.b = sec(seg.to); }

// 하루치 녹색 구간 만들기. d0 = 그날 한국 0시 (ms)
function buildDay(d0, out, segs) {
  for (const seg of DAY_PLAN) {
    segs.push({ a: d0 + seg.a * 1000, b: d0 + seg.b * 1000, seg });
    if (seg.type === "trans") {
      const T = TRANSITIONS[seg.id];
      for (const n of ORDER) {
        const [on, off] = T.g[n];
        out[n].push({ on: d0 + sec(on) * 1000, off: d0 + sec(off) * 1000 });
      }
    } else {
      const P = PLANS[seg.plan];
      for (const n of ORDER) {
        const [r0, r1] = P.g[n];
        let t = P.base + r0 + Math.ceil((seg.a - P.base - r0) / P.C) * P.C;   // 구간 안 첫 켜짐
        for (; t < seg.b; t += P.C) out[n].push({ on: d0 + t * 1000, off: d0 + (t + r1 - r0) * 1000 });
      }
    }
  }
}

// 어제~모레 구간을 만들어 두고, 날짜가 바뀌면 다시 만듦
let cache = { day: null, g: null, segs: null };
function ensure(nowMs) {
  const d0 = dayStartOf(nowMs);
  if (cache.day === d0) return;
  const g = { 1: [], 2: [], 3: [], 4: [], 5: [] }, segs = [];
  for (let k = -1; k <= 2; k++) buildDay(d0 + k * 86400 * 1000, g, segs);
  for (const n of ORDER) g[n].sort((x, y) => x.on - y.on);
  cache = { day: d0, g, segs };
}

// 지금 n번 상태: 녹색인지, 남은 초, 다음·다다음 녹색 켜짐
function stateNow(n, nowMs) {
  ensure(nowMs);
  const list = cache.g[n];
  let green = false, left = 0;
  const next = [];
  for (const iv of list) {
    if (iv.on <= nowMs && nowMs < iv.off) { green = true; left = (iv.off - nowMs) / 1000; }
    if (iv.on > nowMs) { next.push(iv.on); if (next.length === 2) break; }
  }
  if (!green) left = (next[0] - nowMs) / 1000;
  return { known: true, green, left, next };
}

// 지금 어느 구간인지 (화면 아래 줄 표시용)
function segNow(nowMs) {
  ensure(nowMs);
  const s = cache.segs.find(x => x.a <= nowMs && nowMs < x.b);
  if (!s) return "";
  const seg = s.seg;
  if (seg.type === "trans") return TRANSITIONS[seg.id].label;
  const P = PLANS[seg.plan];
  return `${P.label} (${P.C}초)` + (seg.note ? ` · ${seg.note}` : "");
}

/* =====================================================================
   3. 지도 확대·이동 (브라우저 확대 대신 직접 처리 → 아래 시계는 크기 그대로)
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
   4. 화면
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
document.getElementById("segTable").innerHTML = DAY_PLAN.map(s => {
  const T = s.type === "trans" ? TRANSITIONS[s.id] : null, P = s.type === "grid" ? PLANS[s.plan] : null;
  const len = T ? "한 바퀴만 길게" : P.C + "초";
  const src = T ? T.src : (s.src || (s.plan === "night" ? "0시 기준 4번 녹색 149.8초째, 11/18·19 영상" : "11/17·18 영상"));
  return `<tr><td>${hm(s.from)} ~ ${hm(s.to)}<br><small>${T ? T.label : P.label}</small></td><td>${len}</td><td>${src}</td></tr>`;
}).join("");
document.getElementById("cwTable").innerHTML = ORDER.map(n => {
  const e = PLANS.evening.g[n], ni = PLANS.night.g[n];
  return `<tr><td>${n}번 ${CROSSWALKS[n].name}</td><td>${(e[1] - e[0]).toFixed(1)}초</td><td>${(ni[1] - ni[0]).toFixed(1)}초</td></tr>`;
}).join("");

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
let last = 0;

function frame() {
  const now = Date.now();                 // 보는 사람 기기의 시계를 매번 새로 읽음
  const tod = todOf(now);
  const k = new Date(now + KST);

  document.body.className = (tod >= 6 * 3600 && tod < 18 * 3600) ? "day" : "night";   // 지도 색: 06~18시 밝게
  document.getElementById("clock").innerHTML = `${hms(now)}<small>.${Math.floor(k.getUTCMilliseconds() / 100)}</small>`;
  const dateText = `${k.getUTCFullYear()}.${pad(k.getUTCMonth() + 1)}.${pad(k.getUTCDate())} (${WEEK[k.getUTCDay()]})`;

  if (now - last >= 100) {
    last = now;
    document.getElementById("plan").textContent = `${dateText} · ${segNow(now)} · 차량 녹색 기준`;

    for (const n of ORDER) {
      const st = stateNow(n, now), u = ui[n];
      u.sig.classList.toggle("unk", !st.known);
      u.sig.classList.toggle("go", st.green === true);
      const txt = st.known ? countText(st.left) : "?";
      u.dot.textContent = txt;
      u.dot.classList.toggle("long", txt.length > 2);
      u.l1.textContent = st.next[0] ? hmsR(st.next[0]) : "";   // 다음 녹색
      u.l2.textContent = st.next[1] ? hmsR(st.next[1]) : "";   // 다다음 녹색
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
