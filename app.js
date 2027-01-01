/* =========================================================
   星穹几何 · Celestial Geometry
   A quiet, offline starfield for a rotating geometry.
   ========================================================= */

(() => {
  "use strict";

  /* -------------------------------------------------------
     Constants
     ------------------------------------------------------- */

  const TAU = Math.PI * 2;
  const FOV = (44 * Math.PI) / 180;
  const CAMERA_Z = 6;
  const SHAPE_RADIUS = 1.18;
  const STORAGE_KEY = "celestial-geometry.settings.v1";
  const MEDIA_DB_NAME = "celestial-geometry.media";
  const MEDIA_DB_VERSION = 1;
  const MEDIA_STORE = "tracks";
  const MAX_POINTS = 96;
  const SETTINGS_BREAKPOINT = 740;
  const PHI = (1 + Math.sqrt(5)) / 2;
  const INV_PHI = 1 / PHI;
  const AXIS_X = { x: 1, y: 0, z: 0 };
  const AXIS_Y = { x: 0, y: 1, z: 0 };

  const THEMES = {
    midnight: {
      name: "星夜",
      colors: { bg: "#05070e", accent: "#9db8ff", secondary: "#c7a7ff" }
    },
    aurora: {
      name: "极光",
      colors: { bg: "#031012", accent: "#77efd2", secondary: "#8aa8ff" }
    },
    nebula: {
      name: "玫瑰星云",
      colors: { bg: "#100713", accent: "#ff9ec9", secondary: "#a58bff" }
    },
    ember: {
      name: "暮金",
      colors: { bg: "#100b05", accent: "#f3c985", secondary: "#ff9073" }
    }
  };

  const PRESET_POINTS = {
    cube: [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]
    ],
    octa: [
      [0, 1, 0], [1, 0, 0], [0, 0, 1],
      [-1, 0, 0], [0, 0, -1], [0, -1, 0]
    ],
    icosa: [
      [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
      [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
      [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]
    ],
    dodeca: [
      [-1, -1, -1], [-1, -1, 1], [-1, 1, -1], [-1, 1, 1],
      [1, -1, -1], [1, -1, 1], [1, 1, -1], [1, 1, 1],
      [0, -INV_PHI, -PHI], [0, -INV_PHI, PHI], [0, INV_PHI, -PHI], [0, INV_PHI, PHI],
      [-INV_PHI, -PHI, 0], [-INV_PHI, PHI, 0], [INV_PHI, -PHI, 0], [INV_PHI, PHI, 0],
      [-PHI, 0, -INV_PHI], [PHI, 0, -INV_PHI], [-PHI, 0, INV_PHI], [PHI, 0, INV_PHI]
    ]
  };

  const CUBE_POINTS_TEXT = PRESET_POINTS.cube
    .map((point) => point.join(", "))
    .join("\n");

  const SAMPLE_POINTS_TEXT = [
    "0, 1.8, 0",
    "1.6, -0.7, 0",
    "-0.8, -0.7, 1.386",
    "-0.8, -0.7, -1.386",
    "0, -1.8, 0"
  ].join("\n");

  const MOTION_LABELS = {
    tumble: "自由翻滚",
    orbit: "轨道漂流",
    pulse: "呼吸脉动",
    sway: "潮汐摆动"
  };

  const BACKDROP_LABELS = {
    cosmos: "星海",
    orbit: "近地轨道",
    moon: "月面日食"
  };

  const BACKDROP_NOTES = {
    cosmos: "星海场景可继续调节下方的巨型天体特效。",
    orbit: "从近地轨道俯瞰地球：云层、夜面灯火与大气辉光会随主题色变化。",
    moon: "月面视角会缓慢循环日食：全食 → 偏食 → 全食。"
  };

  /* -------------------------------------------------------
     Small helpers
     ------------------------------------------------------- */

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const lerp = (from, to, amount) => from + (to - from) * amount;
  const damp = (from, to, lambda, dt) => from + (to - from) * (1 - Math.exp(-lambda * dt));
  const rand = (min, max) => min + Math.random() * (max - min);

  function wrap(value, span) {
    return ((value % span) + span) % span;
  }

  function noise1(index, salt = 0) {
    const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
    return value - Math.floor(value);
  }

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const whole = Math.floor(seconds);
    return `${Math.floor(whole / 60)}:${pad2(whole % 60)}`;
  }

  function hexToRgb(hex) {
    const value = String(hex).replace("#", "").trim();
    if (!/^[0-9a-f]{6}$/i.test(value)) return [255, 255, 255];
    return [
      parseInt(value.slice(0, 2), 16),
      parseInt(value.slice(2, 4), 16),
      parseInt(value.slice(4, 6), 16)
    ];
  }

  function rgba(rgb, alpha) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
  }

  function mixRgb(a, b, amount) {
    const t = clamp(amount, 0, 1);
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function easeOutCubic(value) {
    return 1 - Math.pow(1 - clamp(value, 0, 1), 3);
  }

  function formatMultiplier(value) {
    return `${value.toFixed((value * 10) % 1 === 0 ? 1 : 2)}×`;
  }

  function smoothstep(edge0, edge1, value) {
    const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  // The two large backdrop bodies belong to separate intensity chapters.
  // Their presences must never overlap, so only one is on stage at a time.
  function cosmosPlanetPresence(intensity) {
    return smoothstep(0.06, 0.26, intensity) * (1 - smoothstep(0.54, 0.68, intensity));
  }

  function cosmosBlackHolePresence(intensity) {
    return smoothstep(0.72, 0.90, intensity);
  }

  function isTypingTarget(target) {
    if (!target || !(target instanceof Element)) return false;
    return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
  }

  function isInteractiveTarget(target) {
    if (!target || !(target instanceof Element)) return false;
    return Boolean(target.closest("button, input, textarea, select, a, [contenteditable='true']"));
  }

  function getFocusableElements(root) {
    const selector = [
      "button:not([disabled])",
      "input:not([disabled]):not([type='hidden'])",
      "textarea:not([disabled])",
      "select:not([disabled])",
      "a[href]",
      "[tabindex]:not([tabindex='-1'])"
    ].join(",");
    return Array.from(root.querySelectorAll(selector)).filter((element) => {
      if (element.closest("[inert]") || element.hidden) return false;
      if (element.getAttribute("aria-hidden") === "true") return false;
      return element.offsetWidth > 0 || element.offsetHeight > 0 || element === document.activeElement;
    });
  }

  /* -------------------------------------------------------
     Persistent state
     ------------------------------------------------------- */

  const presets = [
    [15, 5, .8, 0, .35, .25], [30, 10, 1, 1, .6, .5],
    [60, 15, 1.25, 2, 1, 1], [60, 30, 1.5, 3, 1, 1], [60, 60, 2, 4, 1.3, 1]
  ].map(([front, back, scale, texture, glow, dust]) => ({front, back, scale, texture, glow, dust}));
  const options = (values, suffix="") => values.map(v=>[v,String(v)+suffix]);
  const fields = {
    level:["画质预设",["极省电","节能","均衡","精致","极致"].map((s,i)=>[i,s])],
    gpu:["显卡偏好",[["auto","自动"],["low-power","节能优先"],["high-performance","高性能优先"]]],
    front:["前景帧率",options([15,24,30,45,60,90,120]," FPS")],
    back:["背景帧率上限",options([1,5,10,15,24,30,60]," FPS")],
    scale:["背景倍率上限",options([.5,.8,1,1.25,1.5,2],"×")],
    texture:["纹理细节",["最低","低","中","高","最高"].map((s,i)=>[i,s])],
    glow:["背景辉光",[[0,"关闭"],[.35,"微弱"],[.6,"柔和"],[1,"标准"],[1.3,"增强"]]],
    dust:["星尘密度",[[0,"关闭"],[.25,"25%"],[.5,"50%"],[1,"100%"]]],
    adapt:["自适应画质"],idle:["空闲 45 秒后降帧"],monitor:["性能监视器 · F3"]
  };
  function defaultState() {
    return {
      motion: "tumble",
      speed: 1,
      amplitude: 1,
      shape: "cube",
      performance: {level:2, ...presets[2], gpu:"auto", adapt:true, idle:true, monitor:false},
      customPoints: CUBE_POINTS_TEXT,
      theme: "midnight",
      colors: { ...THEMES.midnight.colors },
      gradient: true,
      zoom: 1,
      cosmos: 0.4,
      backdrop: "cosmos",
      glassTransparency: 0,
      clockFormat: "24h",
      keepAwake: true,
      volume: 0.55,
      loopMode: "list",
      reactive: true
    };
  }

  function validColor(value) {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
  }

  function sanitizeState(input) {
    const fallback = defaultState();
    if (!input || typeof input !== "object") return fallback;

    const next = { ...fallback, colors: { ...fallback.colors } };

    if (["tumble", "orbit", "pulse", "sway"].includes(input.motion)) {
      next.motion = input.motion;
    }

    const speed = Number(input.speed);
    if (Number.isFinite(speed)) next.speed = clamp(speed, 0.1, 5);

    const amplitude = Number(input.amplitude);
    if (Number.isFinite(amplitude)) next.amplitude = clamp(amplitude, 0, 4);

    const zoom = Number(input.zoom);
    if (Number.isFinite(zoom)) next.zoom = clamp(zoom, 0.55, 2.2);

    const cosmos = Number(input.cosmos);
    if (Number.isFinite(cosmos)) next.cosmos = clamp(cosmos, 0, 1);

    if (Object.prototype.hasOwnProperty.call(BACKDROP_LABELS, input.backdrop)) {
      next.backdrop = input.backdrop;
    }

    const glassTransparency = Number(input.glassTransparency);
    if (Number.isFinite(glassTransparency)) {
      next.glassTransparency = clamp(glassTransparency, 0, 1);
    }

    if (["12h", "24h"].includes(input.clockFormat)) {
      next.clockFormat = input.clockFormat;
    }

    if (typeof input.gradient === "boolean") next.gradient = input.gradient;
    if (typeof input.keepAwake === "boolean") next.keepAwake = input.keepAwake;

    if (["cube", "octa", "icosa", "dodeca", "custom"].includes(input.shape)) {
      next.shape = input.shape;
    }

    if (typeof input.customPoints === "string" && input.customPoints.trim()) {
      next.customPoints = input.customPoints.slice(0, 24000);
    }

    if (Object.prototype.hasOwnProperty.call(THEMES, input.theme)) {
      next.theme = input.theme;
      next.colors = { ...THEMES[input.theme].colors };
    } else if (input.theme === "custom") {
      next.theme = "custom";
      if (input.colors && typeof input.colors === "object") {
        next.colors = {
          bg: validColor(input.colors.bg) ? input.colors.bg : fallback.colors.bg,
          accent: validColor(input.colors.accent) ? input.colors.accent : fallback.colors.accent,
          secondary: validColor(input.colors.secondary) ? input.colors.secondary : fallback.colors.secondary
        };
      }
    }

    const volume = Number(input.volume);
    if (Number.isFinite(volume)) next.volume = clamp(volume, 0, 1);

    if (["list", "one", "none"].includes(input.loopMode)) {
      next.loopMode = input.loopMode;
    } else if (input.loopMode === "shuffle") {
      next.loopMode = "list";
    }

    if (typeof input.reactive === "boolean") next.reactive = input.reactive;

    for(const [key,[,choices]] of Object.entries(fields)){
      const v=input.performance?.[key];
      if(choices?choices.some(([id])=>id===v):typeof v==="boolean")next.performance[key]=v;
    }
    return next;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      return sanitizeState(JSON.parse(raw));
    } catch (error) {
      return defaultState();
    }
  }

  const state = loadState();

  /* -------------------------------------------------------
     Scene runtime
     ------------------------------------------------------- */

  const scene = {
    w: window.innerWidth,
    h: window.innerHeight,
    dpr: 1,
    time: 0,
    realTime: 0,
    lastFrame: 0,
    pointer: { x: 0, y: 0, targetX: 0, targetY: 0 },
    viewShift: 0,
    viewShiftTarget: 0,
    panelScale: 1,
    panelScaleTarget: 1,
    center: { x: 0, y: 0, z: 0 },
    scale: 1,
    scaleTarget: 1,
    zoom: state.zoom,
    zoomTarget: state.zoom,
    cosmos: state.cosmos,
    cosmosTarget: state.cosmos,
    backdropPhase: 0,
    shapeReveal: 0,
    orientation: randomInitialQuaternion(),
    spin: randomSpinProfile(),
    geometry: null,
    stars: [],
    dust: [],
    palette: {
      bg: hexToRgb(state.colors.bg),
      accent: hexToRgb(state.colors.accent),
      secondary: hexToRgb(state.colors.secondary)
    },
    nebula: null,
    nebulaW: 0,
    nebulaH: 0,
    nebulaDirty: true,
    shot: null,
    nextShot: rand(7, 13),
    bass: 0,
    energy: 0
  };

  let settingsOpen = false;
  let helpOpen = false;
  let uiHidden = false;
  let customOpen = false;
  let previousFocus = null;
  let idleTimer = 0;
  let toastTimer = 0;
  let saveTimer = 0;
  let resetArmTimer = 0;
  let zoomIndicatorTimer = 0;
  let fullscreenExitRequested = false;
  let wakeLock = null;
  let wakeLockRequestPending = false;
  let wakeLockLastAttempt = 0;
  let wakeLockStatus = "idle";

  /* -------------------------------------------------------
     DOM
     ------------------------------------------------------- */

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const dom = {
    body: document.body,
    canvas: $("#scene"),
    topbar: $(".topbar"),
    clock: $("#clock"),
    clockTime: $("#clockTime"),
    clockPeriod: $("#clockPeriod"),
    clockFormatButtons: $$(".clock-format-btn"),
    settingsBtn: $("#settingsBtn"),
    fullscreenBtn: $("#fullscreenBtn"),
    nowPlayingHud: $("#nowPlayingHud"),
    npTitle: $("#npTitle"),
    npBars: $("#npBars"),
    idleHint: $("#idleHint"),
    pauseBadge: $("#pauseBadge"),
    zoomIndicator: $("#zoomIndicator"),
    zoomValue: $("#zoomValue"),
    toast: $("#toast"),
    scrim: $("#scrim"),
    panel: $("#settingsPanel"),
    panelHead: $("#panelHead"),
    panelFoot: $("#panelFoot"),
    settingsScroll: $("#settingsScroll"),
    helpBtn: $("#helpBtn"),
    helpSheet: $("#helpSheet"),
    helpScroll: $(".help-scroll"),
    closeHelpBtn: $("#closeHelpBtn"),
    helpDoneBtn: $("#helpDoneBtn"),
    closeSettingsBtn: $("#closeSettingsBtn"),
    doneSettingsBtn: $("#doneSettingsBtn"),
    resetSettingsBtn: $("#resetSettingsBtn"),
    motionCards: $$(".motion-card"),
    shapeCards: $$(".shape-card"),
    speedRange: $("#speedRange"),
    speedValue: $("#speedValue"),
    amplitudeRange: $("#amplitudeRange"),
    amplitudeValue: $("#amplitudeValue"),
    transparencyRange: $("#transparencyRange"),
    transparencyValue: $("#transparencyValue"),
    gradientToggle: $("#gradientToggle"),
    backdropCards: $$(".backdrop-card"),
    backdropValue: $("#backdropValue"),
    backdropNote: $("#backdropNote"),
    cosmosBlock: $("#cosmosBlock"),
    cosmosRange: $("#cosmosRange"),
    cosmosValue: $("#cosmosValue"),
    keepAwakeToggle: $("#keepAwakeToggle"),
    wakeLockHint: $("#wakeLockHint"),
    customShell: $("#customShell"),
    customToggle: $("#customToggle"),
    customBody: $("#customBody"),
    customPoints: $("#customPoints"),
    customStatus: $("#customStatus"),
    applyCustomBtn: $("#applyCustomBtn"),
    loadSampleBtn: $("#loadSampleBtn"),
    themeCards: $$(".theme-card"),
    bgColor: $("#bgColor"),
    accentColor: $("#accentColor"),
    secondaryColor: $("#secondaryColor"),
    bgColorWell: $("#bgColorWell"),
    accentColorWell: $("#accentColorWell"),
    secondaryColorWell: $("#secondaryColorWell"),
    bgColorHex: $("#bgColorHex"),
    accentColorHex: $("#accentColorHex"),
    secondaryColorHex: $("#secondaryColorHex"),
    musicSection: $("#musicSection"),
    musicDrop: $("#musicDrop"),
    chooseMusicBtn: $("#chooseMusicBtn"),
    audioInput: $("#audioInput"),
    musicStorageHint: $("#musicStorageHint"),
    player: $("#player"),
    trackArt: $("#trackArt"),
    trackTitle: $("#trackTitle"),
    trackIndex: $("#trackIndex"),
    seekRange: $("#seekRange"),
    elapsedTime: $("#elapsedTime"),
    totalTime: $("#totalTime"),
    prevBtn: $("#prevBtn"),
    playBtn: $("#playBtn"),
    nextBtn: $("#nextBtn"),
    playlist: $("#playlist"),
    playlistCount: $("#playlistCount"),
    volumeRange: $("#volumeRange"),
    volumeValue: $("#volumeValue"),
    loopButtons: $$("[data-loop]"),
    reactiveToggle: $("#reactiveToggle")
  };

  let ctx = dom.canvas.getContext("2d", {
    alpha: true,
    desynchronized: false
  });

  if (!ctx) {
    dom.toast.textContent = "当前浏览器不支持 Canvas 动画。";
    dom.toast.classList.add("is-visible", "is-error");
    return;
  }

  /* -------------------------------------------------------
     Geometry: parser, normalization, convex hull
     ------------------------------------------------------- */

  class GeometryError extends Error {}

  function parsePointText(text) {
    const source = String(text ?? "");
    const segments = source.replace(/[\[\]{}()]/g, " ").split(/[\n\r;]+/);
    const points = [];
    let lineNumber = 0;

    for (const segment of segments) {
      lineNumber += 1;
      const cleaned = segment.replace(/#.*$/, "").trim();
      if (!cleaned) continue;

      const numbers = cleaned.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
      if (!numbers || numbers.length === 0) continue;

      if (numbers.length % 3 !== 0) {
        throw new GeometryError(`第 ${lineNumber} 行需要每 3 个数字组成一个顶点（x, y, z）。`);
      }

      for (let index = 0; index < numbers.length; index += 3) {
        const x = Number(numbers[index]);
        const y = Number(numbers[index + 1]);
        const z = Number(numbers[index + 2]);

        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          throw new GeometryError(`第 ${lineNumber} 行含有无法识别的坐标。`);
        }

        points.push([x, y, z]);
      }
    }

    if (points.length > MAX_POINTS) {
      throw new GeometryError(`最多支持 ${MAX_POINTS} 个顶点，当前有 ${points.length} 个。`);
    }

    if (points.length < 4) {
      throw new GeometryError("至少需要 4 个顶点，才能围成一个立体。");
    }

    return points;
  }

  function normalizePoints(rawPoints) {
    if (!Array.isArray(rawPoints) || rawPoints.length < 4) {
      throw new GeometryError("至少需要 4 个顶点，才能围成一个立体。");
    }

    if (rawPoints.length > MAX_POINTS) {
      throw new GeometryError(`最多支持 ${MAX_POINTS} 个顶点。`);
    }

    const finite = rawPoints.map((point, index) => {
      if (!Array.isArray(point) || point.length < 3) {
        throw new GeometryError(`第 ${index + 1} 个顶点的坐标不完整。`);
      }
      const x = Number(point[0]);
      const y = Number(point[1]);
      const z = Number(point[2]);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        throw new GeometryError(`第 ${index + 1} 个顶点含有无效数字。`);
      }
      return [x, y, z];
    });

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;

    for (const point of finite) {
      minX = Math.min(minX, point[0]);
      minY = Math.min(minY, point[1]);
      minZ = Math.min(minZ, point[2]);
      maxX = Math.max(maxX, point[0]);
      maxY = Math.max(maxY, point[1]);
      maxZ = Math.max(maxZ, point[2]);
    }

    const center = [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2];
    let maxRadius = 0;

    for (const point of finite) {
      const dx = point[0] - center[0];
      const dy = point[1] - center[1];
      const dz = point[2] - center[2];
      maxRadius = Math.max(maxRadius, Math.hypot(dx, dy, dz));
    }

    if (maxRadius < 1e-9) {
      throw new GeometryError("所有顶点都重合了，请换一些分散的坐标。");
    }

    const scale = SHAPE_RADIUS / maxRadius;
    const normalized = [];
    const duplicateDistance = 1e-7;

    for (const point of finite) {
      const x = (point[0] - center[0]) * scale;
      const y = (point[1] - center[1]) * scale;
      const z = (point[2] - center[2]) * scale;

      let duplicate = false;
      for (const other of normalized) {
        if (
          Math.abs(other[0] - x) < duplicateDistance &&
          Math.abs(other[1] - y) < duplicateDistance &&
          Math.abs(other[2] - z) < duplicateDistance
        ) {
          duplicate = true;
          break;
        }
      }

      if (!duplicate) normalized.push([x, y, z]);
    }

    if (normalized.length < 4) {
      throw new GeometryError("去掉重合点后不足 4 个顶点，无法形成立体。");
    }

    return normalized;
  }

  function cross3(ax, ay, az, bx, by, bz) {
    return [
      ay * bz - az * by,
      az * bx - ax * bz,
      ax * by - ay * bx
    ];
  }

  function convexHull2D(points) {
    if (points.length < 3) return [];

    const sorted = points
      .slice()
      .sort((a, b) => (a.u === b.u ? a.v - b.v : a.u - b.u));

    const unique = [];
    for (const point of sorted) {
      const last = unique[unique.length - 1];
      if (!last || Math.abs(last.u - point.u) > 1e-9 || Math.abs(last.v - point.v) > 1e-9) {
        unique.push(point);
      }
    }

    if (unique.length < 3) return [];

    const cross = (o, a, b) =>
      (a.u - o.u) * (b.v - o.v) - (a.v - o.v) * (b.u - o.u);

    const lower = [];
    for (const point of unique) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 1e-10) {
        lower.pop();
      }
      lower.push(point);
    }

    const upper = [];
    for (let index = unique.length - 1; index >= 0; index -= 1) {
      const point = unique[index];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 1e-10) {
        upper.pop();
      }
      upper.push(point);
    }

    lower.pop();
    upper.pop();
    const hull = lower.concat(upper);

    if (hull.length < 3) return [];

    let area = 0;
    for (let index = 0; index < hull.length; index += 1) {
      const current = hull[index];
      const next = hull[(index + 1) % hull.length];
      area += current.u * next.v - next.u * current.v;
    }

    if (Math.abs(area) < 1e-10) return [];
    if (area < 0) hull.reverse();
    return hull;
  }

  function orderPlanarFace(pointsOnPlane, nx, ny, nz) {
    let centerX = 0;
    let centerY = 0;
    let centerZ = 0;

    for (const item of pointsOnPlane) {
      centerX += item.point[0];
      centerY += item.point[1];
      centerZ += item.point[2];
    }

    const count = pointsOnPlane.length;
    centerX /= count;
    centerY /= count;
    centerZ /= count;

    let far = null;
    let farDistance = -1;

    for (const item of pointsOnPlane) {
      const dx = item.point[0] - centerX;
      const dy = item.point[1] - centerY;
      const dz = item.point[2] - centerZ;
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance > farDistance) {
        farDistance = distance;
        far = item;
      }
    }

    if (!far || farDistance < 1e-14) return [];

    let ux = far.point[0] - centerX;
    let uy = far.point[1] - centerY;
    let uz = far.point[2] - centerZ;
    const uLength = Math.hypot(ux, uy, uz);
    ux /= uLength;
    uy /= uLength;
    uz /= uLength;

    const vx = ny * uz - nz * uy;
    const vy = nz * ux - nx * uz;
    const vz = nx * uy - ny * ux;

    const projected = pointsOnPlane.map((item) => {
      const dx = item.point[0] - centerX;
      const dy = item.point[1] - centerY;
      const dz = item.point[2] - centerZ;
      return {
        u: dx * ux + dy * uy + dz * uz,
        v: dx * vx + dy * vy + dz * vz,
        index: item.index
      };
    });

    const hull = convexHull2D(projected);
    return hull.map((point) => point.index);
  }

  function computeConvexHull(points) {
    const count = points.length;
    if (count < 4) {
      throw new GeometryError("至少需要 4 个顶点，才能形成立体。");
    }

    const EPS = 1e-7;
    const FLAT_EPS = 4e-7;
    const planes = new Map();
    const canonical = (value) => {
      const rounded = Math.round(value * 100000) / 100000;
      return rounded === 0 ? 0 : rounded;
    };

    for (let i = 0; i < count - 2; i += 1) {
      const a = points[i];

      for (let j = i + 1; j < count - 1; j += 1) {
        const b = points[j];
        const abx = b[0] - a[0];
        const aby = b[1] - a[1];
        const abz = b[2] - a[2];

        for (let k = j + 1; k < count; k += 1) {
          const c = points[k];
          const acx = c[0] - a[0];
          const acy = c[1] - a[1];
          const acz = c[2] - a[2];

          let nx = aby * acz - abz * acy;
          let ny = abz * acx - abx * acz;
          let nz = abx * acy - aby * acx;
          let normalLength = Math.hypot(nx, ny, nz);
          if (normalLength < 1e-10) continue;

          nx /= normalLength;
          ny /= normalLength;
          nz /= normalLength;

          let d = -(nx * a[0] + ny * a[1] + nz * a[2]);
          let hasPositive = false;
          let hasNegative = false;

          for (let p = 0; p < count; p += 1) {
            const point = points[p];
            const side = nx * point[0] + ny * point[1] + nz * point[2] + d;
            if (side > EPS) hasPositive = true;
            else if (side < -EPS) hasNegative = true;
            if (hasPositive && hasNegative) break;
          }

          if (hasPositive && hasNegative) continue;
          if (!hasPositive && !hasNegative) continue;

          if (hasPositive) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
            d = -d;
          }

          const key = `${canonical(nx)}|${canonical(ny)}|${canonical(nz)}|${canonical(d)}`;
          if (planes.has(key)) continue;

          const onPlane = [];
          for (let p = 0; p < count; p += 1) {
            const point = points[p];
            const side = Math.abs(nx * point[0] + ny * point[1] + nz * point[2] + d);
            if (side <= FLAT_EPS) {
              onPlane.push({ point, index: p });
            }
          }

          if (onPlane.length < 3) continue;

          const ordered = orderPlanarFace(onPlane, nx, ny, nz);
          if (ordered.length >= 3) {
            planes.set(key, ordered);
          }
        }
      }
    }

    if (planes.size < 4) {
      throw new GeometryError("这些顶点几乎在同一条线或同一个平面上，无法围成立体。");
    }

    // Numerical plane keys can occasionally produce the same polygon twice
    // on highly symmetric solids. Keep exactly one copy of each face.
    const facesRaw = [];
    const seenFaces = new Set();

    for (const face of planes.values()) {
      const signature = face.slice().sort((a, b) => a - b).join(",");
      if (seenFaces.has(signature)) continue;
      seenFaces.add(signature);
      facesRaw.push(face);
    }

    const usedIndices = [];
    const indexMap = new Map();

    for (const face of facesRaw) {
      for (const vertexIndex of face) {
        if (!indexMap.has(vertexIndex)) {
          indexMap.set(vertexIndex, usedIndices.length);
          usedIndices.push(vertexIndex);
        }
      }
    }

    const vertices = usedIndices.map((index) => points[index].slice());
    const faces = facesRaw.map((face) => face.map((index) => indexMap.get(index)));

    const interior = [0, 0, 0];
    for (const point of vertices) {
      interior[0] += point[0];
      interior[1] += point[1];
      interior[2] += point[2];
    }
    interior[0] /= vertices.length;
    interior[1] /= vertices.length;
    interior[2] /= vertices.length;

    for (const face of faces) {
      if (face.length < 3) continue;

      const a = vertices[face[0]];
      const b = vertices[face[1]];
      const c = vertices[face[2]];
      const normal = cross3(
        b[0] - a[0], b[1] - a[1], b[2] - a[2],
        c[0] - a[0], c[1] - a[1], c[2] - a[2]
      );

      let faceCenterX = 0;
      let faceCenterY = 0;
      let faceCenterZ = 0;
      for (const index of face) {
        faceCenterX += vertices[index][0];
        faceCenterY += vertices[index][1];
        faceCenterZ += vertices[index][2];
      }
      faceCenterX /= face.length;
      faceCenterY /= face.length;
      faceCenterZ /= face.length;

      const outward = normal[0] * (faceCenterX - interior[0]) +
        normal[1] * (faceCenterY - interior[1]) +
        normal[2] * (faceCenterZ - interior[2]);

      if (outward < 0) face.reverse();
    }

    return { vertices, faces };
  }

  function buildGeometry(rawPoints) {
    const normalized = normalizePoints(rawPoints);
    const hull = computeConvexHull(normalized);
    const edgeMap = new Map();

    hull.faces.forEach((face, faceIndex) => {
      for (let index = 0; index < face.length; index += 1) {
        const a = face[index];
        const b = face[(index + 1) % face.length];
        const low = Math.min(a, b);
        const high = Math.max(a, b);
        const key = `${low}:${high}`;

        if (!edgeMap.has(key)) {
          edgeMap.set(key, { a: low, b: high, faces: [] });
        }

        const edge = edgeMap.get(key);
        if (!edge.faces.includes(faceIndex)) edge.faces.push(faceIndex);
      }
    });

    return {
      vertices: hull.vertices,
      faces: hull.faces,
      edges: Array.from(edgeMap.values()),
      inputCount: rawPoints.length,
      stats: {
        vertices: hull.vertices.length,
        faces: hull.faces.length,
        edges: edgeMap.size
      }
    };
  }

  function makePresetGeometry(shapeId) {
    const points = PRESET_POINTS[shapeId];
    if (!points) throw new GeometryError("未知的几何体。");
    const geometry = buildGeometry(points);
    geometry.source = shapeId;
    return geometry;
  }

  /* -------------------------------------------------------
     Quaternion / camera math
     ------------------------------------------------------- */

  function quatFromAxisAngle(axis, angle) {
    const half = angle / 2;
    const sin = Math.sin(half);
    return {
      w: Math.cos(half),
      x: axis.x * sin,
      y: axis.y * sin,
      z: axis.z * sin
    };
  }

  function quatMultiply(a, b) {
    return {
      w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
      x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w
    };
  }

  function quatNormalize(q) {
    const length = Math.hypot(q.w, q.x, q.y, q.z) || 1;
    return {
      w: q.w / length,
      x: q.x / length,
      y: q.y / length,
      z: q.z / length
    };
  }

  function quatToMatrix(q) {
    const x = q.x;
    const y = q.y;
    const z = q.z;
    const w = q.w;
    const xx = x * x;
    const yy = y * y;
    const zz = z * z;
    const xy = x * y;
    const xz = x * z;
    const yz = y * z;
    const wx = w * x;
    const wy = w * y;
    const wz = w * z;

    return [
      1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy),
      2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx),
      2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy)
    ];
  }

  function randomInitialQuaternion() {
    const qx = quatFromAxisAngle(AXIS_X, rand(-0.22, 0.28));
    const qy = quatFromAxisAngle(AXIS_Y, rand(0.34, 0.72));
    const qz = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, rand(-0.2, 0.2));
    return quatNormalize(quatMultiply(qz, quatMultiply(qx, qy)));
  }

  function randomSpinProfile() {
    const sign = Math.random() < 0.5 ? -1 : 1;
    return {
      x: rand(-0.13, 0.13),
      y: sign * rand(0.34, 0.54),
      z: rand(-0.09, 0.09)
    };
  }

  function updateOrientation(dt) {
    if (dt <= 0) return;

    const t = scene.time;
    let wx = 0;
    let wy = 0;
    let wz = 0;

    switch (state.motion) {
      case "tumble":
        wx = scene.spin.x + Math.sin(t * 0.37) * 0.055;
        wy = scene.spin.y;
        wz = scene.spin.z + Math.cos(t * 0.29) * 0.035;
        break;
      case "orbit":
        wx = Math.sin(t * 0.22) * 0.06;
        wy = 0.2 + Math.sin(t * 0.13) * 0.045;
        wz = 0.045;
        break;
      case "pulse":
        wx = Math.sin(t * 0.46) * 0.045;
        wy = 0.17;
        wz = Math.cos(t * 0.31) * 0.025;
        break;
      case "sway":
        wx = Math.sin(t * 0.33 + 0.7) * 0.17;
        wy = Math.sin(t * 0.24) * 0.34;
        wz = Math.sin(t * 0.18 + 1.4) * 0.1;
        break;
      default:
        break;
    }

    const magnitude = Math.hypot(wx, wy, wz);
    if (magnitude < 1e-6) return;

    const delta = quatFromAxisAngle(
      { x: wx / magnitude, y: wy / magnitude, z: wz / magnitude },
      magnitude * dt
    );

    scene.orientation = quatNormalize(quatMultiply(delta, scene.orientation));
  }

  /* -------------------------------------------------------
     Palette & layout
     ------------------------------------------------------- */

  function applyPalette() {
    const bg = hexToRgb(state.colors.bg);
    const accent = hexToRgb(state.colors.accent);
    const secondary = hexToRgb(state.colors.secondary);

    scene.palette = { bg, accent, secondary };
    scene.nebulaDirty = true;

    const root = document.documentElement;
    root.style.setProperty("--bg", state.colors.bg);
    root.style.setProperty("--bg-rgb", bg.join(", "));
    root.style.setProperty("--accent", state.colors.accent);
    root.style.setProperty("--accent-rgb", accent.join(", "));
    root.style.setProperty("--secondary", state.colors.secondary);
    root.style.setProperty("--secondary-rgb", secondary.join(", "));

    const metaTheme = document.querySelector("meta[name='theme-color']");
    if (metaTheme) metaTheme.setAttribute("content", state.colors.bg);
    dom.body.style.background = state.colors.bg;
    dom.canvas.style.background = "transparent";
  }

  function refreshViewShiftTarget() {
    if (!settingsOpen || scene.w < SETTINGS_BREAKPOINT) {
      scene.viewShiftTarget = 0;
      scene.panelScaleTarget = 1;
      return;
    }

    const panelWidth = dom.panel.offsetWidth || Math.min(446, scene.w - 36);
    const freeCenter = (scene.w - panelWidth - 18) / 2;
    scene.viewShiftTarget = (freeCenter - scene.w / 2) * 0.9;
    scene.panelScaleTarget = scene.w < 980 ? 0.9 : 1;
  }

  /* -------------------------------------------------------
     Scene sizing & assets
     ------------------------------------------------------- */

  function resize() {
    const width = Math.max(320, window.innerWidth);
    const height = Math.max(320, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(8294400 / (width * height)));

    skyDue=0;
    scene.w = width;
    scene.h = height;
    scene.dpr = dpr;

    dom.canvas.width = Math.round(width * dpr);
    dom.canvas.height = Math.round(height * dpr);
    dom.canvas.style.width = `${width}px`;
    dom.canvas.style.height = `${height}px`;

    syncStars();
    if (scene.dust.length === 0) createDust();
    scene.nebulaDirty = true;
    refreshViewShiftTarget();
  }

  function makeStar() {
    const layer = Math.random();
    const star = {
      x: Math.random(),
      y: Math.random(),
      z: 0.2 + layer * 0.8,
      size: 0.35 + Math.pow(Math.random(), 3.2) * 1.8,
      driftX: rand(-0.0045, 0.0045),
      driftY: rand(0.0003, 0.0042),
      twinkle: rand(0.18, 0.75),
      phase: rand(0, TAU),
      tone: Math.random() < 0.72 ? 0 : Math.random() < 0.6 ? 1 : 2,
      glow: false
    };
    star.glow = star.size > 1.25 && Math.random() < 0.65;
    return star;
  }

  function refreshStarGroups() {
    const groups = [[], [], []];
    for (const star of scene.stars) groups[star.tone].push(star);
    scene.starGroups = groups;
  }

  function syncStars() {
    const count = clamp(Math.round((scene.w * scene.h) / 2100), 190, 600);

    if (scene.stars.length === 0) {
      for (let index = 0; index < count; index += 1) scene.stars.push(makeStar());
    } else if (scene.stars.length < count) {
      while (scene.stars.length < count) scene.stars.push(makeStar());
    } else if (scene.stars.length > count) {
      scene.stars.length = count;
    }

    refreshStarGroups();
  }

  function createDust() {
    const count = scene.w * scene.h > 900000 ? 58 : 44;
    scene.dust = [];

    for (let index = 0; index < count; index += 1) {
      const radius = rand(1.38, 2.55);
      scene.dust.push({
        angle: rand(0, TAU),
        radius,
        y: rand(-1.55, 1.55),
        speed: rand(0.018, 0.085) * (Math.random() < 0.25 ? -1 : 1),
        bob: rand(0.08, 0.26),
        phase: rand(0, TAU),
        size: rand(0.35, 1.32),
        twinkle: rand(0.2, 0.8),
        tone: Math.random() < 0.5 ? 1 : Math.random() < 0.55 ? 2 : 0,
        glint: Math.random() < 0.12
      });
    }
  }

  function rebuildNebula() {
    const nw = Math.max(280, Math.round(scene.w * 0.52));
    const nh = Math.max(220, Math.round(scene.h * 0.52));

    if (!scene.nebula) {
      scene.nebula = document.createElement("canvas");
    }

    if (scene.nebula.width !== nw || scene.nebula.height !== nh) {
      scene.nebula.width = nw;
      scene.nebula.height = nh;
    }

    scene.nebulaW = nw;
    scene.nebulaH = nh;

    const brush = scene.nebula.getContext("2d");
    brush.clearRect(0, 0, nw, nh);
    brush.globalCompositeOperation = "lighter";

    const accent = scene.palette.accent;
    const secondary = scene.palette.secondary;

    function cloud(x, y, rx, ry, color, alpha, rotation = 0) {
      brush.save();
      brush.translate(nw * x, nh * y);
      brush.rotate(rotation);
      brush.scale(rx * nw, ry * nh);

      const gradient = brush.createRadialGradient(0, 0, 0, 0, 0, 1);
      gradient.addColorStop(0, rgba(color, alpha));
      gradient.addColorStop(0.34, rgba(color, alpha * 0.66));
      gradient.addColorStop(0.7, rgba(color, alpha * 0.16));
      gradient.addColorStop(1, rgba(color, 0));

      brush.fillStyle = gradient;
      brush.beginPath();
      brush.arc(0, 0, 1, 0, TAU);
      brush.fill();
      brush.restore();
    }

    cloud(0.28, 0.4, 0.58, 0.45, accent, 0.15, -0.38);
    cloud(0.76, 0.58, 0.46, 0.42, secondary, 0.105, 0.24);
    cloud(0.56, 0.25, 0.5, 0.3, accent, 0.055, 0.28);
    cloud(0.12, 0.8, 0.34, 0.3, secondary, 0.052, -0.2);
    cloud(0.88, 0.18, 0.27, 0.25, accent, 0.048, 0);

    const band = brush.createLinearGradient(nw * 0.2, nh * 0.15, nw * 0.8, nh * 0.82);
    band.addColorStop(0, "rgba(0, 0, 0, 0)");
    band.addColorStop(0.46, rgba(accent, 0.065));
    band.addColorStop(0.56, rgba(secondary, 0.048));
    band.addColorStop(1, "rgba(0, 0, 0, 0)");

    brush.save();
    brush.translate(nw * 0.5, nh * 0.5);
    brush.rotate(-0.62);
    brush.fillStyle = band;
    brush.fillRect(-nw * 0.75, -nh * 0.055, nw * 1.5, nh * 0.11);
    brush.restore();

    scene.nebulaDirty = false;
  }

  /* -------------------------------------------------------
     Projection
     ------------------------------------------------------- */

  function makeCamera() {
    const minDim = Math.min(scene.w, scene.h);
    const focal = minDim / (2 * Math.tan(FOV / 2));
    const cx = scene.w / 2 + scene.viewShift + scene.pointer.x * scene.w * 0.005;
    const cy = scene.h * 0.49 + scene.pointer.y * scene.h * 0.006;
    return {
      minDim,
      focal,
      camZ: CAMERA_Z,
      cx,
      cy
    };
  }

  function projectPoint(point, camera) {
    const denominator = Math.max(0.5, camera.camZ - point.z);
    const scale = camera.focal / denominator;
    return {
      x: camera.cx + point.x * scale,
      y: camera.cy - point.y * scale,
      z: point.z,
      scale,
      denominator
    };
  }

  /* -------------------------------------------------------
     Audio levels
     ------------------------------------------------------- */

  function decayAudio() {
    scene.bass = damp(scene.bass, 0, 5, 0.016);
    scene.energy = damp(scene.energy, 0, 4, 0.016);
  }

  function updateAudioLevels(dt) {
    let bassTarget = 0;
    let energyTarget = 0;

    if (
      state.reactive &&
      player.analyser &&
      player.frequencyData &&
      !player.audio.paused &&
      player.audio.readyState >= 2
    ) {
      player.analyser.getByteFrequencyData(player.frequencyData);
      const data = player.frequencyData;
      let bass = 0;
      let energy = 0;

      const bassBins = Math.min(10, data.length);
      for (let index = 1; index < bassBins; index += 1) bass += data[index];
      bass /= Math.max(1, bassBins - 1);
      bassTarget = Math.pow(bass / 255, 1.4);

      const bins = Math.min(data.length, 56);
      for (let index = 2; index < bins; index += 1) energy += data[index];
      energy /= Math.max(1, bins - 2);
      energyTarget = Math.pow(energy / 255, 1.25);
    }

    scene.bass = damp(scene.bass, bassTarget, 7, dt);
    scene.energy = damp(scene.energy, energyTarget, 4.5, dt);
  }

  /* -------------------------------------------------------
     Main renderer
     ------------------------------------------------------- */

  function drawBackground() {
    const { w, h } = scene;
    const dpr = scene.dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = state.colors.bg;
    ctx.fillRect(0, 0, w, h);

    if (scene.nebulaDirty) rebuildNebula();

    if (state.backdrop === "cosmos" && scene.nebula) {
      const driftX = Math.sin(scene.time * 0.008) * w * 0.012 - scene.center.x * w * 0.004;
      const driftY = Math.cos(scene.time * 0.006) * h * 0.008 - scene.center.y * h * 0.004;
      const extra = 1.1;

      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = 0.58 + scene.cosmos * 0.42;
      ctx.drawImage(
        scene.nebula,
        -w * (extra - 1) * 0.5 + driftX,
        -h * (extra - 1) * 0.5 + driftY,
        w * extra,
        h * extra
      );
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
  }

  // Frame the near limb in the lower left or upper right, independently of glass zoom.
  function closeUp(blackHole) {
    const {w,h,time,pointer}=scene;
    const span=Math.min(h, w*.64);
    const radius=span*(blackHole ? .475 : .63);
    const x=blackHole ? w*.82 : w*.135;
    const y=blackHole ? h*.56 : h*.815;
    return {
      x:x+span*(.006*Math.sin(time*.016)+.004*pointer.x),
      y:y+span*(.004*Math.cos(time*.013)+.003*pointer.y),
      radius
    };
  }

  function drawDistantPlanet(camera, intensity, presence) {
    if (presence <= 0.004) return;

    const accent = scene.palette.accent;
    const secondary = scene.palette.secondary;
    const t = scene.time;
    const {x:cx,y:cy,radius}=closeUp(false);
    const tilt = -0.24 + Math.sin(t * 0.011) * 0.025;
    const alpha = presence * (0.40 + intensity * 0.08);

    const rings = [
      { radius: 1.37, width: 0.075, brightness: 0.32, color: secondary },
      { radius: 1.56, width: 0.17, brightness: 0.72, color: accent },
      { radius: 1.96, width: 0.35, brightness: 0.62, color: secondary },
      { radius: 2.46, width: 0.27, brightness: 0.48, color: accent },
      { radius: 2.72, width: 0.09, brightness: 0.39, color: secondary },
      { radius: 2.95, width: 0.13, brightness: 0.32, color: accent },
      { radius: 3.25, width: 0.12, brightness: 0.22, color: secondary }
    ];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);

    // A soft atmospheric halo makes the planet recede into the nebula.
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = alpha * 0.75;
    const aura = ctx.createRadialGradient(
      -radius * 0.32,
      -radius * 0.34,
      radius * 0.08,
      0,
      0,
      radius * 2.45
    );
    aura.addColorStop(0, rgba(accent, 0.2));
    aura.addColorStop(0.38, rgba(secondary, 0.07));
    aura.addColorStop(1, rgba(secondary, 0));
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 2.45, 0, TAU);
    ctx.fill();

    // Back half of the rings: mostly hidden by the planet, with the sides
    // stretching into the dark.
    ctx.save();
    ctx.scale(1, 0.26);
    ctx.globalCompositeOperation = "lighter";
    for (const ring of rings) {
      ctx.globalAlpha = alpha * ring.brightness * 0.34;
      ctx.strokeStyle = rgba(ring.color, 1);
      ctx.lineWidth = radius * ring.width;
      ctx.beginPath();
      ctx.arc(0, 0, radius * ring.radius, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();

    // The planet itself. The body opacity is higher than the rings so it
    // reads as a solid, distant world rather than a translucent bubble.
    const bodyAlpha = Math.min(0.82, alpha * 1.65);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = bodyAlpha;
    const body = ctx.createRadialGradient(
      -radius * 0.38,
      -radius * 0.4,
      radius * 0.04,
      0,
      0,
      radius * 1.05
    );
    body.addColorStop(0, rgba(mixRgb(accent, [242, 248, 255], 0.26), 0.52));
    body.addColorStop(0.36, rgba(accent, 0.21));
    body.addColorStop(0.72, rgba(secondary, 0.08));
    body.addColorStop(1, "rgba(2, 4, 9, 0.92)");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fill();

    // Faint atmospheric bands.
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.clip();
    ctx.globalAlpha = bodyAlpha * 0.5;
    for (let index = 0; index < 3; index += 1) {
      ctx.fillStyle = rgba(index === 1 ? secondary : accent, index === 1 ? 0.12 : 0.075);
      ctx.beginPath();
      ctx.ellipse(0, -radius * 0.22 + index * radius * 0.23, radius * 1.03, radius * 0.055, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Faint global rim, then a brighter lit limb.
    ctx.globalAlpha = alpha * 0.3;
    ctx.strokeStyle = rgba(accent, 0.48);
    ctx.lineWidth = Math.max(0.7, radius * 0.0035);
    ctx.beginPath();
    ctx.arc(0, 0, radius - 0.5, 0, TAU);
    ctx.stroke();

    ctx.globalAlpha = Math.min(0.9, alpha * 0.92);
    ctx.strokeStyle = rgba(mixRgb(accent, [255, 255, 255], 0.34), 0.5);
    ctx.lineWidth = Math.max(0.9, radius * 0.006);
    ctx.beginPath();
    ctx.arc(0, 0, radius - 0.6, Math.PI * 0.94, Math.PI * 1.52);
    ctx.stroke();

    // Ring section in front of the planet.
    ctx.save();
    ctx.scale(1, 0.26);
    ctx.globalCompositeOperation = "lighter";
    for (const ring of rings) {
      ctx.globalAlpha = alpha * ring.brightness * 0.58;
      ctx.strokeStyle = rgba(ring.color, 1);
      ctx.lineWidth = radius * ring.width;
      ctx.beginPath();
      ctx.arc(0, 0, radius * ring.radius, 0, Math.PI);
      ctx.stroke();
    }
    ctx.restore();

    if (intensity > 0.46) {
      const moonAngle = t * 0.055 + 2.1;
      const moonX = Math.cos(moonAngle) * radius * 2.18;
      const moonY = Math.sin(moonAngle) * radius * 0.58;
      const moonSize = Math.max(0.7, radius * 0.032);
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alpha * 0.58;
      ctx.fillStyle = rgba(mixRgb(accent, [255, 255, 255], 0.38), 0.9);
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonSize, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawBlackHole(camera, intensity, presence) {
    if (presence <= 0.004) return;

    const accent = scene.palette.accent;
    const secondary = scene.palette.secondary;
    const warm = mixRgb([255, 156, 86], accent, 0.1);
    const brightWarm = mixRgb([255, 236, 202], secondary, 0.04);
    const t = scene.time;
    const {x:cx,y:cy,radius:shadowRadius}=closeUp(true);
    const radius=shadowRadius/.78;
    const tilt = -0.30 + Math.sin(t * 0.009) * 0.025;
    const alpha = presence * (0.64 + intensity * 0.12);

    ctx.save();
    ctx.translate(cx, cy);

    // Distant, warm corona.
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = alpha;
    const halo = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius * 3.35);
    halo.addColorStop(0, rgba(warm, 0.2));
    halo.addColorStop(0.34, rgba(warm, 0.07));
    halo.addColorStop(0.7, rgba(secondary, 0.035));
    halo.addColorStop(1, rgba(secondary, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 3.35, 0, TAU);
    ctx.fill();

    // Accretion disk: a warm, asymmetric band that glows around the void.
    ctx.save();
    ctx.rotate(tilt);
    ctx.scale(1.83, 0.48);

    const diskGlow = ctx.createRadialGradient(0, 0, radius * 0.35, 0, 0, radius * 2.15);
    diskGlow.addColorStop(0, rgba(warm, 0));
    diskGlow.addColorStop(0.46, rgba(warm, 0.12));
    diskGlow.addColorStop(0.62, rgba(brightWarm, 0.3));
    diskGlow.addColorStop(0.78, rgba(warm, 0.12));
    diskGlow.addColorStop(1, rgba(warm, 0));
    ctx.globalAlpha = alpha * 0.95;
    ctx.fillStyle = diskGlow;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 2.15, 0, TAU);
    ctx.fill();

    const disk = ctx.createLinearGradient(-radius * 2.1, 0, radius * 2.1, 0);
    disk.addColorStop(0, rgba(warm, 0));
    disk.addColorStop(0.2, rgba(warm, 0.58));
    disk.addColorStop(0.42, rgba(brightWarm, 0.9));
    disk.addColorStop(0.55, "rgba(255, 247, 230, 0.98)");
    disk.addColorStop(0.7, rgba(warm, 0.62));
    disk.addColorStop(1, rgba(warm, 0));

    ctx.strokeStyle = disk;
    ctx.globalAlpha = alpha * 0.32;
    ctx.lineWidth = radius * 0.51;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.55, 0, TAU);
    ctx.stroke();

    ctx.globalAlpha = alpha * 0.62;
    ctx.lineWidth = radius * 0.14;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.34, 0, TAU);
    ctx.stroke();

    ctx.globalAlpha = alpha * 0.92;
    ctx.strokeStyle = rgba(brightWarm, 0.96);
    ctx.lineWidth = Math.max(1.1, radius * 0.032);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.07, 0, TAU);
    ctx.stroke();

    // A bright knot moving around the disk.
    const hotAngle = t * 0.42;
    const hotX = Math.cos(hotAngle) * radius * 1.55;
    const hotY = Math.sin(hotAngle) * radius * 1.55;
    ctx.globalAlpha = alpha * 0.82;
    const hot = ctx.createRadialGradient(hotX, hotY, 0, hotX, hotY, radius * 0.26);
    hot.addColorStop(0, "rgba(255, 251, 240, 0.98)");
    hot.addColorStop(0.25, rgba(brightWarm, 0.62));
    hot.addColorStop(1, rgba(warm, 0));
    ctx.fillStyle = hot;
    ctx.beginPath();
    ctx.arc(hotX, hotY, radius * 0.26, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Event horizon. It fades in with the body instead of appearing instantly.
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = clamp(presence * 1.28, 0, 1);
    const core = ctx.createRadialGradient(-radius * 0.06, -radius * 0.06, radius * 0.02, 0, 0, radius * 0.78);
    core.addColorStop(0, "rgba(0, 0, 0, 0.99)");
    core.addColorStop(0.78, "rgba(1, 2, 5, 0.97)");
    core.addColorStop(0.95, "rgba(5, 4, 6, 0.45)");
    core.addColorStop(1, "rgba(2, 4, 9, 0.03)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.78, 0, TAU);
    ctx.fill();

    // Photon ring with a warm highlight, plus a lensed arc above the void.
    ctx.globalCompositeOperation = "lighter";
    const rim = ctx.createLinearGradient(-radius * 0.7, -radius * 0.7, radius * 0.7, radius * 0.7);
    rim.addColorStop(0, rgba(warm, 0.35));
    rim.addColorStop(0.45, rgba(brightWarm, 0.94));
    rim.addColorStop(1, rgba(warm, 0.22));
    ctx.globalAlpha = alpha * 0.98;
    ctx.strokeStyle = rim;
    ctx.lineWidth = Math.max(1.4, radius * 0.01);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.8, 0, TAU);
    ctx.stroke();

    ctx.globalAlpha = alpha * 0.55;
    ctx.strokeStyle = rgba(brightWarm, 0.9);
    ctx.lineWidth = Math.max(1.3, radius * 0.007);
    ctx.beginPath();
    ctx.ellipse(0, -radius * 0.06, radius * 0.94, radius * 0.5, tilt, Math.PI * 1.02, Math.PI * 1.98);
    ctx.stroke();

    // The near side of the disk crosses in front of the event horizon.
    ctx.save();
    ctx.rotate(tilt);
    ctx.scale(1.83, 0.48);
    const front = ctx.createLinearGradient(-radius * 2, 0, radius * 2, 0);
    front.addColorStop(0, rgba(warm, 0));
    front.addColorStop(0.28, rgba(warm, 0.5));
    front.addColorStop(0.5, rgba(brightWarm, 0.75));
    front.addColorStop(0.72, rgba(warm, 0.45));
    front.addColorStop(1, rgba(warm, 0));
    ctx.globalAlpha = alpha * 0.62;
    ctx.strokeStyle = front;
    ctx.lineWidth = Math.max(1, radius * 0.16);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.45, 0.14, Math.PI - 0.14);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function drawCosmosBackdrop(camera) {
    const intensity = scene.cosmos;
    if (intensity <= 0.01) return;

    const planetPresence = cosmosPlanetPresence(intensity);
    const blackHolePresence = cosmosBlackHolePresence(intensity);

    // These chapters are mutually exclusive. The fade-out gap lets the
    // planet leave the stage before the black hole begins to emerge.
    if (planetPresence > 0.004) {
      drawDistantPlanet(camera, intensity, planetPresence);
    } else if (blackHolePresence > 0.004) {
      drawBlackHole(camera, intensity, blackHolePresence);
    }
  }

  function drawOrbitBackdrop(camera) {
    const { w, h } = scene;
    const minDim = camera.minDim;
    const accent = scene.palette.accent;
    const secondary = scene.palette.secondary;
    const t = scene.time;
    const pointer = scene.pointer;

    const earthRadius = Math.max(w * 0.82, h * 1.14);
    const cx = w * 0.37 + Math.sin(t * 0.006) * w * 0.006 - scene.center.x * 6 + pointer.x * 4;
    const cy = h + earthRadius * 0.52 - scene.center.y * 4 + pointer.y * 2;

    // The atmosphere bleeds into space above the limb.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const halo = ctx.createRadialGradient(
      cx,
      cy,
      earthRadius * 0.96,
      cx,
      cy,
      earthRadius + minDim * 0.26
    );
    halo.addColorStop(0, rgba(mixRgb(accent, [146, 218, 255], 0.5), 0));
    halo.addColorStop(0.07, rgba(mixRgb(accent, [146, 218, 255], 0.5), 0.24 + scene.bass * 0.022));
    halo.addColorStop(0.34, rgba(accent, 0.07));
    halo.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, earthRadius + minDim * 0.26, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Earth's surface, clouds and city lights.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, earthRadius, 0, TAU);
    ctx.clip();

    ctx.fillStyle = "rgb(4, 17, 31)";
    ctx.fillRect(cx - earthRadius, cy - earthRadius, earthRadius * 2, earthRadius * 2);

    const surface = ctx.createRadialGradient(
      cx - earthRadius * 0.34,
      cy - earthRadius * 0.82,
      earthRadius * 0.04,
      cx,
      cy,
      earthRadius * 1.06
    );
    surface.addColorStop(0, rgba(mixRgb(accent, [196, 238, 255], 0.56), 0.84));
    surface.addColorStop(0.18, rgba(mixRgb(accent, [72, 160, 208], 0.4), 0.66));
    surface.addColorStop(0.46, rgba([16, 57, 92], 0.8));
    surface.addColorStop(0.76, rgba([4, 15, 30], 0.95));
    surface.addColorStop(1, "rgba(1, 4, 10, 0.99)");
    ctx.fillStyle = surface;
    ctx.fillRect(cx - earthRadius, cy - earthRadius, earthRadius * 2, earthRadius * 2);

    // Soft cloud belts and flecks across the visible upper cap.
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (let index = 0; index < 22; index += 1) {
      const relativeX = (noise1(index, 1) * 2 - 1) * earthRadius * 0.74;
      const relativeY = -earthRadius * (0.63 + noise1(index, 2) * 0.33);
      if (relativeX * relativeX + relativeY * relativeY > earthRadius * earthRadius * 0.955) continue;
      const px = cx + relativeX;
      const py = cy + relativeY;
      const rx = earthRadius * (0.05 + noise1(index, 3) * 0.19);
      const ry = Math.max(1, earthRadius * (0.012 + noise1(index, 4) * 0.022));
      const rotation = (noise1(index, 5) - 0.5) * 0.34;
      const squash = Math.max(0.05, ry / rx);
      const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      cloud.addColorStop(0, rgba(mixRgb([229, 245, 255], accent, 0.1), 0.54));
      cloud.addColorStop(0.55, rgba(mixRgb([205, 234, 255], accent, 0.08), 0.2));
      cloud.addColorStop(1, rgba([205, 234, 255], 0));
      ctx.globalAlpha = 0.15 + noise1(index, 6) * 0.16;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rotation);
      ctx.scale(1, squash);
      ctx.fillStyle = cloud;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    for (let index = 0; index < 5; index += 1) {
      const radius = earthRadius * (0.69 + index * 0.043);
      const start = -Math.PI * 0.93 + index * 0.05;
      const end = start + Math.PI * 0.18 + noise1(index, 7) * 0.34;
      ctx.globalAlpha = 0.075 + index * 0.016;
      ctx.strokeStyle = rgba(mixRgb([221, 241, 255], secondary, 0.18), 0.72);
      ctx.lineWidth = Math.max(1, earthRadius * 0.008);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, start, end);
      ctx.stroke();
    }
    ctx.restore();

    // The night side follows the same upper-left light as the surface.
    const night = ctx.createLinearGradient(
      cx - earthRadius * 0.3,
      cy - earthRadius * 0.95,
      cx + earthRadius * 0.6,
      cy - earthRadius * 0.05
    );
    night.addColorStop(0, "rgba(1, 4, 10, 0)");
    night.addColorStop(0.52, "rgba(1, 4, 10, 0.1)");
    night.addColorStop(1, "rgba(1, 4, 10, 0.46)");
    ctx.globalAlpha = 1;
    ctx.fillStyle = night;
    ctx.fillRect(cx - earthRadius, cy - earthRadius, earthRadius * 2, earthRadius * 2);

    // A few city lights wake up on the night side.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let index = 0; index < 74; index += 1) {
      const relativeX = (noise1(index, 11) * 2 - 1) * earthRadius * 0.72;
      const relativeY = -earthRadius * (0.64 + noise1(index, 12) * 0.32);
      if (relativeX * relativeX + relativeY * relativeY > earthRadius * earthRadius * 0.94) continue;
      const px = cx + relativeX;
      const py = cy + relativeY;
      const nightness = clamp(0.22 + relativeX / (earthRadius * 0.9), 0, 1);
      const twinkle = 0.55 + 0.45 * Math.sin(t * (0.55 + noise1(index, 13) * 0.8) + index * 1.7);
      const alpha = (0.16 + noise1(index, 14) * 0.54) * nightness * twinkle;
      if (alpha < 0.012) continue;
      const size = 0.7 + noise1(index, 15) * 1.45;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgb(255, 215, 157)";
      ctx.beginPath();
      ctx.arc(px, py, size, 0, TAU);
      ctx.fill();
      if (index % 3 === 0) {
        ctx.globalAlpha = alpha * 0.22;
        ctx.beginPath();
        ctx.arc(px, py, size * 2.8, 0, TAU);
        ctx.fill();
      }
    }

    const lightClusters = [
      { x: cx + earthRadius * 0.34, y: cy - earthRadius * 0.75, spreadX: earthRadius * 0.085, spreadY: earthRadius * 0.042 },
      { x: cx + earthRadius * 0.13, y: cy - earthRadius * 0.89, spreadX: earthRadius * 0.06, spreadY: earthRadius * 0.034 }
    ];
    for (let clusterIndex = 0; clusterIndex < lightClusters.length; clusterIndex += 1) {
      const cluster = lightClusters[clusterIndex];
      const clusterGlow = ctx.createRadialGradient(cluster.x, cluster.y, 0, cluster.x, cluster.y, cluster.spreadX * 1.8);
      clusterGlow.addColorStop(0, "rgba(255, 201, 128, 0.1)");
      clusterGlow.addColorStop(1, "rgba(255, 201, 128, 0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = clusterGlow;
      ctx.beginPath();
      ctx.arc(cluster.x, cluster.y, cluster.spreadX * 1.8, 0, TAU);
      ctx.fill();

      for (let index = 0; index < 15; index += 1) {
        const px = cluster.x + (noise1(index + clusterIndex * 20, 31) - 0.5) * cluster.spreadX * 2;
        const py = cluster.y + (noise1(index + clusterIndex * 20, 32) - 0.5) * cluster.spreadY * 2;
        const twinkle = 0.6 + 0.4 * Math.sin(t * (0.7 + noise1(index, 33) * 0.6) + index * 2.1);
        ctx.globalAlpha = (0.2 + noise1(index, 34) * 0.48) * twinkle;
        ctx.fillStyle = "rgb(255, 221, 169)";
        ctx.beginPath();
        ctx.arc(px, py, 0.65 + noise1(index, 35) * 0.95, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.restore();

    // The bright atmospheric limb, with a sunrise glint on the sunward side.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.58;
    ctx.strokeStyle = rgba(mixRgb(accent, [146, 218, 255], 0.45), 0.18);
    ctx.lineWidth = Math.max(9, minDim * 0.04);
    ctx.beginPath();
    ctx.arc(cx, cy, earthRadius - minDim * 0.004, 0, TAU);
    ctx.stroke();

    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = rgba(mixRgb(accent, [182, 231, 255], 0.5), 0.22);
    ctx.lineWidth = Math.max(3, minDim * 0.013);
    ctx.beginPath();
    ctx.arc(cx, cy, earthRadius - minDim * 0.002, -Math.PI * 0.98, -Math.PI * 0.02);
    ctx.stroke();

    ctx.globalAlpha = 0.82;
    ctx.strokeStyle = rgba(mixRgb(accent, [224, 246, 255], 0.58), 0.62);
    ctx.lineWidth = Math.max(1.1, minDim * 0.0026);
    ctx.beginPath();
    ctx.arc(cx, cy, earthRadius - 0.7, -Math.PI * 0.98, -Math.PI * 0.02);
    ctx.stroke();

    const glint = ctx.createRadialGradient(
      cx - earthRadius * 0.6,
      cy - earthRadius * 0.8,
      0,
      cx - earthRadius * 0.6,
      cy - earthRadius * 0.8,
      minDim * 0.23
    );
    glint.addColorStop(0, rgba(mixRgb(accent, [224, 249, 255], 0.58), 0.2));
    glint.addColorStop(0.45, rgba(accent, 0.05));
    glint.addColorStop(1, rgba(accent, 0));
    ctx.globalAlpha = 1;
    ctx.fillStyle = glint;
    ctx.beginPath();
    ctx.arc(cx - earthRadius * 0.6, cy - earthRadius * 0.8, minDim * 0.23, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function lunarRidge(x, w, base, amplitude) {
    const n = x / Math.max(1, w);
    return (
      base +
      Math.sin(n * 7.4 + 0.7) * amplitude +
      Math.sin(n * 17.2 + 2.1) * amplitude * 0.44 +
      Math.sin(n * 31.7 + 4.4) * amplitude * 0.17
    );
  }

  function drawLunarTerrain(camera) {
    const { w, h } = scene;
    const accent = scene.palette.accent;
    const bg = scene.palette.bg;

    const farBase = h * 0.745;
    const farAmp = h * 0.019;
    const nearBase = h * 0.85;
    const nearAmp = h * 0.025;

    const farPath = new Path2D();
    farPath.moveTo(0, h);
    for (let x = 0; x <= w + 8; x += 8) {
      farPath.lineTo(x, lunarRidge(x, w, farBase, farAmp));
    }
    farPath.lineTo(w, h);
    farPath.closePath();

    const farFill = ctx.createLinearGradient(0, h * 0.7, 0, h);
    farFill.addColorStop(0, rgba(mixRgb([40, 47, 60], accent, 0.17), 1));
    farFill.addColorStop(0.24, rgba([16, 21, 31], 1));
    farFill.addColorStop(0.66, rgba([7, 10, 17], 1));
    farFill.addColorStop(1, "rgba(2, 4, 8, 1)");
    ctx.fillStyle = farFill;
    ctx.fill(farPath);

    // A thin earthshine edge catches the far ridge.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = rgba(mixRgb([187, 207, 233], accent, 0.2), 0.45);
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    for (let x = 0; x <= w + 8; x += 8) {
      const y = lunarRidge(x, w, farBase, farAmp);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    const nearPath = new Path2D();
    nearPath.moveTo(0, h);
    for (let x = 0; x <= w + 8; x += 8) {
      nearPath.lineTo(x, lunarRidge(x, w, nearBase, nearAmp) + Math.sin(x / w * 4.3) * h * 0.008);
    }
    nearPath.lineTo(w, h);
    nearPath.closePath();

    const nearFill = ctx.createLinearGradient(0, nearBase - nearAmp, 0, h);
    nearFill.addColorStop(0, rgba(mixRgb([28, 34, 46], bg, 0.22), 1));
    nearFill.addColorStop(0.58, "rgba(8, 11, 18, 1)");
    nearFill.addColorStop(1, "rgba(2, 3, 7, 1)");
    ctx.fillStyle = nearFill;
    ctx.fill(nearPath);

    // A low rim catches the last earthshine.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = rgba(accent, 0.42);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let x = 0; x <= w + 8; x += 8) {
      const y = lunarRidge(x, w, nearBase, nearAmp) + Math.sin(x / w * 4.3) * h * 0.008;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // Craters are clipped to the foreground so their rims never float in the sky.
    ctx.save();
    ctx.clip(nearPath);
    const craters = [
      { x: w * 0.16, y: h * 0.9, rx: w * 0.135, ry: h * 0.04, rim: 0.52 },
      { x: w * 0.7, y: h * 0.94, rx: w * 0.17, ry: h * 0.033, rim: 0.4 },
      { x: w * 0.47, y: h * 0.99, rx: w * 0.1, ry: h * 0.025, rim: 0.3 }
    ];
    for (const crater of craters) {
      ctx.globalAlpha = 0.62;
      ctx.fillStyle = "rgba(0, 0, 0, 0.46)";
      ctx.beginPath();
      ctx.ellipse(crater.x, crater.y, crater.rx, crater.ry, -0.05, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = crater.rim;
      ctx.strokeStyle = rgba(mixRgb(accent, [203, 218, 241], 0.4), 0.34);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(crater.x, crater.y, crater.rx, crater.ry, -0.05, Math.PI * 1.02, Math.PI * 1.94);
      ctx.stroke();
    }

    // A few pebbles catch the corona.
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = rgba(accent, 0.55);
    for (let index = 0; index < 26; index += 1) {
      const px = noise1(index, 21) * w;
      const py = nearBase + noise1(index, 22) * (h - nearBase);
      const size = 0.5 + noise1(index, 23) * 1.2;
      ctx.beginPath();
      ctx.arc(px, py, size, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // A faint drift of dust and earthshine above the horizon.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const haze = ctx.createLinearGradient(0, farBase - h * 0.06, 0, nearBase);
    haze.addColorStop(0, rgba(accent, 0));
    haze.addColorStop(0.45, rgba(mixRgb(accent, [178, 202, 230], 0.3), 0.055));
    haze.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = haze;
    ctx.fillRect(0, farBase - h * 0.06, w, nearBase - farBase + h * 0.06);
    ctx.restore();
  }

  function drawLunarEclipseBackdrop(camera) {
    const { w, h } = scene;
    const minDim = camera.minDim;
    const accent = scene.palette.accent;
    const secondary = scene.palette.secondary;
    const t = scene.time;
    const pointer = scene.pointer;

    const sunX = w * 0.3 + Math.sin(t * 0.0045) * 5 - scene.center.x * 3 + pointer.x * 2;
    const sunY = h * 0.255 + Math.cos(t * 0.0038) * 4 - scene.center.y * 3 + pointer.y * 2;
    const sunRadius = minDim * 0.102;
    const earthRadius = sunRadius * 1.32;
    const cycle = 54;
    const eclipsePhase = (scene.backdropPhase / cycle) * TAU;
    const offset = Math.sin(eclipsePhase) * sunRadius * 1.9;
    const eclipserX = sunX + offset;
    const eclipserY = sunY + Math.sin(eclipsePhase * 1.7 + 0.4) * sunRadius * 0.03;
    const totalness = 1 - smoothstep(sunRadius * 0.03, sunRadius * 0.3, Math.abs(offset));
    const coronaPale = mixRgb([255, 247, 229], accent, 0.035);
    const sunGold = mixRgb([255, 208, 146], secondary, 0.1);

    // Faint zodiacal haze around the whole eclipse.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const skyGlow = ctx.createRadialGradient(sunX, sunY, sunRadius * 0.4, sunX, sunY, sunRadius * 4.8);
    skyGlow.addColorStop(0, rgba(sunGold, 0.15));
    skyGlow.addColorStop(0.26, rgba(sunGold, 0.055));
    skyGlow.addColorStop(0.6, rgba(accent, 0.018));
    skyGlow.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = skyGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunRadius * 4.8, 0, TAU);
    ctx.fill();
    ctx.restore();

    // The Sun itself. The offset Earth disc will carve a crescent out of it.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const sunDisc = ctx.createRadialGradient(
      sunX - sunRadius * 0.2,
      sunY - sunRadius * 0.24,
      sunRadius * 0.04,
      sunX,
      sunY,
      sunRadius
    );
    sunDisc.addColorStop(0, "rgba(255, 253, 242, 1)");
    sunDisc.addColorStop(0.6, rgba(sunGold, 0.98));
    sunDisc.addColorStop(0.94, rgba(sunGold, 0.8));
    sunDisc.addColorStop(1, rgba(sunGold, 0));
    ctx.fillStyle = sunDisc;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunRadius, 0, TAU);
    ctx.fill();

    const innerGlow = ctx.createRadialGradient(sunX, sunY, sunRadius * 0.94, sunX, sunY, sunRadius * 2.2);
    innerGlow.addColorStop(0, rgba(coronaPale, 0.18));
    innerGlow.addColorStop(0.3, rgba(sunGold, 0.06));
    innerGlow.addColorStop(1, rgba(sunGold, 0));
    ctx.fillStyle = innerGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunRadius * 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();

    // The dark body, with a thin sunward atmosphere rim.
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(2, 4, 8, 0.99)";
    ctx.beginPath();
    ctx.arc(eclipserX, eclipserY, earthRadius, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = rgba(accent, 0.1);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(eclipserX, eclipserY, earthRadius - 0.5, 0, TAU);
    ctx.stroke();

    const toSun = Math.atan2(sunY - eclipserY, sunX - eclipserX);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.82;
    ctx.strokeStyle = rgba(accent, 0.8);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(eclipserX, eclipserY, earthRadius - 0.8, toSun - Math.PI * 0.56, toSun + Math.PI * 0.56);
    ctx.stroke();
    ctx.restore();

    // The corona only appears when the photosphere is covered.
    if (totalness > 0.001) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(eclipserX, eclipserY);

      const corona = ctx.createRadialGradient(0, 0, earthRadius * 0.985, 0, 0, earthRadius * 3.2);
      corona.addColorStop(0, rgba(coronaPale, 0));
      corona.addColorStop(0.02, rgba(coronaPale, 0.58 * totalness));
      corona.addColorStop(0.1, rgba(coronaPale, 0.34 * totalness));
      corona.addColorStop(0.24, rgba(coronaPale, 0.16 * totalness));
      corona.addColorStop(0.55, rgba(coronaPale, 0.045 * totalness));
      corona.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(0, 0, earthRadius * 3.2, 0, TAU);
      ctx.fill();

      ctx.rotate(t * 0.006);
      for (let index = 0; index < 46; index += 1) {
        const angle = (index / 46) * TAU + noise1(index, 2) * 0.045;
        const length = earthRadius * (0.24 + noise1(index, 3) * 1.18) * (0.65 + totalness * 0.35);
        const alpha = totalness * (0.03 + noise1(index, 4) * 0.27);
        if (alpha < 0.003) continue;
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = rgba(mixRgb([255, 250, 238], accent, 0.055), 0.95);
        ctx.lineWidth = Math.max(0.55, noise1(index, 5) * 3.1);
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * earthRadius * 0.985, Math.sin(angle) * earthRadius * 0.985);
        ctx.lineTo(
          Math.cos(angle) * (earthRadius * 0.985 + length),
          Math.sin(angle) * (earthRadius * 0.985 + length)
        );
        ctx.stroke();
      }
      ctx.restore();

      // A few faint outer streamers.
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = rgba(coronaPale, 0.11 * totalness);
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(eclipserX, eclipserY, earthRadius * 1.13, 0, TAU);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.95 * totalness;
      ctx.strokeStyle = rgba(coronaPale, 0.92);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(eclipserX, eclipserY, earthRadius + 1, 0, TAU);
      ctx.stroke();

      ctx.globalAlpha = 0.45 * totalness;
      ctx.strokeStyle = rgba(coronaPale, 0.55);
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(eclipserX, eclipserY, earthRadius + 4, 0, TAU);
      ctx.stroke();
      ctx.restore();

      // Diamond-ring glint.
      const beadAngle = -0.72 + Math.sin(t * 0.03) * 0.08;
      const beadX = eclipserX + Math.cos(beadAngle) * earthRadius * 0.99;
      const beadY = eclipserY + Math.sin(beadAngle) * earthRadius * 0.99;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const bead = ctx.createRadialGradient(beadX, beadY, 0, beadX, beadY, sunRadius * 0.14);
      bead.addColorStop(0, rgba([255, 253, 246], 0.98 * totalness));
      bead.addColorStop(0.22, rgba(coronaPale, 0.55 * totalness));
      bead.addColorStop(1, rgba(coronaPale, 0));
      ctx.fillStyle = bead;
      ctx.beginPath();
      ctx.arc(beadX, beadY, sunRadius * 0.14, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    drawLunarTerrain(camera);
  }

  function drawStars() {
    const { w, h } = scene;
    const palette = scene.palette;
    const colors = [
      [235, 242, 255],
      palette.accent,
      palette.secondary
    ];
    const t = scene.time;
    const pointer = scene.pointer;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    for (let groupIndex = 0; groupIndex < 3; groupIndex += 1) {
      const stars = scene.starGroups[groupIndex] || [];
      ctx.fillStyle = `rgb(${colors[groupIndex][0]}, ${colors[groupIndex][1]}, ${colors[groupIndex][2]})`;

      for (const star of stars) {
        const drift = t * star.driftX;
        const fall = t * star.driftY;
        const nx = wrap(star.x + drift, 1);
        const ny = wrap(star.y + fall, 1);
        const parallax = 3 + star.z * 13;
        const x = nx * w - scene.center.x * 5 + pointer.x * parallax;
        const y = ny * h - scene.center.y * 3 + pointer.y * parallax;

        const twinkle = 0.5 + 0.5 * Math.sin(t * star.twinkle + star.phase);
        let alpha = (0.22 + twinkle * 0.58) * (0.5 + star.z * 0.55);
        const backdropBoost = state.backdrop === "cosmos" ? 0.7 + scene.cosmos * 0.38 : 0.92;
        alpha *= backdropBoost * (1 + scene.energy * 0.3);

        ctx.globalAlpha = clamp(alpha, 0, 1);
        const size = star.size * (0.82 + twinkle * 0.25);

        if (size < 1.1) {
          ctx.fillRect(x, y, size, size);
        } else {
          ctx.beginPath();
          ctx.arc(x, y, size * 0.6, 0, TAU);
          ctx.fill();
        }

        if (star.glow && star.z > 0.55) {
          ctx.globalAlpha = clamp(alpha * 0.45, 0, 1);
          ctx.strokeStyle = `rgba(${colors[groupIndex][0]}, ${colors[groupIndex][1]}, ${colors[groupIndex][2]}, 0.8)`;
          ctx.lineWidth = 0.45;
          ctx.beginPath();
          ctx.moveTo(x - size * 3, y);
          ctx.lineTo(x + size * 3, y);
          ctx.moveTo(x, y - size * 3.2);
          ctx.lineTo(x, y + size * 3.2);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  function drawShootingStar() {
    if (!scene.shot) return;

    const shot = scene.shot;
    const progress = shot.age / shot.life;
    const alpha = Math.sin(Math.PI * clamp(progress, 0, 1));
    if (alpha <= 0) return;

    const x = shot.x + shot.vx * shot.age;
    const y = shot.y + shot.vy * shot.age;
    const tailX = x - shot.vx * 0.12;
    const tailY = y - shot.vy * 0.12;

    const gradient = ctx.createLinearGradient(tailX, tailY, x, y);
    gradient.addColorStop(0, "rgba(255, 255, 255, 0)");
    gradient.addColorStop(0.6, rgba(scene.palette.accent, 0.15 * alpha));
    gradient.addColorStop(1, `rgba(255, 255, 255, ${0.7 * alpha})`);

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1.05;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(x, y);
    ctx.stroke();

    ctx.globalAlpha = alpha * 0.65;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, 1.25, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawAura(camera, shapeScale, reveal, visibility = 1) {
    if (visibility <= 0.001) return;

    const center = projectPoint(
      {
        x: scene.center.x,
        y: scene.center.y,
        z: scene.center.z
      },
      camera
    );

    const radius = camera.minDim * (0.3 + scene.bass * 0.055) * shapeScale;
    const gradient = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, radius);
    gradient.addColorStop(0, rgba(scene.palette.accent, (0.048 + scene.bass * 0.055) * reveal * visibility));
    gradient.addColorStop(0.34, rgba(scene.palette.secondary, (0.022 + scene.energy * 0.025) * reveal * visibility));
    gradient.addColorStop(0.72, rgba(scene.palette.accent, 0.008 * reveal * visibility));
    gradient.addColorStop(1, rgba(scene.palette.accent, 0));

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function getRingPoints(camera, shapeScale = 1) {
    const points = [];
    const segments = 92;
    const radius = 1.72 * clamp(shapeScale, 0.82, 1.15);
    const tilt = 0.52 + Math.sin(scene.time * 0.06) * 0.08;
    const rotation = 0.45 + Math.sin(scene.time * 0.04) * 0.18;
    const sinTilt = Math.sin(tilt);
    const cosTilt = Math.cos(tilt);
    const sinRot = Math.sin(rotation);
    const cosRot = Math.cos(rotation);

    for (let index = 0; index <= segments; index += 1) {
      const angle = (index / segments) * TAU;
      const rx = Math.cos(angle) * radius;
      const rz = Math.sin(angle) * radius;

      const x1 = rx;
      const y1 = -rz * sinTilt;
      const z1 = rz * cosTilt;

      const x = x1 * cosRot + z1 * sinRot;
      const z = -x1 * sinRot + z1 * cosRot;

      points.push(
        projectPoint(
          {
            x: x + scene.center.x,
            y: y1 + scene.center.y,
            z: z + scene.center.z
          },
          camera
        )
      );
    }

    return points;
  }

  function drawOrbit(camera, shapeScale, reveal) {
    const points = getRingPoints(camera, shapeScale);
    const accent = scene.palette.accent;
    const secondary = scene.palette.secondary;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";

    for (let index = 0; index < points.length - 1; index += 1) {
      const a = points[index];
      const b = points[index + 1];
      const depth = clamp((((a.z + b.z) * 0.5) / 2.4 + 0.5), 0, 1);
      const alpha = (0.018 + depth * 0.055) * reveal;

      ctx.strokeStyle = rgba(index % 3 === 0 ? secondary : accent, alpha);
      ctx.lineWidth = 0.65 + depth * 0.25;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    const beadAngle = scene.time * 0.26;
    const beadRadius = 1.72 * clamp(shapeScale, 0.82, 1.15);
    const beadTilt = 0.52 + Math.sin(scene.time * 0.06) * 0.08;
    const beadRotation = 0.45 + Math.sin(scene.time * 0.04) * 0.18;
    const rx = Math.cos(beadAngle) * beadRadius;
    const rz = Math.sin(beadAngle) * beadRadius;
    const x1 = rx;
    const y1 = -rz * Math.sin(beadTilt);
    const z1 = rz * Math.cos(beadTilt);
    const bead = projectPoint(
      {
        x: x1 * Math.cos(beadRotation) + z1 * Math.sin(beadRotation) + scene.center.x,
        y: y1 + scene.center.y,
        z: -x1 * Math.sin(beadRotation) + z1 * Math.cos(beadRotation) + scene.center.z
      },
      camera
    );

    const beadDepth = clamp((bead.z / 2.4 + 0.5), 0, 1);
    const beadAlpha = (0.16 + beadDepth * 0.3) * reveal;
    ctx.shadowColor = rgba(accent, 0.7);
    ctx.shadowBlur = 12;
    ctx.fillStyle = rgba(accent, beadAlpha);
    ctx.beginPath();
    ctx.arc(bead.x, bead.y, 1.2 + beadDepth * 0.6, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.globalCompositeOperation = "source-over";
    ctx.restore();
  }

  function getDustPoints(camera) {
    const result = [];
    const t = scene.time;

    for (const particle of scene.dust.slice(0, Math.round(scene.dust.length * state.performance.dust))) {
      const angle = particle.angle + t * particle.speed;
      const x = Math.cos(angle) * particle.radius;
      const z = Math.sin(angle) * particle.radius;
      const y = particle.y + Math.sin(t * particle.bob + particle.phase) * 0.08;
      const projected = projectPoint(
        {
          x: x + scene.center.x,
          y: y + scene.center.y,
          z: z + scene.center.z
        },
        camera
      );
      const twinkle = 0.5 + 0.5 * Math.sin(t * particle.twinkle + particle.phase * 2.3);
      result.push({
        particle,
        projected,
        alpha: (0.08 + twinkle * 0.32) * (0.5 + clamp(projected.z / 2.5 + 0.5, 0, 1) * 0.7)
      });
    }

    return result;
  }

  function drawDust(items, front) {
    const palette = scene.palette;
    const colors = [
      [235, 242, 255],
      palette.accent,
      palette.secondary
    ];
    const filtered = items.filter((item) =>
      front ? item.projected.z >= scene.center.z * 0.55 : item.projected.z < scene.center.z * 0.55
    );

    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    for (const item of filtered) {
      const { projected, particle } = item;
      const color = colors[particle.tone];
      const dustAmbient = state.backdrop === "cosmos" ? 0.8 + scene.cosmos * 0.25 : 0.92;
      const alpha = clamp(item.alpha * dustAmbient * (1 + scene.energy * 0.3), 0, 1);

      ctx.fillStyle = `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
      ctx.globalAlpha = alpha;
      const size = particle.size * clamp(0.7 + projected.z * 0.15, 0.5, 1.3);

      if (size < 0.9) {
        ctx.fillRect(projected.x, projected.y, Math.max(0.6, size), Math.max(0.6, size));
      } else {
        ctx.beginPath();
        ctx.arc(projected.x, projected.y, size * 0.5, 0, TAU);
        ctx.fill();
      }

      if (particle.glint) {
        ctx.globalAlpha = alpha * 0.45;
        ctx.strokeStyle = `rgba(${color[0]}, ${color[1]}, ${color[2]}, 0.65)`;
        ctx.lineWidth = 0.4;
        ctx.beginPath();
        ctx.moveTo(projected.x - 3, projected.y);
        ctx.lineTo(projected.x + 3, projected.y);
        ctx.moveTo(projected.x, projected.y - 3);
        ctx.lineTo(projected.x, projected.y + 3);
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawGeometry(camera, shapeScale, reveal, visibility = 1) {
    const geometry = scene.geometry;
    if (!geometry || visibility <= 0.001) return;

    const t = scene.time;
    const pointer = scene.pointer;

    const tilt = quatNormalize(
      quatMultiply(
        quatFromAxisAngle(AXIS_Y, pointer.x * 0.085),
        quatFromAxisAngle(AXIS_X, -pointer.y * 0.065)
      )
    );
    const orientation = quatNormalize(quatMultiply(tilt, scene.orientation));
    const matrix = quatToMatrix(orientation);

    const center = scene.center;
    const worldVertices = new Array(geometry.vertices.length);
    const screenVertices = new Array(geometry.vertices.length);

    for (let index = 0; index < geometry.vertices.length; index += 1) {
      const vertex = geometry.vertices[index];
      const x = (matrix[0] * vertex[0] + matrix[1] * vertex[1] + matrix[2] * vertex[2]) * shapeScale;
      const y = (matrix[3] * vertex[0] + matrix[4] * vertex[1] + matrix[5] * vertex[2]) * shapeScale;
      const z = (matrix[6] * vertex[0] + matrix[7] * vertex[1] + matrix[8] * vertex[2]) * shapeScale;

      const world = {
        x: x + center.x,
        y: y + center.y,
        z: z + center.z
      };
      worldVertices[index] = world;
      screenVertices[index] = projectPoint(world, camera);
    }

    const frontFaces = new Array(geometry.faces.length).fill(false);
    const faceData = [];

    for (let index = 0; index < geometry.faces.length; index += 1) {
      const face = geometry.faces[index];
      if (face.length < 3) continue;

      const a = worldVertices[face[0]];
      const b = worldVertices[face[1]];
      const c = worldVertices[face[2]];
      let nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y);
      let ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
      let nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const normalLength = Math.hypot(nx, ny, nz) || 1;
      nx /= normalLength;
      ny /= normalLength;
      nz /= normalLength;

      let centerX = 0;
      let centerY = 0;
      let centerZ = 0;
      for (const vertexIndex of face) {
        centerX += worldVertices[vertexIndex].x;
        centerY += worldVertices[vertexIndex].y;
        centerZ += worldVertices[vertexIndex].z;
      }
      centerX /= face.length;
      centerY /= face.length;
      centerZ /= face.length;

      const toCameraX = -centerX;
      const toCameraY = -centerY;
      const toCameraZ = camera.camZ - centerZ;
      const front = nx * toCameraX + ny * toCameraY + nz * toCameraZ > 0;
      frontFaces[index] = front;

      if (!front) continue;

      const lightX = -0.42;
      const lightY = 0.7;
      const lightZ = 0.58;
      const lightLength = Math.hypot(lightX, lightY, lightZ);
      const lambert = Math.max(
        0,
        (nx * lightX + ny * lightY + nz * lightZ) / lightLength
      );
      const lighting = 0.28 + lambert * 0.72;
      const depth = clamp((centerZ / (SHAPE_RADIUS * shapeScale) + 1) / 2, 0, 1);

      faceData.push({
        index,
        face,
        centerZ,
        lighting,
        depth
      });
    }

    faceData.sort((a, b) => a.centerZ - b.centerZ);

    const accent = scene.palette.accent;
    const secondary = scene.palette.secondary;
    const useGradient = state.gradient;
    const cameraCenter = projectPoint(center, camera);
    const shapeSize = camera.minDim * 0.34 * clamp(shapeScale, 0.72, 2.1);
    const gradientAngle = -0.68 + Math.sin(t * 0.1) * 0.16;
    const gradientX = Math.cos(gradientAngle) * shapeSize * 1.15;
    const gradientY = Math.sin(gradientAngle) * shapeSize * 1.15;

    let edgeGradient = null;
    if (useGradient) {
      edgeGradient = ctx.createLinearGradient(
        cameraCenter.x - gradientX,
        cameraCenter.y - gradientY,
        cameraCenter.x + gradientX,
        cameraCenter.y + gradientY
      );
      edgeGradient.addColorStop(0, rgba(accent, 1));
      edgeGradient.addColorStop(0.5, rgba(mixRgb(accent, secondary, 0.5), 1));
      edgeGradient.addColorStop(1, rgba(secondary, 1));
    }

    const edgePaint = edgeGradient || rgba(accent, 1);
    const faceGradient = ctx.createLinearGradient(
      cameraCenter.x - gradientX,
      cameraCenter.y - gradientY,
      cameraCenter.x + gradientX,
      cameraCenter.y + gradientY
    );
    faceGradient.addColorStop(0, rgba(accent, 0.9));
    faceGradient.addColorStop(0.5, rgba(useGradient ? secondary : accent, useGradient ? 0.52 : 0.38));
    faceGradient.addColorStop(1, rgba(accent, 0.04));

    const nearPath = new Path2D();
    const farPath = new Path2D();
    const backPath = new Path2D();

    for (const edge of geometry.edges) {
      const a = screenVertices[edge.a];
      const b = screenVertices[edge.b];
      if (!a || !b) continue;
      const front = edge.faces.some((faceIndex) => frontFaces[faceIndex]);
      const target = !front ? backPath : (a.z + b.z) * 0.5 >= center.z ? nearPath : farPath;
      target.moveTo(a.x, a.y);
      target.lineTo(b.x, b.y);
    }

    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // The back half of the wireframe remains faintly visible through the glass.
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = clamp(0.125 * reveal * visibility, 0, 1);
    ctx.strokeStyle = edgePaint;
    ctx.lineWidth = 0.7;
    ctx.stroke(backPath);

    // Translucent glass faces.
    ctx.globalCompositeOperation = "source-over";

    for (const item of faceData) {
      const face = item.face;
      const first = screenVertices[face[0]];
      if (!first) continue;

      ctx.globalAlpha = clamp((0.052 + item.lighting * 0.15 + scene.bass * 0.025) * reveal * visibility, 0, 1);
      ctx.fillStyle = faceGradient;
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (let index = 1; index < face.length; index += 1) {
        const vertex = screenVertices[face[index]];
        ctx.lineTo(vertex.x, vertex.y);
      }
      ctx.closePath();
      ctx.fill();
    }

    ctx.globalAlpha = 1;

    // Wireframe glow. The gradient keeps the light moving across the edges.
    ctx.globalCompositeOperation = "lighter";
    ctx.shadowColor = rgba(accent, 0.55 * visibility);
    ctx.strokeStyle = edgePaint;
    ctx.globalAlpha = clamp((0.075 + scene.energy * 0.055) * reveal * visibility, 0, 1);
    ctx.lineWidth = 4.8;
    ctx.shadowBlur = 14;
    ctx.stroke(farPath);
    ctx.stroke(nearPath);

    ctx.shadowBlur = 0;
    ctx.globalAlpha = clamp(0.35 * reveal * visibility, 0, 1);
    ctx.lineWidth = 0.82;
    ctx.stroke(farPath);

    ctx.globalAlpha = clamp((0.7 + scene.bass * 0.14) * reveal * visibility, 0, 1);
    ctx.lineWidth = 1.06;
    ctx.stroke(nearPath);

    ctx.globalAlpha = clamp(0.16 * reveal * visibility, 0, 1);
    ctx.strokeStyle = "rgba(248, 251, 255, 1)";
    ctx.lineWidth = 0.42;
    ctx.stroke(nearPath);

    // Pinpoints on the vertices.
    const frontVertices = new Set();
    for (const item of faceData) {
      for (const index of item.face) frontVertices.add(index);
    }

    ctx.globalAlpha = 1;
    const gradientDenominator = gradientX * gradientX + gradientY * gradientY || 1;

    for (const index of frontVertices) {
      const point = screenVertices[index];
      if (!point) continue;

      let dotColor = accent;
      if (useGradient) {
        const dx = point.x - cameraCenter.x;
        const dy = point.y - cameraCenter.y;
        const amount = clamp(0.5 + (dx * gradientX + dy * gradientY) / (2 * gradientDenominator), 0, 1);
        dotColor = mixRgb(accent, secondary, amount);
      }

      ctx.fillStyle = rgba(dotColor, 0.65 * reveal * visibility);
      ctx.beginPath();
      ctx.arc(point.x, point.y, 1.1, 0, TAU);
      ctx.fill();
    }

    ctx.restore();
  }

  function updateShot(dt) {
    if (scene.shot) {
      scene.shot.age += dt;
      if (scene.shot.age >= scene.shot.life) {
        scene.shot = null;
        scene.nextShot = rand(9, 18);
      }
    } else {
      scene.nextShot -= dt;
      if (scene.nextShot <= 0) {
        const fromLeft = Math.random() < 0.5;
        const speed = rand(280, 470);
        const angle = fromLeft ? rand(0.25, 0.48) : rand(2.66, 2.88);
        scene.shot = {
          x: fromLeft ? rand(scene.w * 0.08, scene.w * 0.4) : rand(scene.w * 0.65, scene.w * 0.94),
          y: rand(scene.h * 0.06, scene.h * 0.3),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed * 0.6,
          age: 0,
          life: rand(0.65, 1.05)
        };
      }
    }
  }

  function updateSceneFrame(dtRaw) {
    const dt = state.paused ? 0 : dtRaw * state.speed;

    scene.realTime += dtRaw;
    scene.time += dt;
    if (!state.paused) scene.backdropPhase += dtRaw;
    scene.shapeReveal = Math.min(1, scene.shapeReveal + dtRaw / 1.0);

    const pointerEase = 1 - Math.exp(-4.2 * dtRaw);
    scene.pointer.x += (scene.pointer.targetX - scene.pointer.x) * pointerEase;
    scene.pointer.y += (scene.pointer.targetY - scene.pointer.y) * pointerEase;

    scene.viewShift = damp(scene.viewShift, scene.viewShiftTarget, 4.8, dtRaw);
    scene.panelScale = damp(scene.panelScale, scene.panelScaleTarget, 4.2, dtRaw);

    if (!state.paused) {
      updateOrientation(dt);
      updateAudioLevels(dtRaw);
      updateShot(dt);
    }

    const t = scene.time;
    const amplitude = clamp(state.amplitude, 0, 4);
    let targetX = Math.sin(t * 0.19) * 0.055;
    let targetY = Math.sin(t * 0.26 + 2.1) * 0.055;
    let targetZ = 0;
    let targetScale = 1;

    if (state.motion === "orbit") {
      targetX = Math.sin(t * 0.31) * 0.48;
      targetY = Math.sin(t * 0.23 + 1.2) * 0.15;
      targetZ = Math.cos(t * 0.31) * 0.14;
      targetScale = 1;
    } else if (state.motion === "pulse") {
      targetX = Math.sin(t * 0.27) * 0.025;
      targetY = Math.cos(t * 0.2) * 0.035;
      targetScale = 1 + Math.sin(t * 1.12) * 0.045;
    } else if (state.motion === "sway") {
      targetX = Math.sin(t * 0.22) * 0.17;
      targetY = Math.cos(t * 0.17 + 0.7) * 0.06;
      targetZ = Math.sin(t * 0.13) * 0.07;
      targetScale = 1 + Math.sin(t * 0.52) * 0.018;
    }

    targetX *= amplitude;
    targetY *= amplitude;
    targetZ *= amplitude;
    targetScale = 1 + (targetScale - 1) * amplitude;
    targetScale *= scene.panelScale;

    const centerEase = 1 - Math.exp(-2.7 * dtRaw);
    scene.center.x += (targetX - scene.center.x) * centerEase;
    scene.center.y += (targetY - scene.center.y) * centerEase;
    scene.center.z += (targetZ - scene.center.z) * centerEase;
    scene.scale = damp(scene.scale, targetScale, 3.2, dtRaw);
    scene.zoom = damp(scene.zoom, scene.zoomTarget, 7.2, dtRaw);
    scene.cosmos = damp(scene.cosmos, scene.cosmosTarget, 2.6, dtRaw);
  }

  // Separate clocks keep expensive sky shading off the foreground's critical path.
  const perfPanel = document.getElementById("qualityControls");
  const meter = document.getElementById("performanceMeter");
  const output = document.getElementById("rendererInfo");
  let skyCanvas, sky, fallback, preference, lastInput=performance.now();
  let frontDue=0, skyDue=0, reduced=0, wakeUntil=0, raf=0;
  let sampleTime=0, frontCount=0, skyCount=0, slow=0, fast=0;
  function wake() {
    lastInput=performance.now();
    wakeUntil=lastInput+2000;
    if(!raf && !document.hidden) raf=requestAnimationFrame(frame);
  }
  function restartSky(forceFallback=false) {
    const p=state.performance;
    const pref=p.gpu==="auto"?(p.level===4?"high-performance":"low-power"):p.gpu;
    if(preference===pref && !forceFallback && skyCanvas)return;
    preference=pref;
    const previous=sky;
    skyCanvas?.remove();
    skyCanvas=document.createElement("canvas");
    skyCanvas.id="atmosphere";
    skyCanvas.setAttribute("aria-hidden","true");
    dom.canvas.before(skyCanvas);
    previous?.release();
    sky=null;
    try {
      if(!forceFallback)sky=window.createSky(skyCanvas,pref);
    } catch(error){console.warn(error);}
    if(!sky){
      const fresh=skyCanvas.cloneNode();
      skyCanvas.replaceWith(fresh);
      skyCanvas=fresh;
      fallback=fresh.getContext("2d",{alpha:false});
    } else {
      skyCanvas.addEventListener("webglcontextlost",event=>{
        if(event.target===skyCanvas){restartSky(true);wake();}
      });
    }
    output.textContent=sky?"WebGL 2 · "+sky.name:"兼容渲染 · Canvas 2D";
    skyDue=0;
  }
  function syncQuality(){
    const p=state.performance;
    for(const field of perfPanel.querySelectorAll("select,input")){
      if(field.type==="checkbox")field.checked=p[field.name];
      else field.value=String(p[field.name]);
    }
    meter.hidden=!p.monitor;
    reduced=slow=fast=0;
    restartSky();
    skyDue=frontDue=0;
    wake();
  }
  function bindQuality(){
    const presentation = {
      level: ["一键调整画面细节与帧率", "M14 4 25 10 14 16 3 10Z M4 15l10 6 10-6 M5 20l9 5 9-5"],
      gpu: ["由系统和浏览器选择显卡", "M6 6h16v16H6Z M10 10h8v8h-8Z M10 3v3m8-3v3M10 22v3m8-3v3M3 10h3m-3 8h3m16-8h3m-3 8h3"],
      front: ["几何体与星尘的刷新上限", "M14 3 24 9v11l-10 5-10-5V9Z M4 9l10 5 10-5M14 14v11"],
      back: ["星空与天体的刷新上限", "M5 12a9 9 0 0 1 16-4l2 3m0-6v6h-6M23 16a9 9 0 0 1-16 4l-2-3m0 6v-6h6"],
      scale: ["仅影响背景清晰度", "M5 11V5h6m6 0h6v6m0 6v6h-6m-6 0H5v-6M10 10h8v8h-8Z"],
      texture: ["云带、星云与地表的细节", "M4 8q5-5 10 0t10 0M4 14q5-5 10 0t10 0M4 20q5-5 10 0t10 0"],
      glow: ["调节星光与天体光晕", "M19 14a5 5 0 1 1-10 0 5 5 0 1 1 10 0M14 3v3m0 16v3M3 14h3m16 0h3M6 6l2 2m12 12 2 2M6 22l2-2M20 8l2-2"],
      dust: ["环绕几何体的粒子数量", "M10 6l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z M21 4v7m-3.5-3.5h7M21 18v5m-2.5-2.5h5"],
      adapt: ["持续掉帧时降低背景负载", "M4 8h6m4 0h10M4 20h12m4 0h4M14 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 20a2 2 0 1 1-4 0 2 2 0 1 1 4 0"],
      idle: ["无操作时节省电量", "M18 4A10 10 0 1 0 24 18 10 10 0 0 1 18 4Z"],
      monitor: ["显示帧率与背景分辨率", "M4 5h20v16H4Z M7 14h3l3-5 3 8 2-4h3M10 24h8"]
    };
    for (const [name, [label, choices]] of Object.entries(fields)) {
      const [hint, path] = presentation[name];
      const row = document.createElement("label");
      row.className = "screen-awake-option";
      row.innerHTML = `
        <span class="screen-awake-icon" aria-hidden="true">
          <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.1"
               stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>
        </span>
        <span class="screen-awake-copy">
          <span class="option-label">${label}</span>
          <small id="quality-hint-${name}">${hint}</small>
        </span>`;
      const holder = document.createElement("span");
      holder.className = choices ? "quality-choice" : "switch";
      const control = document.createElement(choices ? "select" : "input");
      control.name = name;
      control.setAttribute("aria-label", label);
      control.setAttribute("aria-describedby", "quality-hint-" + name);
      holder.append(control);
      if (choices) {
        for (const [value, text] of choices) control.add(new Option(text, value));
      } else {
        control.type = "checkbox";
        holder.insertAdjacentHTML("beforeend", '<span class="switch-track" aria-hidden="true"></span>');
      }
      row.append(holder);
      perfPanel.append(row);
      control.onchange=()=>{
        const p=state.performance;
        const v=choices?choices[control.selectedIndex][0]:control.checked;
        if(name==="level"){
          Object.assign(p,presets[v]);
        }
        p[name]=v;
        syncQuality();
        resize();
        persistNow();
      };
    }
    for(const event of ["keydown","pointerdown","input","wheel","resize","fullscreenchange"])
      window.addEventListener(event,wake,{capture:true,passive:true});
    window.addEventListener("pointermove",()=>{if(!state.paused)wake();});
    document.addEventListener("visibilitychange",()=>{
      if(raf)cancelAnimationFrame(raf);
      raf=frontDue=skyDue=scene.lastFrame=sampleTime=0;
      if(!document.hidden)wake();
    });
    syncQuality();
  }
  function renderSky(camera){
    const p=state.performance;
    const detail=Math.max(0,p.texture-reduced);
    const limit=[518400,921600,2073600,4096000,8294400][p.level];
    const ratio=Math.min(devicePixelRatio,p.scale,Math.sqrt(limit/(scene.w*scene.h)))*
      Math.pow(.8,reduced);
    const w=Math.round(scene.w*ratio),h=Math.round(scene.h*ratio);
    if(skyCanvas.width!==w||skyCanvas.height!==h){skyCanvas.width=w;skyCanvas.height=h;}
    if(sky){
      const ring=cosmosPlanetPresence(scene.cosmos),hole=cosmosBlackHolePresence(scene.cosmos);
      const mode=state.backdrop==="moon"?4:state.backdrop==="orbit"?3:ring>.004?1:hole>.004?2:0;
      sky.draw(scene,mode,ring||hole,detail,p.glow,closeUp(mode===2));
    }else{
      const front=ctx,dpr=scene.dpr;
      try{
        ctx=fallback;
        scene.dpr=ratio;
        drawBackground();
        drawStars();
        if(state.backdrop==="orbit")drawOrbitBackdrop(camera);
        else if(state.backdrop==="moon")drawLunarEclipseBackdrop(camera);
        else drawCosmosBackdrop(camera);
      }finally{ctx=front;scene.dpr=dpr;}
    }
  }
  function drawScene(refresh){
    const camera=makeCamera();
    if(refresh)renderSky(camera);
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,dom.canvas.width,dom.canvas.height);
    ctx.setTransform(scene.dpr,0,0,scene.dpr,0,0);
    drawShootingStar();
    const reveal=easeOutCubic(scene.shapeReveal);
    const ambient=scene.scale*(.93+reveal*.07)*(1+scene.bass*.018);
    const subject=ambient*scene.zoom;
    const dust=state.performance.dust?getDustPoints(camera):[];
    const visibility=1-state.glassTransparency;
    if(visibility>0)drawAura(camera,subject,reveal,visibility);
    drawOrbit(camera,ambient,reveal);
    drawDust(dust,false);
    if(visibility>0)drawGeometry(camera,subject,reveal,visibility);
    drawDust(dust,true);
  }
  function nextTick(due,now,hz){
    const step=1000/hz;
    return !due||now-due>=step?now+step:due+step;
  }
  function frame(now){
    raf=0;
    if(document.hidden)return;
    const p=state.performance;
    if(state.paused&&now>wakeUntil){
      if(p.monitor)meter.textContent="暂停 · 0 FPS";
      scene.lastFrame=sampleTime=0;
      return;
    }
    raf=requestAnimationFrame(frame);
    const idle=p.idle&&now-lastInput>45000;
    const fps=Math.min(p.front, idle||state.paused?30:Infinity);
    if(now+0.65<frontDue)return;
    frontDue=nextTick(frontDue,now,fps);
    const elapsed=scene.lastFrame?Math.max(0,(now-scene.lastFrame)/1000):0;
    scene.lastFrame=now;
    const dt=Math.min(.15,elapsed);
    updateSceneFrame(dt);
    if(!state.paused)scene.backdropPhase+=elapsed-dt;
    const refresh=now+.65>=skyDue;
    if(refresh){
      skyDue=nextTick(skyDue,now,Math.min(p.back,settingsOpen?15:60,idle?10:60)/Math.pow(1.35,reduced));
      skyCount++;
    }
    drawScene(refresh);
    frontCount++;
    if(!sampleTime){sampleTime=now;frontCount=skyCount=0;}
    const seconds=(now-sampleTime)/1000;
    if(seconds<1)return;
    const actual=frontCount/seconds;
    if(p.monitor)meter.textContent=output.textContent+"\n前景 "+actual.toFixed(1)+" FPS · "+(1000/actual).toFixed(1)+" ms  |  背景 "+(skyCount/seconds).toFixed(1)+" FPS\n"+
      skyCanvas.width+" × "+skyCanvas.height+" · "+fields.level[1][p.level][1]+(Object.keys(presets[p.level]).some(k=>p[k]!==presets[p.level][k])?"（自定义）":"")+(reduced?" · 自适应 −"+reduced:"");
    if(p.adapt&&!state.paused){
      slow=actual<fps*.81?slow+1:0;
      fast=actual>fps*.96?fast+1:0;
      if(slow>=3||fast>=18){
        reduced=clamp(reduced+(slow>=3?1:-1),0,3);
        slow=fast=0;
      }
    }
    sampleTime=now;frontCount=skyCount=0;
  }



  /* -------------------------------------------------------
     Local audio player
     ------------------------------------------------------- */

  const player = {
    audio: new Audio(),
    tracks: [],
    nextId: 1,
    currentId: null,
    context: null,
    source: null,
    analyser: null,
    frequencyData: null,
    graphFailed: false,
    seekDragging: false,
    autoplayNoticeShown: false
  };

  player.audio.preload = "metadata";
  player.audio.volume = state.volume;

  let mediaDbPromise = null;
  let mediaDbUnavailable = false;

  function setMusicStorageHint(message, warning = false) {
    if (!dom.musicStorageHint) return;
    dom.musicStorageHint.textContent = message;
    dom.musicStorageHint.classList.toggle("is-warning", Boolean(warning));
  }

  function refreshMusicStorageHint() {
    const savedCount = player.tracks.filter((track) => track.saved).length;
    if (savedCount > 0) {
      setMusicStorageHint(`音乐已保存在本机 · ${savedCount} 首`);
    } else {
      setMusicStorageHint("音乐会自动保存在本机");
    }
  }

  function createMediaStorageKey() {
    return `media-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function openMediaDatabase() {
    if (!("indexedDB" in window)) {
      mediaDbUnavailable = true;
      return Promise.reject(new Error("当前环境不支持 IndexedDB"));
    }

    if (mediaDbUnavailable) {
      return Promise.reject(new Error("音乐存储不可用"));
    }

    if (mediaDbPromise) return mediaDbPromise;

    mediaDbPromise = new Promise((resolve, reject) => {
      let request;
      try {
        request = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION);
      } catch (error) {
        reject(error);
        return;
      }

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(MEDIA_STORE)) {
          const store = db.createObjectStore(MEDIA_STORE, { keyPath: "key" });
          store.createIndex("addedAt", "addedAt");
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };

      request.onerror = () => reject(request.error || new Error("无法打开本机音乐存储"));
      request.onblocked = () => reject(new Error("本机音乐存储被占用"));
    }).catch((error) => {
      mediaDbUnavailable = true;
      mediaDbPromise = null;
      throw error;
    });

    return mediaDbPromise;
  }

  function saveMediaRecord(track, file, addedAt) {
    return openMediaDatabase().then((db) => new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = db.transaction(MEDIA_STORE, "readwrite");
      } catch (error) {
        reject(error);
        return;
      }

      const record = {
        key: track.storageKey,
        name: track.name,
        fileName: track.fileName,
        size: track.size,
        modified: track.modified,
        type: file.type || "",
        blob: file,
        addedAt
      };

      try {
        transaction.objectStore(MEDIA_STORE).put(record);
      } catch (error) {
        reject(error);
        return;
      }

      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("保存音乐失败"));
      transaction.onabort = () => reject(transaction.error || new Error("保存音乐被中止"));
    }));
  }

  function deleteMediaRecord(storageKey) {
    if (!storageKey) return Promise.resolve();
    return openMediaDatabase().then((db) => new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = db.transaction(MEDIA_STORE, "readwrite");
      } catch (error) {
        reject(error);
        return;
      }

      transaction.objectStore(MEDIA_STORE).delete(storageKey);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("删除音乐失败"));
      transaction.onabort = () => reject(transaction.error || new Error("删除音乐被中止"));
    }));
  }

  function loadMediaRecords() {
    return openMediaDatabase().then((db) => new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = db.transaction(MEDIA_STORE, "readonly");
      } catch (error) {
        reject(error);
        return;
      }

      const request = transaction.objectStore(MEDIA_STORE).getAll();
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
      request.onerror = () => reject(request.error || new Error("读取本机音乐失败"));
    }));
  }

  async function saveAddedMedia(entries) {
    if (!entries.length) return;
    setMusicStorageHint(`正在保存 ${entries.length} 首到本机…`);

    const batchTimestamp = Date.now();
    let failed = 0;

    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      try {
        await saveMediaRecord(entry.track, entry.file, batchTimestamp + index * 0.001);
        if (player.tracks.includes(entry.track)) {
          entry.track.saved = true;
        } else {
          // The track was removed while the blob was still being written.
          await deleteMediaRecord(entry.track.storageKey).catch(() => {});
        }
      } catch (error) {
        failed += 1;
      }
    }

    if (failed > 0) {
      const savedCount = player.tracks.filter((track) => track.saved).length;
      setMusicStorageHint(
        savedCount > 0 ? `已保存 ${savedCount} 首；另有 ${failed} 首保存失败` : "音乐未能保存到本机",
        true
      );
      showToast("部分音乐未能保存；可能是本机存储空间不足。", true);
    } else {
      refreshMusicStorageHint();
    }
  }

  async function restoreSavedTracks() {
    if (!("indexedDB" in window)) {
      setMusicStorageHint("当前环境不支持音乐保存", true);
      return;
    }

    try {
      const records = await loadMediaRecords();
      if (!records.length) {
        if (player.tracks.length === 0) setMusicStorageHint("音乐会自动保存在本机");
        return;
      }

      records.sort((a, b) => {
        const timeDifference = (Number(a.addedAt) || 0) - (Number(b.addedAt) || 0);
        if (timeDifference !== 0) return timeDifference;
        return String(a.key).localeCompare(String(b.key));
      });

      let restored = 0;

      for (const record of records) {
        if (!record || !(record.blob instanceof Blob)) continue;
        const fileName = String(record.fileName || "").trim();
        if (!fileName) continue;

        const size = Number(record.size) || record.blob.size || 0;
        const modified = Number(record.modified) || 0;
        const duplicate = player.tracks.some(
          (track) => track.fileName === fileName && track.size === size && track.modified === modified
        );
        if (duplicate) continue;

        const name = String(record.name || fileName.replace(/\.[^.]+$/, "") || fileName);
        const track = {
          id: `track-${player.nextId}`,
          storageKey: String(record.key),
          saved: true,
          name,
          fileName,
          size,
          modified,
          url: URL.createObjectURL(record.blob)
        };
        player.nextId += 1;
        player.tracks.push(track);
        restored += 1;
      }

      if (restored > 0) {
        if (!player.currentId && player.tracks.length > 0) {
          const first = player.tracks[0];
          player.currentId = first.id;
          player.audio.src = first.url;
          player.audio.load();
        }
        renderPlaylist();
        setMusicStorageHint(`已从本机恢复 ${restored} 首音乐`);
      } else if (player.tracks.length === 0) {
        setMusicStorageHint("音乐会自动保存在本机");
      }
    } catch (error) {
      setMusicStorageHint("无法读取本机保存的音乐", true);
    }
  }

  function removeSavedMediaRecord(track) {
    if (!track || !track.saved || !track.storageKey) {
      refreshMusicStorageHint();
      return;
    }

    deleteMediaRecord(track.storageKey)
      .then(() => refreshMusicStorageHint())
      .catch(() => setMusicStorageHint("未能从本机删除这首歌", true));
  }

  function persistNow() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      /* A private local file is still fully usable without storage. */
    }
  }

  function persist() {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(persistNow, 180);
  }

  function setStatus(message, kind = "") {
    dom.customStatus.textContent = message;
    dom.customStatus.classList.toggle("is-ok", kind === "ok");
    dom.customStatus.classList.toggle("is-error", kind === "error");
  }

  function syncShapeButtons() {
    for (const button of dom.shapeCards) {
      const active = button.dataset.shape === state.shape;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    dom.customShell.classList.toggle("is-current", state.shape === "custom");
  }

  function syncMotionButtons() {
    for (const button of dom.motionCards) {
      const active = button.dataset.motion === state.motion;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  function syncBackdropUI() {
    for (const button of dom.backdropCards) {
      const active = button.dataset.backdrop === state.backdrop;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    }

    dom.backdropValue.textContent = BACKDROP_LABELS[state.backdrop] || BACKDROP_LABELS.cosmos;
    dom.backdropNote.textContent = BACKDROP_NOTES[state.backdrop] || BACKDROP_NOTES.cosmos;
    dom.cosmosBlock.hidden = state.backdrop !== "cosmos";
    window.requestAnimationFrame(() => updateScrollFade());
  }

  function selectBackdrop(backdrop) {
    if (!Object.prototype.hasOwnProperty.call(BACKDROP_LABELS, backdrop)) return;
    if (state.backdrop === backdrop) return;
    state.backdrop = backdrop;
    skyDue=0;
    scene.backdropPhase = 0;
    syncBackdropUI();
    persist();
  }

  function syncClockFormatUI() {
    for (const button of dom.clockFormatButtons) {
      const active = button.dataset.clockFormat === state.clockFormat;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  let lastClockKey = "";

  function updateClockDisplay() {
    const now = new Date();
    const rawHours = now.getHours();
    const minutes = pad2(now.getMinutes());
    const period = state.clockFormat === "12h" ? (rawHours >= 12 ? "PM" : "AM") : "";
    const hours = state.clockFormat === "12h" ? pad2(rawHours % 12 || 12) : pad2(rawHours);
    const text = `${hours}:${minutes}`;
    const key = `${state.clockFormat}-${text}-${period}`;
    if (key === lastClockKey) return;
    lastClockKey = key;

    dom.clockTime.textContent = text;
    dom.clockTime.dateTime = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}T${pad2(rawHours)}:${minutes}`;
    dom.clockPeriod.textContent = period;
    dom.clockPeriod.hidden = !period;
    dom.clock.setAttribute("aria-label", `当前时间 ${text}${period ? ` ${period}` : ""}`);
  }

  function setClockFormat(format) {
    if (!["12h", "24h"].includes(format) || state.clockFormat === format) return;
    state.clockFormat = format;
    syncClockFormatUI();
    updateClockDisplay();
    persist();
  }

  function setRangeFill(element, ratio) {
    const percent = clamp(ratio, 0, 1) * 100;
    element.style.setProperty("--fill", `${percent}%`);
  }

  function refreshRangeVisuals() {
    setRangeFill(dom.speedRange, (state.speed - 0.1) / 4.9);
    setRangeFill(dom.amplitudeRange, state.amplitude / 4);
    setRangeFill(dom.transparencyRange, state.glassTransparency);
    setRangeFill(dom.cosmosRange, state.cosmos);
    setRangeFill(dom.volumeRange, state.volume);
    dom.speedValue.textContent = formatMultiplier(state.speed);
    dom.amplitudeValue.textContent = formatMultiplier(state.amplitude);
    dom.transparencyValue.textContent = `${Math.round(state.glassTransparency * 100)}%`;
    dom.cosmosValue.textContent = `${Math.round(state.cosmos * 100)}%`;
    dom.volumeValue.textContent = `${Math.round(state.volume * 100)}%`;
  }

  function syncLoopButtons() {
    for (const button of dom.loopButtons) {
      const active = button.dataset.loop === state.loopMode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  function syncPaletteUI() {
    for (const card of dom.themeCards) {
      const active = card.dataset.theme === state.theme;
      card.classList.toggle("is-active", active);
      card.setAttribute("aria-pressed", String(active));
    }

    dom.bgColor.value = state.colors.bg;
    dom.accentColor.value = state.colors.accent;
    dom.secondaryColor.value = state.colors.secondary;
    dom.bgColorWell.style.setProperty("--well", state.colors.bg);
    dom.accentColorWell.style.setProperty("--well", state.colors.accent);
    dom.secondaryColorWell.style.setProperty("--well", state.colors.secondary);
    dom.bgColorHex.textContent = state.colors.bg.toUpperCase();
    dom.accentColorHex.textContent = state.colors.accent.toUpperCase();
    dom.secondaryColorHex.textContent = state.colors.secondary.toUpperCase();
  }

  function selectTheme(themeId) {
    const theme = THEMES[themeId];
    if (!theme) return;
    state.theme = themeId;
    state.colors = { ...theme.colors };
    applyPalette();
    syncPaletteUI();
    persist();
  }

  function selectCustomColor(field, value) {
    if (!validColor(value)) return;
    state.theme = "custom";
    state.colors[field] = value.toLowerCase();
    applyPalette();
    syncPaletteUI();
    persist();
  }

  function selectPresetShape(shapeId) {
    try {
      const geometry = makePresetGeometry(shapeId);
      state.shape = shapeId;
      scene.geometry = geometry;
      scene.shapeReveal = 0;
      syncShapeButtons();
      collapseCustomBody();
      setStatus(
        `预设几何体 · ${geometry.stats.vertices} 顶点 / ${geometry.stats.faces} 面`,
        "ok"
      );
      persist();
    } catch (error) {
      showToast(error.message || "无法生成这个几何体。", true);
    }
  }

  function applyCustomGeometry() {
    const text = dom.customPoints.value;
    try {
      const points = parsePointText(text);
      const geometry = buildGeometry(points);
      state.shape = "custom";
      state.customPoints = text;
      scene.geometry = geometry;
      scene.shapeReveal = 0;
      syncShapeButtons();
      setCustomBodyOpen(true);
      setStatus(
        `已生成 · ${geometry.stats.vertices} 顶点 / ${geometry.stats.faces} 面`,
        "ok"
      );
      dom.customPoints.value = text;
      persist();
    } catch (error) {
      setStatus(error.message || "无法生成自定义几何体。", "error");
    }
  }

  function setCustomBodyOpen(open) {
    customOpen = Boolean(open);
    dom.customShell.classList.toggle("is-open", customOpen);
    dom.customToggle.setAttribute("aria-expanded", String(customOpen));
    dom.customBody.inert = !customOpen;
    dom.customBody.setAttribute("aria-hidden", String(!customOpen));
  }

  function collapseCustomBody() {
    setCustomBodyOpen(false);
  }

  function updateScrollFade() {
    const available = dom.settingsScroll.scrollHeight - dom.settingsScroll.scrollTop - dom.settingsScroll.clientHeight;
    dom.settingsScroll.classList.toggle("has-more", settingsOpen && !helpOpen && available > 14);
  }

  function updateHelpScrollFade() {
    if (!helpOpen) {
      dom.helpScroll.classList.remove("has-more");
      return;
    }

    const available = dom.helpScroll.scrollHeight - dom.helpScroll.scrollTop - dom.helpScroll.clientHeight;
    dom.helpScroll.classList.toggle("has-more", available > 14);
  }

  function setHelpOpen(open, restoreFocus = true) {
    const next = Boolean(open);
    if (helpOpen === next) return;
    if (next && !settingsOpen) return;

    helpOpen = next;
    dom.panel.classList.toggle("help-open", helpOpen);
    dom.helpSheet.inert = !helpOpen;
    dom.helpSheet.setAttribute("aria-hidden", String(!helpOpen));
    dom.helpBtn.setAttribute("aria-expanded", String(helpOpen));
    dom.panel.setAttribute("aria-labelledby", helpOpen ? "helpTitle" : "settingsTitle");

    for (const part of [dom.panelHead, dom.settingsScroll, dom.panelFoot]) {
      if (helpOpen) {
        part.setAttribute("inert", "");
      } else {
        part.removeAttribute("inert");
      }
    }

    if (helpOpen) {
      dom.helpScroll.scrollTop = 0;
      window.requestAnimationFrame(() => {
        dom.closeHelpBtn.focus({ preventScroll: true });
        updateHelpScrollFade();
      });
    } else {
      dom.helpScroll.classList.remove("has-more");
      if (settingsOpen) updateScrollFade();
      if (restoreFocus && settingsOpen) {
        window.requestAnimationFrame(() => {
          dom.helpBtn.focus({ preventScroll: true });
        });
      }
    }
  }

  function setUiHidden(hidden) {
    uiHidden = Boolean(hidden);
    dom.body.classList.toggle("ui-hidden", uiHidden);
    dom.topbar.inert = uiHidden;
    dom.nowPlayingHud.inert = uiHidden;

    if (uiHidden) {
      dom.topbar.setAttribute("aria-hidden", "true");
      dom.clock.setAttribute("aria-hidden", "true");
      hideZoomIndicator();
    } else {
      dom.topbar.removeAttribute("aria-hidden");
      dom.clock.removeAttribute("aria-hidden");
      markActive();
    }
  }

  function toggleUiHidden() {
    const willHide = !uiHidden;
    setUiHidden(willHide);
    if (willHide) {
      showToast("界面已隐藏 · 按 F1 恢复");
    }
  }

  function hideZoomIndicator() {
    window.clearTimeout(zoomIndicatorTimer);
    dom.zoomIndicator.classList.remove("is-visible");
  }

  function updateZoomIndicator() {
    dom.zoomValue.textContent = `${Math.round(state.zoom * 100)}%`;
    if (uiHidden) return;

    dom.zoomIndicator.classList.add("is-visible");
    window.clearTimeout(zoomIndicatorTimer);
    zoomIndicatorTimer = window.setTimeout(() => {
      dom.zoomIndicator.classList.remove("is-visible");
    }, 1100);
  }

  function handleWheelZoom(event) {
    if (settingsOpen || event.ctrlKey || event.metaKey) return;
    if (!event.deltaY) return;

    event.preventDefault();
    let delta = event.deltaY;
    if (event.deltaMode === 1) delta *= 16;
    else if (event.deltaMode === 2) delta *= scene.h;

    const previousZoom = state.zoom;
    state.zoom = clamp(state.zoom * Math.exp(-delta * 0.00125), 0.55, 2.2);
    scene.zoomTarget = state.zoom;

    wakeHud();
    updateZoomIndicator();

    if (Math.abs(state.zoom - previousZoom) > 0.0001) persist();
  }

  function updateWakeLockHint(status) {
    if (wakeLockStatus === status) return;
    wakeLockStatus = status;

    const messages = {
      active: "屏幕常亮中 · 仅在窗口可见时生效",
      pending: "正在请求屏幕常亮…",
      off: "已关闭，系统会按正常时间息屏",
      paused: "窗口不可见，屏幕常亮暂时停止",
      blocked: "未能启用；点击窗口后会再次尝试",
      unsupported: "当前浏览器不支持屏幕唤醒锁",
      released: "常亮已被系统释放；点击窗口后会再次尝试"
    };

    dom.wakeLockHint.textContent = messages[status] || "阻止系统在你观看时自动关闭显示器";
    dom.wakeLockHint.classList.toggle("is-active", status === "active");
    dom.wakeLockHint.classList.toggle(
      "is-warning",
      status === "blocked" || status === "unsupported" || status === "released"
    );
  }

  function releaseWakeLock() {
    const sentinel = wakeLock;
    wakeLock = null;
    if (sentinel && !sentinel.released) {
      sentinel.release().catch(() => {});
    }
  }

  async function syncWakeLock(force = false) {
    if (wakeLockRequestPending) return;

    if (!("wakeLock" in navigator)) {
      updateWakeLockHint("unsupported");
      return;
    }

    if (!state.keepAwake) {
      releaseWakeLock();
      updateWakeLockHint("off");
      return;
    }

    if (document.visibilityState !== "visible") {
      updateWakeLockHint("paused");
      return;
    }

    if (wakeLock && !wakeLock.released) {
      updateWakeLockHint("active");
      return;
    }

    const now = Date.now();
    if (!force && now - wakeLockLastAttempt < 1500) return;
    wakeLockLastAttempt = now;
    wakeLockRequestPending = true;
    updateWakeLockHint("pending");

    try {
      const sentinel = await navigator.wakeLock.request("screen");

      if (!state.keepAwake) {
        await sentinel.release().catch(() => {});
        updateWakeLockHint("off");
        return;
      }

      wakeLock = sentinel;
      sentinel.addEventListener("release", () => {
        if (wakeLock === sentinel) wakeLock = null;
        if (!state.keepAwake) updateWakeLockHint("off");
        else if (document.visibilityState !== "visible") updateWakeLockHint("paused");
        else updateWakeLockHint("released");
      });
      updateWakeLockHint("active");
    } catch (error) {
      wakeLock = null;
      updateWakeLockHint("blocked");
    } finally {
      wakeLockRequestPending = false;
    }
  }

  function setPanelOpen(open, focusInside = true) {
    if (helpOpen) setHelpOpen(false, false);

    settingsOpen = Boolean(open);
    dom.body.classList.toggle("settings-open", settingsOpen);
    dom.panel.setAttribute("aria-hidden", String(!settingsOpen));

    if (settingsOpen) {
      hideZoomIndicator();
      dom.panel.removeAttribute("inert");
      refreshViewShiftTarget();
      dom.body.classList.remove("is-idle");
      window.clearTimeout(idleTimer);
      window.requestAnimationFrame(() => {
        if (focusInside) dom.closeSettingsBtn.focus({ preventScroll: true });
        updateScrollFade();
      });
    } else {
      dom.panel.setAttribute("inert", "");
      refreshViewShiftTarget();
      dom.panel.classList.remove("is-open");
      if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === "function") {
        previousFocus.focus({ preventScroll: true });
      } else {
        dom.settingsBtn.focus({ preventScroll: true });
      }
      markActive(4200);
      previousFocus = null;
    }
  }

  function openSettings(options = {}) {
    if (settingsOpen) {
      if (options.section === "music") {
        dom.musicSection.scrollIntoView({ block: "start", behavior: "smooth" });
      }
      return;
    }

    hideZoomIndicator();
    previousFocus = document.activeElement;
    dom.body.classList.add("settings-open");
    dom.panel.classList.add("is-open");
    setPanelOpen(true, false);
    dom.body.classList.remove("is-idle");

    window.requestAnimationFrame(() => {
      dom.settingsScroll.scrollTop = 0;
      window.requestAnimationFrame(() => {
        if (options.section === "music") {
          dom.musicSection.scrollIntoView({ block: "start", behavior: "smooth" });
        }
        dom.closeSettingsBtn.focus({ preventScroll: true });
        updateScrollFade();
      });
    });
  }

  function closeSettings() {
    if (!settingsOpen) return;
    if (helpOpen) setHelpOpen(false, false);
    setPanelOpen(false);
    dom.body.classList.remove("settings-open");
    dom.panel.classList.remove("is-open");
  }

  function trapFocus(event) {
    const focusable = getFocusableElements(dom.panel);
    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const current = document.activeElement;

    if (event.shiftKey) {
      if (current === first || !dom.panel.contains(current)) {
        event.preventDefault();
        last.focus();
      }
    } else if (current === last || !dom.panel.contains(current)) {
      event.preventDefault();
      first.focus();
    }
  }

  function markActive(delay = 4600) {
    dom.body.classList.remove("is-idle");
    window.clearTimeout(idleTimer);
    if (settingsOpen) return;

    idleTimer = window.setTimeout(() => {
      if (!settingsOpen) dom.body.classList.add("is-idle");
    }, delay);
  }

  function wakeHud() {
    if (!settingsOpen) markActive();
  }

  function showToast(message, isError = false) {
    if (!message) return;
    dom.toast.textContent = message;
    dom.toast.classList.toggle("is-error", isError);
    dom.toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      dom.toast.classList.remove("is-visible");
    }, isError ? 3600 : 2600);
  }

  function togglePause() {
    state.paused = !state.paused;
    wake();
    dom.pauseBadge.hidden = !state.paused;
    dom.body.classList.toggle("is-paused", state.paused);
    markActive();
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        fullscreenExitRequested = false;
        if (dom.body.requestFullscreen) {
          await dom.body.requestFullscreen();
        } else if (dom.body.webkitRequestFullscreen) {
          dom.body.webkitRequestFullscreen();
        } else {
          showToast("这个窗口不支持网页全屏。", true);
        }
      } else {
        fullscreenExitRequested = true;
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
      }
    } catch (error) {
      fullscreenExitRequested = false;
      showToast("无法进入全屏，可以试试 F11。", true);
    }
  }

  function updateFullscreenState() {
    const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const wasActive = dom.body.classList.contains("is-fullscreen");
    const exitedWithEscape = wasActive && !active && !fullscreenExitRequested;

    dom.body.classList.toggle("is-fullscreen", active);
    dom.fullscreenBtn.setAttribute("aria-label", active ? "退出全屏" : "进入全屏");
    dom.fullscreenBtn.title = active ? "退出全屏（F）" : "全屏（F）";
    resize();

    if (exitedWithEscape && !settingsOpen) {
      // Chromium consumes the first Escape to leave fullscreen and does not
      // deliver that keydown to the page. Opening the panel here keeps ESC
      // meaning "settings" even after a fullscreen session.
      window.setTimeout(() => {
        if (!settingsOpen) openSettings();
      }, 80);
    }

    fullscreenExitRequested = false;
  }

  function ensureAudioGraph() {
    if (player.context || player.graphFailed) {
      if (player.context && player.context.state === "suspended") {
        player.context.resume().catch(() => {});
      }
      return player.analyser;
    }

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      player.graphFailed = true;
      return null;
    }

    try {
      player.context = new AudioContextClass();
      player.source = player.context.createMediaElementSource(player.audio);
      player.analyser = player.context.createAnalyser();
      player.analyser.fftSize = 128;
      player.analyser.smoothingTimeConstant = 0.82;
      player.frequencyData = new Uint8Array(player.analyser.frequencyBinCount);
      player.source.connect(player.analyser);
      player.analyser.connect(player.context.destination);
      if (player.context.state === "suspended") {
        player.context.resume().catch(() => {});
      }
      return player.analyser;
    } catch (error) {
      player.graphFailed = true;
      player.context = null;
      player.source = null;
      player.analyser = null;
      player.frequencyData = null;
      return null;
    }
  }

  function updatePlaybackUI() {
    const current = getCurrentTrack();
    const isPlaying = Boolean(current && !player.audio.paused && !player.audio.ended);
    dom.player.classList.toggle("is-playing", isPlaying);
    dom.nowPlayingHud.classList.toggle("is-playing", isPlaying);
    dom.playBtn.setAttribute("aria-label", isPlaying ? "暂停" : "播放");

    for (const row of dom.playlist.querySelectorAll(".track-row")) {
      const active = row.dataset.id === player.currentId;
      row.classList.toggle("is-active", active);
      row.classList.toggle("is-playing", active && isPlaying);
    }

    if (current) {
      dom.nowPlayingHud.hidden = false;
      dom.npTitle.textContent = current.name;
      dom.nowPlayingHud.setAttribute(
        "aria-label",
        `${isPlaying ? "正在播放" : "音乐已暂停"} ${current.name}，打开音乐设置`
      );
    } else {
      dom.nowPlayingHud.hidden = true;
    }
  }

  function updatePlayerMeta() {
    const current = getCurrentTrack();
    const index = current ? player.tracks.findIndex((track) => track.id === current.id) : -1;

    if (current) {
      dom.trackTitle.textContent = current.name;
      dom.trackTitle.title = current.fileName;
      dom.trackIndex.textContent = `${pad2(index + 1)} / ${pad2(player.tracks.length)}`;
      dom.player.hidden = false;
    } else {
      dom.trackTitle.textContent = "—";
      dom.trackTitle.title = "";
      dom.trackIndex.textContent = `00 / ${pad2(player.tracks.length)}`;
    }

    dom.playlistCount.textContent = `${player.tracks.length} 首`;
    updatePlaybackUI();
    updateSeekUI();
  }

  function formatSeekTime(seconds) {
    return formatTime(Number.isFinite(seconds) ? seconds : 0);
  }

  function updateSeekUI() {
    const duration = player.audio.duration;
    const currentTime = player.audio.currentTime || 0;
    dom.elapsedTime.textContent = formatSeekTime(currentTime);
    dom.totalTime.textContent = formatSeekTime(duration);
    dom.seekRange.setAttribute(
      "aria-valuetext",
      `${formatSeekTime(currentTime)} / ${formatSeekTime(duration)}`
    );

    if (!player.seekDragging) {
      const ratio = Number.isFinite(duration) && duration > 0 ? currentTime / duration : 0;
      dom.seekRange.value = String(Math.round(ratio * 1000));
      setRangeFill(dom.seekRange, ratio);
    }
  }

  function renderPlaylist() {
    dom.playlist.replaceChildren();

    player.tracks.forEach((track, index) => {
      const row = document.createElement("div");
      row.className = "track-row";
      row.dataset.id = track.id;

      const select = document.createElement("button");
      select.type = "button";
      select.className = "track-select";
      select.setAttribute("aria-label", `播放 ${track.name}`);
      select.title = track.fileName;

      const equalizer = document.createElement("span");
      equalizer.className = "mini-eq";
      equalizer.setAttribute("aria-hidden", "true");
      equalizer.innerHTML = "<i></i><i></i><i></i>";

      const number = document.createElement("span");
      number.className = "track-num";
      number.textContent = pad2(index + 1);

      const name = document.createElement("span");
      name.className = "track-name";
      name.textContent = track.name;

      select.append(equalizer, number, name);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-track";
      remove.dataset.action = "remove";
      remove.setAttribute("aria-label", `移除 ${track.name}`);
      remove.title = "移除";
      remove.innerHTML = "<svg viewBox='0 0 14 14' fill='none' aria-hidden='true'><path d='M3.5 3.5l7 7M10.5 3.5l-7 7' stroke='currentColor' stroke-width='1.2' stroke-linecap='round'/></svg>";

      row.append(select, remove);
      dom.playlist.append(row);
    });

    if (player.tracks.length === 0) {
      dom.player.hidden = true;
    }

    updatePlayerMeta();
  }

  function getTrackById(id) {
    return player.tracks.find((track) => track.id === id) || null;
  }

  function getCurrentTrack() {
    return getTrackById(player.currentId);
  }

  function getCurrentTrackIndex() {
    return player.tracks.findIndex((track) => track.id === player.currentId);
  }

  function startTrack(id, autoplay = true) {
    const track = getTrackById(id);
    if (!track) return;

    player.currentId = id;
    player.audio.src = track.url;
    player.audio.load();
    ensureAudioGraph();
    updatePlaylistActiveStates();
    renderPlaylist();
    updatePlayerMeta();
    updatePlaybackUI();

    if (autoplay) {
      const promise = player.audio.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => {
          if (!player.autoplayNoticeShown) {
            player.autoplayNoticeShown = true;
            showToast("浏览器阻止了自动播放，点击播放键即可开始。", true);
          }
          updatePlaybackUI();
        });
      }
    }
  }

  function updatePlaylistActiveStates() {
    for (const row of dom.playlist.querySelectorAll(".track-row")) {
      const active = row.dataset.id === player.currentId;
      row.classList.toggle("is-active", active);
    }
  }

  function togglePlayback() {
    if (player.tracks.length === 0) {
      openSettings({ section: "music" });
      return;
    }

    ensureAudioGraph();

    if (!player.currentId) {
      startTrack(player.tracks[0].id, true);
      return;
    }

    if (player.audio.paused || player.audio.ended) {
      const promise = player.audio.play();
      if (promise && typeof promise.catch === "function") {
        promise.catch(() => {
          showToast("无法播放这个音频文件，请换一首试试。", true);
        });
      }
    } else {
      player.audio.pause();
    }
  }

  function playNext(direction = 1) {
    if (player.tracks.length === 0) return;
    const index = getCurrentTrackIndex();
    const targetIndex = index < 0
      ? 0
      : (index + direction + player.tracks.length) % player.tracks.length;
    startTrack(player.tracks[targetIndex].id, true);
  }

  function removeTrack(id) {
    const index = player.tracks.findIndex((track) => track.id === id);
    if (index < 0) return;

    const track = player.tracks[index];
    const wasCurrent = player.currentId === id;
    const wasPlaying = wasCurrent && !player.audio.paused;

    if (wasCurrent) {
      player.audio.pause();
      player.audio.removeAttribute("src");
      player.audio.load();
      player.currentId = null;
    }

    URL.revokeObjectURL(track.url);
    player.tracks.splice(index, 1);

    if (wasCurrent) {
      if (player.tracks.length > 0) {
        const nextIndex = Math.min(index, player.tracks.length - 1);
        startTrack(player.tracks[nextIndex].id, wasPlaying);
      } else {
        updatePlayerMeta();
        renderPlaylist();
      }
    } else {
      renderPlaylist();
    }

    removeSavedMediaRecord(track);
  }

  function addLocalFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    let added = 0;
    let skipped = 0;
    let unsupported = 0;
    const mediaEntries = [];

    for (const file of files) {
      const looksLikeAudio = file.type.startsWith("audio/") ||
        /\.(mp3|wav|ogg|oga|flac|m4a|aac|opus|webm)$/i.test(file.name);

      if (!looksLikeAudio) {
        unsupported += 1;
        continue;
      }

      const duplicate = player.tracks.some(
        (track) => track.fileName === file.name && track.size === file.size && track.modified === file.lastModified
      );

      if (duplicate) {
        skipped += 1;
        continue;
      }

      const name = file.name.replace(/\.[^.]+$/, "") || file.name;
      const track = {
        id: `track-${player.nextId}`,
        storageKey: createMediaStorageKey(),
        saved: false,
        name,
        fileName: file.name,
        size: file.size,
        modified: file.lastModified || 0,
        url: URL.createObjectURL(file)
      };
      player.nextId += 1;
      player.tracks.push(track);
      mediaEntries.push({ track, file });
      added += 1;
    }

    if (added > 0) {
      renderPlaylist();
      if (!player.currentId) startTrack(player.tracks[0].id, true);
      window.setTimeout(() => {
        if (settingsOpen) dom.player.scrollIntoView({ block: "nearest", behavior: "smooth" });
        updateScrollFade();
      }, 140);
    }

    if (unsupported > 0) {
      showToast(`跳过了 ${unsupported} 个非音频文件。`, true);
    } else if (added > 0) {
      const notes = [`已加入 ${added} 首音乐`];
      if (skipped > 0) notes.push(`${skipped} 首重复`);
      showToast(notes.join(" · "));
    } else if (skipped > 0) {
      showToast("这些音乐已经在播放列表里了。");
    }

    if (mediaEntries.length > 0) {
      saveAddedMedia(mediaEntries);
    }
  }

  function onTrackEnded() {
    if (player.tracks.length === 0) {
      updatePlaybackUI();
      return;
    }

    if (state.loopMode === "one") {
      player.audio.currentTime = 0;
      player.audio.play().catch(() => updatePlaybackUI());
      return;
    }

    const index = getCurrentTrackIndex();
    if (index < player.tracks.length - 1) {
      startTrack(player.tracks[index + 1].id, true);
    } else if (state.loopMode === "list") {
      startTrack(player.tracks[0].id, true);
    } else {
      updatePlaybackUI();
      updateSeekUI();
    }
  }

  /* -------------------------------------------------------
     Initial UI synchronization
     ------------------------------------------------------- */

  function hydrateControls() {
    syncMotionButtons();
    syncShapeButtons();
    syncPaletteUI();
    syncLoopButtons();
    dom.speedRange.value = String(state.speed);
    dom.amplitudeRange.value = String(state.amplitude);
    dom.transparencyRange.value = String(Math.round(state.glassTransparency * 100));
    dom.cosmosRange.value = String(Math.round(state.cosmos * 100));
    dom.volumeRange.value = String(Math.round(state.volume * 100));
    dom.reactiveToggle.checked = Boolean(state.reactive);
    dom.gradientToggle.checked = Boolean(state.gradient);
    dom.keepAwakeToggle.checked = Boolean(state.keepAwake);
    dom.zoomValue.textContent = `${Math.round(state.zoom * 100)}%`;
    refreshRangeVisuals();
    syncBackdropUI();
    syncClockFormatUI();
    updateClockDisplay();
    setRangeFill(dom.seekRange, 0);
    setRangeFill(dom.volumeRange, state.volume);
    dom.customPoints.value = state.customPoints;
    dom.pauseBadge.hidden = true;
    dom.body.classList.remove("is-paused");
  }

  function initializeGeometry() {
    if (state.shape === "custom") {
      try {
        const points = parsePointText(state.customPoints);
        const geometry = buildGeometry(points);
        scene.geometry = geometry;
        setStatus(`已载入自定义几何体 · ${geometry.stats.vertices} 顶点 / ${geometry.stats.faces} 面`, "ok");
        syncShapeButtons();
        return;
      } catch (error) {
        state.shape = "cube";
        scene.geometry = makePresetGeometry("cube");
        setStatus("保存的自定义坐标无法生成，已载入立方体。", "error");
        syncShapeButtons();
        window.setTimeout(() => {
          showToast(error.message || "自定义坐标无法生成，已回到立方体。", true);
        }, 700);
        return;
      }
    }

    try {
      scene.geometry = makePresetGeometry(state.shape);
      syncShapeButtons();
    } catch (error) {
      state.shape = "cube";
      scene.geometry = makePresetGeometry("cube");
      syncShapeButtons();
    }
  }

  /* -------------------------------------------------------
     Audio events
     ------------------------------------------------------- */

  player.audio.addEventListener("play", updatePlaybackUI);
  player.audio.addEventListener("pause", updatePlaybackUI);
  player.audio.addEventListener("ended", onTrackEnded);
  player.audio.addEventListener("loadedmetadata", updateSeekUI);
  player.audio.addEventListener("durationchange", updateSeekUI);
  player.audio.addEventListener("timeupdate", updateSeekUI);
  player.audio.addEventListener("error", () => {
    if (player.currentId) {
      showToast("无法读取这个音频文件，换一首试试。", true);
      updatePlaybackUI();
    }
  });

  /* -------------------------------------------------------
     Event wiring
     ------------------------------------------------------- */

  function bindEvents() {
    dom.settingsBtn.addEventListener("click", () => {
      wakeHud();
      openSettings();
    });

    dom.settingsScroll.addEventListener("scroll", updateScrollFade, { passive: true });
    dom.fullscreenBtn.addEventListener("click", toggleFullscreen);
    dom.closeSettingsBtn.addEventListener("click", closeSettings);
    dom.doneSettingsBtn.addEventListener("click", closeSettings);
    dom.scrim.addEventListener("click", closeSettings);
    dom.nowPlayingHud.addEventListener("click", () => openSettings({ section: "music" }));
    dom.helpBtn.addEventListener("click", () => setHelpOpen(true));
    dom.closeHelpBtn.addEventListener("click", () => setHelpOpen(false));
    dom.helpDoneBtn.addEventListener("click", () => setHelpOpen(false));
    dom.helpScroll.addEventListener("scroll", updateHelpScrollFade, { passive: true });

    for (const card of dom.motionCards) {
      card.addEventListener("click", () => {
        if (!["tumble", "orbit", "pulse", "sway"].includes(card.dataset.motion)) return;
        state.motion = card.dataset.motion;
        syncMotionButtons();
        persist();
      });
    }

    dom.speedRange.addEventListener("input", () => {
      state.speed = clamp(Number(dom.speedRange.value), 0.1, 5);
      refreshRangeVisuals();
      persist();
    });

    dom.amplitudeRange.addEventListener("input", () => {
      state.amplitude = clamp(Number(dom.amplitudeRange.value), 0, 4);
      refreshRangeVisuals();
      persist();
    });

    dom.transparencyRange.addEventListener("input", () => {
      state.glassTransparency = clamp(Number(dom.transparencyRange.value) / 100, 0, 1);
      refreshRangeVisuals();
      persist();
    });

    for (const button of dom.backdropCards) {
      button.addEventListener("click", () => {
        selectBackdrop(button.dataset.backdrop);
      });
    }

    for (const button of dom.clockFormatButtons) {
      button.addEventListener("click", () => {
        setClockFormat(button.dataset.clockFormat);
      });
    }

    for (const card of dom.shapeCards) {
      card.addEventListener("click", () => {
        selectPresetShape(card.dataset.shape);
      });
    }

    dom.customToggle.addEventListener("click", () => {
      setCustomBodyOpen(!customOpen);
    });

    dom.loadSampleBtn.addEventListener("click", () => {
      dom.customPoints.value = SAMPLE_POINTS_TEXT;
      setStatus("示例坐标已填入 · 点击「生成几何体」生效。", "ok");
      dom.customPoints.focus();
    });

    dom.applyCustomBtn.addEventListener("click", applyCustomGeometry);
    dom.customPoints.addEventListener("input", () => {
      setStatus("坐标尚未应用 · 点击「生成几何体」查看。");
    });

    for (const card of dom.themeCards) {
      card.addEventListener("click", () => selectTheme(card.dataset.theme));
    }

    dom.bgColor.addEventListener("input", () => selectCustomColor("bg", dom.bgColor.value));
    dom.accentColor.addEventListener("input", () => selectCustomColor("accent", dom.accentColor.value));
    dom.secondaryColor.addEventListener("input", () => selectCustomColor("secondary", dom.secondaryColor.value));

    dom.gradientToggle.addEventListener("change", () => {
      state.gradient = dom.gradientToggle.checked;
      persist();
    });

    dom.cosmosRange.addEventListener("input", () => {
      state.cosmos = clamp(Number(dom.cosmosRange.value) / 100, 0, 1);
      scene.cosmosTarget = state.cosmos;
      refreshRangeVisuals();
      persist();
    });

    dom.keepAwakeToggle.addEventListener("change", () => {
      state.keepAwake = dom.keepAwakeToggle.checked;
      persist();
      syncWakeLock(true);
    });

    dom.chooseMusicBtn.addEventListener("click", () => dom.audioInput.click());
    dom.audioInput.addEventListener("change", () => {
      addLocalFiles(dom.audioInput.files);
      dom.audioInput.value = "";
    });

    dom.musicDrop.addEventListener("click", (event) => {
      if (event.target.closest("button, input")) return;
      dom.audioInput.click();
    });

    let dragDepth = 0;
    dom.panel.addEventListener("dragenter", (event) => {
      if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes("Files")) return;
      event.preventDefault();
      dragDepth += 1;
      dom.musicDrop.classList.add("is-dragover");
    });
    dom.panel.addEventListener("dragover", (event) => {
      if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      dom.musicDrop.classList.add("is-dragover");
    });
    dom.panel.addEventListener("dragleave", (event) => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dom.musicDrop.classList.remove("is-dragover");
    });
    dom.panel.addEventListener("drop", (event) => {
      if (!event.dataTransfer) return;
      event.preventDefault();
      dragDepth = 0;
      dom.musicDrop.classList.remove("is-dragover");
      addLocalFiles(event.dataTransfer.files);
    });

    window.addEventListener("dragover", (event) => {
      if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes("Files")) return;
      event.preventDefault();
    });
    window.addEventListener("drop", (event) => {
      if (!event.dataTransfer || !Array.from(event.dataTransfer.types).includes("Files")) return;
      event.preventDefault();
      if (!event.target.closest("#settingsPanel")) {
        showToast("按 ESC 打开设置后，把音乐拖进音乐区域。");
      }
    });

    dom.playBtn.addEventListener("click", togglePlayback);
    dom.prevBtn.addEventListener("click", () => {
      if (player.tracks.length === 0) return;
      if (player.audio.currentTime > 4) {
        player.audio.currentTime = 0;
      } else {
        playNext(-1);
      }
    });
    dom.nextBtn.addEventListener("click", () => playNext(1));

    dom.playlist.addEventListener("click", (event) => {
      const removeButton = event.target.closest("[data-action='remove']");
      const row = event.target.closest(".track-row");
      if (!row) return;
      if (removeButton) {
        removeTrack(row.dataset.id);
      } else {
        startTrack(row.dataset.id, true);
      }
    });

    dom.seekRange.addEventListener("pointerdown", () => {
      player.seekDragging = true;
    });
    dom.seekRange.addEventListener("pointerup", () => {
      player.seekDragging = false;
    });
    dom.seekRange.addEventListener("pointercancel", () => {
      player.seekDragging = false;
    });
    dom.seekRange.addEventListener("input", () => {
      const ratio = Number(dom.seekRange.value) / 1000;
      setRangeFill(dom.seekRange, ratio);
      if (Number.isFinite(player.audio.duration) && player.audio.duration > 0) {
        player.audio.currentTime = ratio * player.audio.duration;
        dom.elapsedTime.textContent = formatSeekTime(player.audio.currentTime);
      }
    });
    dom.seekRange.addEventListener("change", () => {
      player.seekDragging = false;
    });

    dom.volumeRange.addEventListener("input", () => {
      state.volume = clamp(Number(dom.volumeRange.value) / 100, 0, 1);
      player.audio.volume = state.volume;
      dom.volumeValue.textContent = `${Math.round(state.volume * 100)}%`;
      setRangeFill(dom.volumeRange, state.volume);
      persist();
    });

    for (const button of dom.loopButtons) {
      button.addEventListener("click", () => {
        if (!["list", "one", "none"].includes(button.dataset.loop)) return;
        state.loopMode = button.dataset.loop;
        syncLoopButtons();
        persist();
      });
    }

    dom.reactiveToggle.addEventListener("change", () => {
      state.reactive = dom.reactiveToggle.checked;
      if (state.reactive) ensureAudioGraph();
      persist();
    });

    dom.resetSettingsBtn.addEventListener("click", () => {
      if (!dom.resetSettingsBtn.classList.contains("is-arming")) {
        dom.resetSettingsBtn.classList.add("is-arming");
        dom.resetSettingsBtn.textContent = "再次点击确认";
        window.clearTimeout(resetArmTimer);
        resetArmTimer = window.setTimeout(() => {
          dom.resetSettingsBtn.classList.remove("is-arming");
          dom.resetSettingsBtn.textContent = "恢复默认";
        }, 3200);
        return;
      }

      window.clearTimeout(resetArmTimer);
      dom.resetSettingsBtn.classList.remove("is-arming");
      dom.resetSettingsBtn.textContent = "恢复默认";
      resetToDefaults();
    });

    document.addEventListener("keydown", (event) => {
      if (event.isComposing) return;

      if(event.key==="F3"){
        event.preventDefault();
        if(!event.repeat){
          state.performance.monitor=!state.performance.monitor;
          meter.hidden=!state.performance.monitor;
          perfPanel.querySelector('[name="monitor"]').checked=state.performance.monitor;
          persistNow();
        }
        return;
      }
      if (event.key === "F1" || event.code === "F1") {
        event.preventDefault();
        if (event.repeat) return;
        if (settingsOpen) closeSettings();
        toggleUiHidden();
        return;
      }

      wakeHud();

      if (event.key === "Escape") {
        event.preventDefault();
        if (settingsOpen) {
          if (helpOpen) setHelpOpen(false);
          else closeSettings();
        } else {
          openSettings();
        }
        return;
      }

      if (settingsOpen) {
        if (event.key === "Tab") trapFocus(event);
        return;
      }

      if (event.code === "Space") {
        if (isInteractiveTarget(event.target)) return;
        event.preventDefault();
        togglePause();
        return;
      }

      if ((event.key === "f" || event.key === "F") && !isTypingTarget(event.target)) {
        event.preventDefault();
        toggleFullscreen();
      }
    });

    document.addEventListener("fullscreenchange", updateFullscreenState);
    document.addEventListener("webkitfullscreenchange", updateFullscreenState);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        syncWakeLock();
      } else {
        updateWakeLockHint(state.keepAwake ? "paused" : "off");
      }
    });

    window.addEventListener("pointerdown", () => {
      if (state.keepAwake && !wakeLock && document.visibilityState === "visible") {
        syncWakeLock();
      }
    }, { passive: true });

    window.addEventListener("resize", resize);
    window.addEventListener("resize", updateScrollFade);
    window.addEventListener("resize", updateHelpScrollFade);
    window.addEventListener("wheel", handleWheelZoom, { passive: false });

    if ("ResizeObserver" in window) {
      const scrollObserver = new ResizeObserver(() => updateScrollFade());
      for (const section of dom.settingsScroll.querySelectorAll(".settings-section")) {
        scrollObserver.observe(section);
      }
    }

    window.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      scene.pointer.targetX = clamp((event.clientX / scene.w) * 2 - 1, -1.2, 1.2);
      scene.pointer.targetY = clamp((event.clientY / scene.h) * 2 - 1, -1.2, 1.2);
      wakeHud();
    }, { passive: true });

    window.addEventListener("pointerdown", wakeHud, { passive: true });
    window.addEventListener("pointerleave", () => {
      scene.pointer.targetX = 0;
      scene.pointer.targetY = 0;
    });
    window.addEventListener("blur", () => {
      scene.pointer.targetX = 0;
      scene.pointer.targetY = 0;
    });
    window.addEventListener("pagehide", () => {
      releaseWakeLock();
      persistNow();
    });
  }

  function resetToDefaults() {
    const fallback = defaultState();
    Object.assign(state, fallback, {
      colors: { ...fallback.colors },
      paused: false
    });
    state.shape = "cube";
    syncQuality();

    player.audio.volume = state.volume;
    dom.customPoints.value = state.customPoints;
    collapseCustomBody();
    setStatus("4–96 个点 · 自动凸包");
    applyPalette();
    hydrateControls();
    syncShapeButtons();
    syncMotionButtons();
    syncPaletteUI();
    syncLoopButtons();
    dom.reactiveToggle.checked = state.reactive;
    dom.pauseBadge.hidden = true;
    dom.body.classList.remove("is-paused");

    try {
      scene.geometry = makePresetGeometry("cube");
    } catch (error) {
      /* The cube is always valid. */
    }

    scene.orientation = randomInitialQuaternion();
    scene.spin = randomSpinProfile();
    scene.center = { x: 0, y: 0, z: 0 };
    scene.scale = 1;
    scene.scaleTarget = 1;
    scene.zoom = state.zoom;
    scene.zoomTarget = state.zoom;
    scene.cosmos = state.cosmos;
    scene.cosmosTarget = state.cosmos;
    scene.backdropPhase = 0;
    scene.shapeReveal = 0;
    hideZoomIndicator();
    if (uiHidden) setUiHidden(false);
    syncWakeLock(true);
    persistNow();
    showToast("已回到初始设定。");
  }

  /* -------------------------------------------------------
     Boot
     ------------------------------------------------------- */

  function boot() {
    bindQuality();
    hydrateControls();
    applyPalette();
    initializeGeometry();
    bindEvents();
    updatePlayerMeta();
    updateFullscreenState();
    syncWakeLock(true);
    updateClockDisplay();
    window.setInterval(updateClockDisplay, 1000);
    restoreSavedTracks();
    markActive(6800);

    if (location.search.includes("debug=1")) {
      window.__celestial = {
        state,
        scene,
        player,
        parsePointText,
        buildGeometry,
        openSettings,
        closeSettings,
        togglePause,
        syncWakeLock,
        cosmosPresence: (value) => ({
          planet: cosmosPlanetPresence(value),
          blackHole: cosmosBlackHolePresence(value)
        })
      };
    }

    wake();
  }

  boot();
})();
