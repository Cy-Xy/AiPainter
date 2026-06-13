const crypto = require("node:crypto");
const { generateSceneImage } = require("./ai-image-service");
const { planSceneDrawing, planScenePatch } = require("./ai-drawing-planner");

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;

const BASE_BACKGROUND = {
  skyTop: "#183a6b",
  skyBottom: "#f0c988",
  ground: "#2f4f3f",
  accent: "#f7e7b4",
};

const THEME_PALETTES = {
  forest: { skyTop: "#385170", skyBottom: "#f6c177", ground: "#355c3d", accent: "#c7f0bd" },
  beach: { skyTop: "#3a7bd5", skyBottom: "#ffd194", ground: "#f2d398", accent: "#6ec6ff" },
  city: { skyTop: "#243b55", skyBottom: "#f6b965", ground: "#323949", accent: "#68d9ff" },
  mountain: { skyTop: "#4b6cb7", skyBottom: "#d9a7c7", ground: "#586f7c", accent: "#f2f7ff" },
  space: { skyTop: "#060b27", skyBottom: "#16213e", ground: "#261447", accent: "#a6b1ff" },
  cyberpunk: { skyTop: "#180b36", skyBottom: "#ff7aa2", ground: "#1d2033", accent: "#00f5d4" },
  watercolor: { skyTop: "#7aa7d8", skyBottom: "#f7d6bf", ground: "#88b48b", accent: "#fff4d6" },
};

const COLOR_HEX = {
  blue: "#5aa9ff",
  red: "#ff6b6b",
  yellow: "#ffd166",
  white: "#ffffff",
  green: "#22c55e",
  pink: "#f472b6",
  purple: "#a78bfa",
  orange: "#fb923c",
  dark: "#111827",
};

const SUPPORTED_SHAPES = new Set(["rect", "circle", "ellipse", "line", "polyline", "polygon", "text"]);

function createBaseState() {
  return {
    scene: createBaseScene(),
    history: [],
    future: [],
    preferences: {
      generationMode: "ai-draw",
    },
    updatedAt: Date.now(),
  };
}

function createBaseScene() {
  return {
    title: "未命名作品",
    theme: "custom",
    style: "illustration",
    timeOfDay: "sunset",
    weather: "clear",
    prompt: "",
    background: { ...BASE_BACKGROUND },
    renderMode: "ai-draw",
    generatedImage: null,
    drawingPlan: buildWelcomePlan(),
    narration: "准备好了，请直接说出你想画什么。",
  };
}

function buildWelcomePlan() {
  return normalizePlan({
    title: "等待灵感",
    summary: "初始欢迎画面",
    background: {
      type: "linear-gradient",
      from: [0, 0],
      to: [0, CANVAS_HEIGHT],
      stops: [
        { offset: 0, color: "#13263f" },
        { offset: 0.6, color: "#214c70" },
        { offset: 1, color: "#2b6548" },
      ],
    },
    shapes: [
      { id: "welcome-sun", groupId: "welcome-sun", kind: "sun", label: "启幕圆盘", type: "circle", x: 635, y: 120, r: 38, fill: "#ffd27d", opacity: 0.95 },
      { id: "welcome-mountain-left", groupId: "welcome-mountain-left", kind: "mountain", label: "左山体", type: "polygon", points: [[70, 420], [210, 240], [360, 420]], fill: "#36506a" },
      { id: "welcome-mountain-right", groupId: "welcome-mountain-right", kind: "mountain", label: "右山体", type: "polygon", points: [[280, 440], [480, 210], [720, 440]], fill: "#29435d" },
      { id: "welcome-river", groupId: "welcome-river", kind: "river", label: "前景河流", type: "polygon", points: [[0, 480], [170, 430], [340, 450], [540, 420], [800, 470], [800, 600], [0, 600]], fill: "#76c1ff", opacity: 0.8 },
      { id: "welcome-text", groupId: "welcome-text", kind: "text", label: "欢迎文案", type: "text", x: 82, y: 104, text: "开始描述你的画面", fontSize: 32, fontWeight: 700, fill: "#f8fbff" },
      { id: "welcome-text-sub", groupId: "welcome-text", kind: "text", label: "欢迎副文案", type: "text", x: 82, y: 138, text: "AI 可以直接生图，也可以先给出绘制方法，再由画布执行。", fontSize: 15, fontWeight: 500, fill: "rgba(248,251,255,0.82)" },
    ],
  });
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function capturePresent(state) {
  return {
    scene: clone(state.scene),
    preferences: clone(state.preferences),
  };
}

function restoreSnapshot(state, snapshot) {
  state.scene = clone(snapshot.scene);
  state.preferences = clone(snapshot.preferences);
  state.updatedAt = Date.now();
}

function saveHistory(state) {
  state.history.push(capturePresent(state));
  if (state.history.length > 30) state.history.shift();
  state.future = [];
}

function undoState(state) {
  if (state.history.length === 0) {
    return { changed: false, message: "已经没有可撤销的操作了。" };
  }

  state.future.push(capturePresent(state));
  restoreSnapshot(state, state.history.pop());
  return { changed: true, message: "已撤销上一步。" };
}

function redoState(state) {
  if (state.future.length === 0) {
    return { changed: false, message: "已经没有可恢复的操作了。" };
  }

  state.history.push(capturePresent(state));
  restoreSnapshot(state, state.future.pop());
  return { changed: true, message: "已恢复刚才的修改。" };
}

function resetState(state) {
  const currentMode = state.preferences.generationMode;
  const fresh = createBaseState();
  state.scene = fresh.scene;
  state.history = [];
  state.future = [];
  state.preferences = { generationMode: currentMode };
  state.updatedAt = Date.now();
}

function generateId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
}

function pickTheme(prompt) {
  if (/赛博|未来|霓虹|科技/i.test(prompt)) return "cyberpunk";
  if (/森林|树林|草地|自然/i.test(prompt)) return "forest";
  if (/海边|大海|沙滩|海浪/i.test(prompt)) return "beach";
  if (/城市|街道|高楼|都市/i.test(prompt)) return "city";
  if (/山|雪峰|高峰|群山/i.test(prompt)) return "mountain";
  if (/宇宙|星空|太空|行星/i.test(prompt)) return "space";
  if (/水彩|柔和|晕染/i.test(prompt)) return "watercolor";
  return "forest";
}

function pickTimeOfDay(prompt) {
  if (/夜|夜景|晚上|月光/i.test(prompt)) return "night";
  if (/黄昏|日落|傍晚/i.test(prompt)) return "sunset";
  if (/清晨|早晨|晨雾/i.test(prompt)) return "morning";
  return "day";
}

function pickWeather(prompt) {
  if (/雨|下雨|潮湿/i.test(prompt)) return "rainy";
  if (/雪|下雪/i.test(prompt)) return "snowy";
  if (/雾|迷雾/i.test(prompt)) return "foggy";
  return "clear";
}

function pickStyle(prompt) {
  if (/写实/i.test(prompt)) return "realistic";
  if (/动漫|二次元/i.test(prompt)) return "anime";
  if (/油画/i.test(prompt)) return "oil";
  if (/水彩/i.test(prompt)) return "watercolor";
  if (/海报|电影感/i.test(prompt)) return "poster";
  return "illustration";
}

function buildSceneMeta(prompt) {
  const theme = pickTheme(prompt);
  const timeOfDay = pickTimeOfDay(prompt);
  const weather = pickWeather(prompt);
  const style = pickStyle(prompt);
  const background = buildBackgroundPalette(theme, timeOfDay, weather);

  return {
    prompt,
    theme,
    timeOfDay,
    weather,
    style,
    background,
    title: buildSceneTitle(theme, timeOfDay, style),
  };
}

function buildBackgroundPalette(theme, timeOfDay, weather) {
  const palette = { ...(THEME_PALETTES[theme] || BASE_BACKGROUND) };
  if (timeOfDay === "night") {
    palette.skyTop = theme === "cyberpunk" ? "#140722" : "#0d1b3d";
    palette.skyBottom = theme === "cyberpunk" ? "#4b1f71" : "#192d5b";
    palette.accent = "#d9e6ff";
  } else if (timeOfDay === "morning") {
    palette.skyTop = "#7ec8e3";
    palette.skyBottom = "#ffe3b3";
  }
  if (weather === "rainy") {
    palette.skyTop = "#4f5d75";
    palette.skyBottom = "#7d8ba3";
  } else if (weather === "snowy") {
    palette.ground = "#dfe9f3";
    palette.accent = "#f7fbff";
  }
  return palette;
}

function themeLabel(theme) {
  const map = {
    forest: "森林",
    beach: "海边",
    city: "城市",
    mountain: "山地",
    space: "宇宙",
    cyberpunk: "赛博朋克",
    watercolor: "水彩",
  };
  return map[theme] || "创作";
}

function buildSceneTitle(theme, timeOfDay, style) {
  const timeMap = { night: "夜景", sunset: "黄昏", morning: "清晨", day: "日景" };
  const styleMap = { realistic: "写实", anime: "动漫", oil: "油画", watercolor: "水彩", poster: "海报", illustration: "" };
  const styleText = styleMap[style] ? `${styleMap[style]} ` : "";
  return `${styleText}${themeLabel(theme)}${timeMap[timeOfDay] || "场景"}`.trim();
}

async function applyGenerate(state, prompt, mode) {
  const sceneMeta = buildSceneMeta(prompt);
  state.preferences.generationMode = mode;

  if (mode === "ai-image") {
    const imageResult = await generateSceneImage(prompt);
    if (imageResult.ok) {
      state.scene = {
        title: sceneMeta.title,
        theme: sceneMeta.theme,
        style: sceneMeta.style,
        timeOfDay: sceneMeta.timeOfDay,
        weather: sceneMeta.weather,
        prompt,
        background: sceneMeta.background,
        renderMode: "image",
        generatedImage: {
          url: imageResult.imageUrl,
          provider: imageResult.provider,
          size: imageResult.size,
          requestId: imageResult.requestId,
          prompt,
        },
        drawingPlan: null,
        narration: `已调用 ${imageResult.provider} 的 AI 生图能力生成图片。`,
      };
      state.updatedAt = Date.now();
      return { changed: true, message: state.scene.narration };
    }

    state.scene = {
      title: sceneMeta.title,
      theme: sceneMeta.theme,
      style: sceneMeta.style,
      timeOfDay: sceneMeta.timeOfDay,
      weather: sceneMeta.weather,
      prompt,
      background: sceneMeta.background,
      renderMode: "ai-draw",
      generatedImage: null,
      drawingPlan: buildLocalDrawingPlan(sceneMeta),
      narration: "AI 生图暂时不可用，已自动回退为画布绘制模式。",
    };
    state.updatedAt = Date.now();
    return { changed: true, message: state.scene.narration };
  }

  const plannerResult = await planSceneDrawing(prompt, sceneMeta).catch((error) => ({
    ok: false,
    provider: "alibaba",
    reason: "planner-error",
    detail: error.message,
  }));

  if (plannerResult.ok && plannerResult.plan) {
    state.scene = {
      title: plannerResult.plan.title || sceneMeta.title,
      theme: sceneMeta.theme,
      style: sceneMeta.style,
      timeOfDay: sceneMeta.timeOfDay,
      weather: sceneMeta.weather,
      prompt,
      background: sceneMeta.background,
      renderMode: "ai-draw",
      generatedImage: null,
      drawingPlan: normalizePlan(plannerResult.plan, sceneMeta),
      narration: "AI 已输出完整绘制方案，画布已经根据这些方法完成绘制。",
    };
    state.updatedAt = Date.now();
    return { changed: true, message: state.scene.narration };
  }

  state.scene = {
    title: sceneMeta.title,
    theme: sceneMeta.theme,
    style: sceneMeta.style,
    timeOfDay: sceneMeta.timeOfDay,
    weather: sceneMeta.weather,
    prompt,
    background: sceneMeta.background,
    renderMode: "ai-draw",
    generatedImage: null,
    drawingPlan: buildLocalDrawingPlan(sceneMeta),
    narration: "AI 绘制规划暂时不可用，已回退为本地绘制方案。",
  };
  state.updatedAt = Date.now();
  return { changed: true, message: state.scene.narration };
}

async function applyPartialRedraw(state, parsed) {
  const plan = ensureDrawingPlan(state);
  const targetGroupId = findTargetGroupId(plan, parsed.objectType, parsed.direction);

  if (targetGroupId) {
    const targetShapes = plan.shapes.filter((shape) => shape.groupId === targetGroupId);
    const targetBounds = getGroupBounds(targetShapes);
    const targetKind = inferObjectTypeFromGroup(targetShapes) || parsed.objectType || "object";

    const patchResult = await planScenePatch(parsed.prompt, {
      sceneTitle: state.scene.title,
      sceneTheme: state.scene.theme,
      targetKind,
      targetBounds,
      targetShapes,
    }).catch((error) => ({
      ok: false,
      detail: error.message,
    }));

    if (patchResult.ok && patchResult.patch) {
      const replacementShapes = normalizePatchShapes(patchResult.patch.shapes, targetGroupId, targetKind);
      if (replacementShapes.length > 0) {
        plan.shapes = plan.shapes.filter((shape) => shape.groupId !== targetGroupId).concat(replacementShapes);
        state.updatedAt = Date.now();
        return { changed: true, message: `已局部重绘 ${typeLabel(targetKind)}，其他部分保持不变。` };
      }
    }

    const fallbackShapes = createShapeGroup(targetKind, parsed.prompt);
    if (fallbackShapes.length > 0) {
      const anchored = anchorGroupToBounds(fallbackShapes, targetBounds, targetGroupId, targetKind);
      plan.shapes = plan.shapes.filter((shape) => shape.groupId !== targetGroupId).concat(anchored);
      state.updatedAt = Date.now();
      return { changed: true, message: `已按本地方案局部重绘 ${typeLabel(targetKind)}。` };
    }

    return { changed: false, message: "找到了目标区域，但暂时没能生成更好的局部重绘方案。" };
  }

  const areaTarget = parsed.target || inferAreaTarget(parsed.prompt);
  if (areaTarget) {
    const patchResult = await planScenePatch(parsed.prompt, {
      sceneTitle: state.scene.title,
      sceneTheme: state.scene.theme,
      targetArea: areaTarget,
      background: plan.background,
    }).catch((error) => ({
      ok: false,
      detail: error.message,
    }));

    if (patchResult.ok && patchResult.patch) {
      if (patchResult.patch.background) {
        plan.background = normalizeBackground(patchResult.patch.background, state.scene.background);
      } else {
        shiftPlanColors(plan, areaTarget, 1, null);
      }

      const patchShapes = normalizePatchShapes(patchResult.patch.shapes, generateId(areaTarget), areaTarget);
      if (patchShapes.length > 0) {
        plan.shapes.push(...patchShapes);
      }
      state.updatedAt = Date.now();
      return { changed: true, message: `已对${areaTarget === "sky" ? "天空" : "地面"}做局部补画。` };
    }

    shiftPlanColors(plan, areaTarget, 1, null);
    state.updatedAt = Date.now();
    return { changed: true, message: `已对${areaTarget === "sky" ? "天空" : "地面"}做局部调整。` };
  }

  return { changed: false, message: "我暂时没定位到你想局部重绘的对象或区域。可以说得再具体一点，比如“只重画左边那棵树”或“只补右上角的云”。" };
}

function buildLocalDrawingPlan(sceneMeta) {
  const { theme, timeOfDay, weather, style, background, title } = sceneMeta;
  const shapes = [];

  if (theme === "forest") {
    addMountain(shapes, { x: 210, y: 430, width: 260, height: 190, fill: "#4f6880", snow: "#eaf4ff" });
    addMountain(shapes, { x: 430, y: 440, width: 320, height: 220, fill: "#3b546c", snow: "#eaf4ff" });
    addRiver(shapes, { yTop: 470, fill: "#76c1ff", highlight: "#dff5ff" });
    addTree(shapes, { x: 120, y: 440, scale: 1.25, foliage: "#295638" });
    addTree(shapes, { x: 235, y: 490, scale: 0.88, foliage: "#2f6d42" });
    addTree(shapes, { x: 620, y: 455, scale: 1.35, foliage: "#204f2c" });
    addPerson(shapes, { x: 420, y: 520, scale: 1, color: "#2e3445" });
  } else if (theme === "beach") {
    addSun(shapes, { x: 650, y: 120, r: 42, color: "#ffd27d" });
    addWaveBand(shapes, { y: 402, height: 124, color: "#4bb8ff" });
    addWaveLine(shapes, { y: 438, color: "rgba(255,255,255,0.72)" });
    addWaveLine(shapes, { y: 470, color: "rgba(255,255,255,0.54)" });
    addTree(shapes, { x: 130, y: 430, scale: 1.18, foliage: "#2e9160", trunkColor: "#7c5336" });
    addPerson(shapes, { x: 520, y: 520, scale: 0.95, color: "#3d4757" });
    addCloud(shapes, { x: 175, y: 140, scale: 1, color: "#f7fbff" });
  } else if (theme === "city" || theme === "cyberpunk") {
    addBuilding(shapes, { x: 90, y: 250, width: 98, height: 238, fill: theme === "cyberpunk" ? "#2e3159" : "#39455a", neon: theme === "cyberpunk" });
    addBuilding(shapes, { x: 220, y: 212, width: 130, height: 274, fill: theme === "cyberpunk" ? "#242846" : "#455264", neon: theme === "cyberpunk" });
    addBuilding(shapes, { x: 390, y: 235, width: 110, height: 250, fill: theme === "cyberpunk" ? "#343968" : "#4b5766", neon: theme === "cyberpunk" });
    addBuilding(shapes, { x: 550, y: 205, width: 132, height: 284, fill: theme === "cyberpunk" ? "#282d50" : "#425061", neon: theme === "cyberpunk" });
    addGroundReflection(shapes, { y: 486, color: theme === "cyberpunk" ? "rgba(0,245,212,0.22)" : "rgba(255,255,255,0.1)" });
    addCar(shapes, { x: 255, y: 520, scale: 1.05, color: theme === "cyberpunk" ? "#00f5d4" : "#ff6b6b" });
    addPerson(shapes, { x: 540, y: 520, scale: 0.95, color: theme === "cyberpunk" ? "#f4a7ff" : "#dce2ef" });
    if (theme === "cyberpunk") {
      addSign(shapes, { x: 250, y: 295, text: "AI", color: "#ff6ee2" });
      addSign(shapes, { x: 585, y: 258, text: "WAN", color: "#8ff7ff" });
    }
  } else if (theme === "mountain") {
    addMountain(shapes, { x: 120, y: 450, width: 250, height: 180, fill: "#738aa0", snow: "#eef7ff" });
    addMountain(shapes, { x: 260, y: 430, width: 320, height: 245, fill: "#5c7388", snow: "#eef7ff" });
    addMountain(shapes, { x: 470, y: 440, width: 280, height: 210, fill: "#466073", snow: "#eef7ff" });
    addRiver(shapes, { yTop: 470, fill: "#8ed4ff", highlight: "#e6f8ff" });
    addTree(shapes, { x: 125, y: 495, scale: 0.85, foliage: "#2b5a36" });
  } else if (theme === "space") {
    addStars(shapes, 22, "#fff2cf");
    addMoon(shapes, { x: 640, y: 130, r: 44, color: "#f2f6ff", cutoutColor: "#16213e" });
    addMountain(shapes, { x: 140, y: 500, width: 290, height: 210, fill: "#4b3f77", snow: "#8b7add" });
    addMountain(shapes, { x: 360, y: 500, width: 360, height: 240, fill: "#32285e", snow: "#7f72cf" });
    addGroundReflection(shapes, { y: 500, color: "rgba(166,177,255,0.16)" });
  } else {
    addCloud(shapes, { x: 180, y: 130, scale: 1, color: "#f7fbff" });
    addTree(shapes, { x: 160, y: 430, scale: 1.15, foliage: "#2e6a42" });
    addHouse(shapes, { x: 410, y: 420, scale: 1.05, wall: "#d98c52", roof: "#7c3e2d" });
  }

  if (timeOfDay === "night") {
    addMoon(shapes, { x: 650, y: 110, r: theme === "space" ? 44 : 32, color: "#f2f6ff", cutoutColor: background.skyTop });
    addStars(shapes, 16, "#fff8d6");
  } else if (timeOfDay === "morning") {
    addSun(shapes, { x: 640, y: 110, r: 32, color: "#ffe6a1" });
  } else if (timeOfDay !== "night" && theme !== "beach") {
    addSun(shapes, { x: 655, y: 115, r: 28, color: "#ffd166" });
  }

  if (weather === "rainy") {
    addCloud(shapes, { x: 170, y: 125, scale: 1.2, color: "#ced4ea" });
    addCloud(shapes, { x: 480, y: 155, scale: 1.3, color: "#c3c9dd" });
    addRain(shapes);
  } else if (weather === "snowy") {
    addSnow(shapes);
  } else if (weather === "foggy") {
    addFog(shapes);
  }

  if (style === "poster") {
    shapes.push({
      id: generateId("poster-frame"),
      groupId: "poster-frame",
      kind: "frame",
      label: "海报边框",
      type: "rect",
      x: 18,
      y: 18,
      w: 764,
      h: 564,
      radius: 18,
      stroke: "rgba(255,255,255,0.28)",
      strokeWidth: 3,
    });
  }

  return normalizePlan({
    title,
    summary: `${themeLabel(theme)}的本地绘制方案`,
    background: buildGradientBackground(background),
    shapes,
  }, sceneMeta);
}

function buildGradientBackground(background) {
  return {
    type: "linear-gradient",
    from: [0, 0],
    to: [0, CANVAS_HEIGHT],
    stops: [
      { offset: 0, color: background.skyTop },
      { offset: 0.62, color: background.skyBottom },
      { offset: 1, color: background.ground },
    ],
  };
}

function normalizePlan(plan, sceneMeta = {}) {
  const shapes = Array.isArray(plan?.shapes) ? plan.shapes.map((shape) => normalizeShape(shape)).filter(Boolean) : [];
  return {
    title: typeof plan?.title === "string" && plan.title.trim() ? plan.title.trim() : sceneMeta.title || "未命名作品",
    summary: typeof plan?.summary === "string" ? plan.summary : "",
    background: normalizeBackground(plan?.background, sceneMeta.background),
    shapes,
  };
}

function normalizeBackground(background, fallback = BASE_BACKGROUND) {
  if (background?.type === "solid" && typeof background.color === "string") {
    return { type: "solid", color: background.color };
  }

  if (background?.type === "linear-gradient") {
    const stops = Array.isArray(background.stops)
      ? background.stops.map((stop) => ({ offset: clampNumber(stop?.offset, 0, 1), color: typeof stop?.color === "string" ? stop.color : "#ffffff" }))
      : [];

    return {
      type: "linear-gradient",
      from: normalizePoint(background.from, [0, 0]),
      to: normalizePoint(background.to, [0, CANVAS_HEIGHT]),
      stops: stops.length > 0 ? stops : buildGradientBackground(fallback).stops,
    };
  }

  return buildGradientBackground(fallback);
}

function normalizeShape(shape) {
  if (!shape || !SUPPORTED_SHAPES.has(shape.type)) return null;

  const base = {
    id: String(shape.id || generateId(shape.type)),
    groupId: String(shape.groupId || shape.id || generateId("group")),
    kind: String(shape.kind || shape.label || shape.type),
    label: String(shape.label || shape.kind || shape.type),
    type: shape.type,
    fill: typeof shape.fill === "string" ? shape.fill : null,
    stroke: typeof shape.stroke === "string" ? shape.stroke : null,
    strokeWidth: numberOr(shape.strokeWidth, 1),
    opacity: clampNumber(shape.opacity, 0, 1, 1),
    radius: numberOr(shape.radius, 0),
    shadowColor: typeof shape.shadowColor === "string" ? shape.shadowColor : null,
    shadowBlur: numberOr(shape.shadowBlur, 0),
    lineCap: typeof shape.lineCap === "string" ? shape.lineCap : "round",
    lineJoin: typeof shape.lineJoin === "string" ? shape.lineJoin : "round",
  };

  if (shape.type === "rect") {
    return { ...base, x: numberOr(shape.x, 0), y: numberOr(shape.y, 0), w: Math.max(0, numberOr(shape.w, 0)), h: Math.max(0, numberOr(shape.h, 0)) };
  }
  if (shape.type === "circle") {
    return { ...base, x: numberOr(shape.x, 0), y: numberOr(shape.y, 0), r: Math.max(0, numberOr(shape.r, 0)) };
  }
  if (shape.type === "ellipse") {
    return { ...base, x: numberOr(shape.x, 0), y: numberOr(shape.y, 0), rx: Math.max(0, numberOr(shape.rx, 0)), ry: Math.max(0, numberOr(shape.ry, 0)), rotation: numberOr(shape.rotation, 0) };
  }
  if (shape.type === "line") {
    return { ...base, x1: numberOr(shape.x1, 0), y1: numberOr(shape.y1, 0), x2: numberOr(shape.x2, 0), y2: numberOr(shape.y2, 0) };
  }
  if (shape.type === "polyline" || shape.type === "polygon") {
    const points = Array.isArray(shape.points) ? shape.points.map((point) => normalizePoint(point, [0, 0])) : [];
    return points.length < 2 ? null : { ...base, points };
  }
  if (shape.type === "text") {
    return {
      ...base,
      x: numberOr(shape.x, 0),
      y: numberOr(shape.y, 0),
      text: String(shape.text || ""),
      fontSize: Math.max(10, numberOr(shape.fontSize, 18)),
      fontWeight: numberOr(shape.fontWeight, 600),
      align: typeof shape.align === "string" ? shape.align : "left",
      baseline: typeof shape.baseline === "string" ? shape.baseline : "alphabetic",
      fontFamily: typeof shape.fontFamily === "string" ? shape.fontFamily : null,
    };
  }
  return null;
}

function normalizePoint(point, fallback) {
  if (!Array.isArray(point) || point.length < 2) return fallback;
  return [numberOr(point[0], fallback[0]), numberOr(point[1], fallback[1])];
}

function ensureDrawingPlan(state) {
  if (!state.scene.drawingPlan) {
    const meta = buildSceneMeta(state.scene.prompt || state.scene.title || "生成一幅画");
    state.scene.drawingPlan = buildLocalDrawingPlan(meta);
    state.scene.renderMode = "ai-draw";
    state.scene.generatedImage = null;
  }
  return state.scene.drawingPlan;
}

function findPosition(text) {
  if (/左上/.test(text)) return { x: 180, y: 160 };
  if (/右上/.test(text)) return { x: 620, y: 160 };
  if (/左下/.test(text)) return { x: 180, y: 500 };
  if (/右下/.test(text)) return { x: 620, y: 500 };
  if (/左边|左侧/.test(text)) return { x: 180, y: 440 };
  if (/右边|右侧/.test(text)) return { x: 620, y: 440 };
  if (/中间|中央/.test(text)) return { x: 400, y: 420 };
  if (/天空|上方/.test(text)) return { x: 420, y: 150 };
  return { x: 420, y: 430 };
}

function findColorHex(text) {
  if (/蓝/.test(text)) return COLOR_HEX.blue;
  if (/红/.test(text)) return COLOR_HEX.red;
  if (/黄|金/.test(text)) return COLOR_HEX.yellow;
  if (/白/.test(text)) return COLOR_HEX.white;
  if (/绿/.test(text)) return COLOR_HEX.green;
  if (/粉/.test(text)) return COLOR_HEX.pink;
  if (/紫/.test(text)) return COLOR_HEX.purple;
  if (/橙/.test(text)) return COLOR_HEX.orange;
  if (/黑|暗|深/.test(text)) return COLOR_HEX.dark;
  return null;
}

function inferAreaTarget(prompt) {
  if (/天空|云|太阳|月亮|星/.test(prompt)) return "sky";
  if (/地面|草地|海面|水面|倒影|河/.test(prompt)) return "ground";
  return null;
}

function createShapeGroup(kind, prompt) {
  const position = findPosition(prompt);
  const scale = /大一点|更大/.test(prompt) ? 1.35 : /小一点|更小/.test(prompt) ? 0.8 : 1;
  const color = findColorHex(prompt);
  const shapes = [];

  if (kind === "tree") {
    addTree(shapes, { x: position.x, y: position.y, scale, foliage: color || "#2b6a3b" });
  } else if (kind === "house") {
    addHouse(shapes, { x: position.x, y: position.y, scale, wall: color || "#d98c52", roof: "#7c3e2d" });
  } else if (kind === "mountain") {
    addMountain(shapes, { x: position.x - 80, y: position.y + 10, width: 220 * scale, height: 170 * scale, fill: color || "#60798f", snow: "#eef7ff" });
  } else if (kind === "cloud") {
    addCloud(shapes, { x: position.x, y: position.y, scale, color: color || "#f7fbff" });
  } else if (kind === "sun") {
    addSun(shapes, { x: position.x, y: position.y, r: 28 * scale, color: color || "#ffd166" });
  } else if (kind === "moon") {
    addMoon(shapes, { x: position.x, y: position.y, r: 26 * scale, color: color || "#f3f6ff", cutoutColor: "#243b55" });
  } else if (kind === "bird") {
    addBird(shapes, { x: position.x, y: position.y, scale, color: color || "#111827" });
  } else if (kind === "river") {
    addRiver(shapes, { yTop: Math.min(position.y, 500), fill: color || "#76c1ff", highlight: "#d9f3ff" });
  } else if (kind === "person") {
    addPerson(shapes, { x: position.x, y: position.y, scale, color: color || "#39424e" });
  } else if (kind === "cat") {
    addCat(shapes, { x: position.x, y: position.y, scale, color: color || "#f3ece4" });
  } else if (kind === "car") {
    addCar(shapes, { x: position.x, y: position.y, scale, color: color || "#ff6b6b" });
  } else if (kind === "building") {
    addBuilding(shapes, { x: position.x - 40, y: position.y - 140, width: 90 * scale, height: 180 * scale, fill: color || "#49566a", neon: false });
  } else if (kind === "star") {
    addStars(shapes, 1, color || "#fff8d6", position);
  }

  return shapes;
}

function normalizePatchShapes(shapes, groupIdFallback, kindFallback) {
  return Array.isArray(shapes)
    ? shapes
        .map((shape) => normalizeShape({ ...shape, groupId: shape.groupId || groupIdFallback, kind: shape.kind || kindFallback }))
        .filter(Boolean)
    : [];
}

function findTargetGroupId(plan, objectType, direction) {
  const grouped = uniqueGroupIds(plan.shapes || []).map((groupId) => {
    const shapes = plan.shapes.filter((shape) => shape.groupId === groupId);
    const sample = shapes[0] || null;
    return {
      groupId,
      shapes,
      bounds: getGroupBounds(shapes),
      inferredType: inferObjectTypeFromGroup(shapes),
      label: sample?.label || "",
      kind: sample?.kind || "",
    };
  });

  const candidates = grouped.filter((group) => !objectType || groupMatchesType(group, objectType));
  if (candidates.length === 0) return null;

  if (!direction) return candidates[candidates.length - 1].groupId;

  if (direction === "left") return grouped.sort((a, b) => a.bounds.cx - b.bounds.cx)[0]?.groupId || null;
  if (direction === "right") return grouped.sort((a, b) => b.bounds.cx - a.bounds.cx)[0]?.groupId || null;
  if (direction === "up") return grouped.sort((a, b) => a.bounds.cy - b.bounds.cy)[0]?.groupId || null;
  if (direction === "down") return grouped.sort((a, b) => b.bounds.cy - a.bounds.cy)[0]?.groupId || null;
  return grouped[grouped.length - 1]?.groupId || null;
}

function inferObjectTypeFromGroup(shapes) {
  const sample = shapes[0] || {};
  const text = `${sample.kind || ""} ${sample.label || ""} ${sample.groupId || ""}`.toLowerCase();

  if (/building|tower|skyscraper|楼|建筑|大厦|摩天/.test(text)) return "building";
  if (/car|vehicle|车/.test(text)) return "car";
  if (/tree|forest|树/.test(text)) return "tree";
  if (/cloud|云/.test(text)) return "cloud";
  if (/mountain|hill|山/.test(text)) return "mountain";
  if (/river|water|wave|sea|河|海|水/.test(text)) return "river";
  if (/person|people|human|人物|人/.test(text)) return "person";
  if (/bird|鸟/.test(text)) return "bird";
  if (/house|home|房/.test(text)) return "house";
  if (/moon|月/.test(text)) return "moon";
  if (/sun|solar|太阳/.test(text)) return "sun";
  if (/star|星/.test(text)) return "star";
  if (/cat|猫/.test(text)) return "cat";
  return sample.kind || sample.type || "object";
}

function groupMatchesType(group, objectType) {
  if (group.inferredType === objectType) return true;
  const text = `${group.kind} ${group.label} ${group.groupId}`.toLowerCase();
  const aliases = {
    building: /building|tower|skyscraper|楼|建筑|大厦|摩天/,
    car: /car|vehicle|车/,
    tree: /tree|forest|树/,
    cloud: /cloud|云/,
    mountain: /mountain|hill|山/,
    river: /river|water|wave|sea|河|海|水/,
    person: /person|people|human|人物|人/,
    bird: /bird|鸟/,
    house: /house|home|房/,
    moon: /moon|月/,
    sun: /sun|太阳/,
    star: /star|星/,
    cat: /cat|猫/,
  };
  return aliases[objectType] ? aliases[objectType].test(text) : false;
}

function uniqueGroupIds(shapes) {
  return [...new Set(shapes.map((shape) => shape.groupId))];
}

function addObjectToPlan(plan, type, prompt) {
  const shapes = createShapeGroup(type, prompt);
  plan.shapes.push(...shapes);
  return shapes[0] || null;
}

function removeObjectFromPlan(plan, type, direction) {
  const groupId = findTargetGroupId(plan, type, direction);
  if (!groupId) return null;

  const removed = plan.shapes.find((shape) => shape.groupId === groupId) || null;
  plan.shapes = plan.shapes.filter((shape) => shape.groupId !== groupId);
  return removed;
}

function moveGroup(plan, type, direction) {
  const groupId = findTargetGroupId(plan, type, direction);
  if (!groupId) return null;

  const delta = { left: [-40, 0], right: [40, 0], up: [0, -30], down: [0, 30] }[direction];
  if (!delta) return null;

  plan.shapes = plan.shapes.map((shape) => (shape.groupId === groupId ? translateShape(shape, delta[0], delta[1]) : shape));
  return groupId;
}

function scaleGroup(plan, type, amount) {
  const groupId = findTargetGroupId(plan, type);
  if (!groupId) return null;

  const shapes = plan.shapes.filter((shape) => shape.groupId === groupId);
  const bounds = getGroupBounds(shapes);
  const factor = clampNumber(1 + amount, 0.55, 2.4, 1);

  plan.shapes = plan.shapes.map((shape) => (shape.groupId === groupId ? scaleShape(shape, factor, bounds.cx, bounds.cy) : shape));
  return groupId;
}

function shiftPlanColors(plan, target, amount, colorName) {
  const hex = colorName && COLOR_HEX[colorName] ? COLOR_HEX[colorName] : null;
  const background = normalizeBackground(plan.background, BASE_BACKGROUND);

  if (background.type === "linear-gradient") {
    const nextStops = background.stops.map((stop, index) => {
      if (target === "ground" && index < background.stops.length - 1) return stop;
      if (target === "sky" && index === background.stops.length - 1) return stop;
      return { ...stop, color: hex ? mixColor(stop.color, hex, 0.35) : shiftBrightness(stop.color, amount * 0.16) };
    });
    plan.background = { ...background, stops: nextStops };
  } else if (background.type === "solid") {
    plan.background = { ...background, color: hex ? mixColor(background.color, hex, 0.35) : shiftBrightness(background.color, amount * 0.16) };
  }

  if (target === "all" && hex) {
    plan.shapes = plan.shapes.map((shape) => ({
      ...shape,
      fill: shape.fill ? mixColor(shape.fill, hex, 0.18) : shape.fill,
      stroke: shape.stroke ? mixColor(shape.stroke, hex, 0.18) : shape.stroke,
    }));
  }
}

function anchorGroupToBounds(shapes, bounds, groupId, kind) {
  const localBounds = getGroupBounds(shapes);
  const dx = bounds.cx - localBounds.cx;
  const dy = bounds.cy - localBounds.cy;
  return shapes.map((shape, index) => {
    const translated = translateShape(shape, dx, dy);
    return {
      ...translated,
      id: `${groupId}-patched-${index}`,
      groupId,
      kind,
      label: translated.label || typeLabel(kind),
    };
  });
}

async function applyOperation(state, parsed, options = {}) {
  const mode = options.mode === "ai-image" ? "ai-image" : "ai-draw";

  if (parsed.intent === "generate") {
    saveHistory(state);
    return applyGenerate(state, parsed.prompt, mode);
  }

  state.preferences.generationMode = mode;

  if (parsed.intent === "reset") {
    resetState(state);
    return { changed: true, message: "已清空当前作品，可以重新开始创作。" };
  }

  if (parsed.intent === "undo") return undoState(state);
  if (parsed.intent === "redo") return redoState(state);

  if (parsed.intent === "help") {
    return {
      changed: false,
      message: "你可以说：生成一幅海边日落、加一棵树、删除左边的人物、只重画右边那栋楼、把天空调蓝一点、撤销、重做或重新开始。",
    };
  }

  const plan = ensureDrawingPlan(state);
  state.scene.renderMode = "ai-draw";
  state.scene.generatedImage = null;

  if (parsed.intent === "redraw-part") {
    saveHistory(state);
    const result = await applyPartialRedraw(state, parsed);
    if (result.changed === false) state.history.pop();
    return result;
  }

  if (parsed.intent === "add") {
    saveHistory(state);
    const added = addObjectToPlan(plan, parsed.objectType, parsed.prompt);
    if (!added) {
      state.history.pop();
      return { changed: false, message: "我还不知道该怎么把这个对象画到画布上。" };
    }
    state.updatedAt = Date.now();
    return { changed: true, message: `已在画布中加入 ${typeLabel(parsed.objectType)}。` };
  }

  if (parsed.intent === "remove") {
    saveHistory(state);
    const removed = removeObjectFromPlan(plan, parsed.objectType, parsed.direction);
    if (!removed) {
      state.history.pop();
      return { changed: false, message: "没有找到可以删除的对应元素。" };
    }
    state.updatedAt = Date.now();
    return { changed: true, message: `已删除 ${removed.label || typeLabel(parsed.objectType)}。` };
  }

  if (parsed.intent === "adjust-color") {
    saveHistory(state);
    shiftPlanColors(plan, parsed.target || "all", parsed.amount || 1, parsed.color);
    state.updatedAt = Date.now();
    return {
      changed: true,
      message: parsed.color ? "已按你的要求调整画面颜色。" : parsed.amount > 0 ? "已把画面调亮一些。" : "已把画面调暗一些。",
    };
  }

  if (parsed.intent === "scale-object") {
    saveHistory(state);
    const scaled = scaleGroup(plan, parsed.objectType, parsed.amount || 0.2);
    if (!scaled) {
      state.history.pop();
      return { changed: false, message: "我没有找到要调整大小的对象。" };
    }
    state.updatedAt = Date.now();
    return { changed: true, message: `已调整 ${typeLabel(parsed.objectType)} 的大小。` };
  }

  if (parsed.intent === "move-object") {
    saveHistory(state);
    const moved = moveGroup(plan, parsed.objectType, parsed.direction);
    if (!moved) {
      state.history.pop();
      return { changed: false, message: "我没有找到要移动的对象。" };
    }
    state.updatedAt = Date.now();
    return { changed: true, message: `已移动 ${typeLabel(parsed.objectType)}。` };
  }

  return {
    changed: false,
    message: "我收到了这条指令，但当前版本还不能完整执行。可以先试试生成场景、局部重绘、加元素、删元素、调色、撤销或重做。",
  };
}

function typeLabel(type) {
  const map = {
    tree: "树",
    house: "房子",
    mountain: "山",
    cloud: "云",
    sun: "太阳",
    moon: "月亮",
    bird: "鸟",
    river: "水面",
    person: "人物",
    cat: "猫",
    car: "汽车",
    building: "建筑",
    star: "星星",
    sky: "天空",
    ground: "地面",
  };
  return map[type] || "元素";
}

function addSun(shapes, options) {
  const groupId = generateId("sun");
  shapes.push({ id: `${groupId}-core`, groupId, kind: "sun", label: "太阳", type: "circle", x: options.x, y: options.y, r: options.r, fill: options.color, shadowColor: "rgba(255,210,125,0.55)", shadowBlur: 18 });
  for (let index = 0; index < 8; index += 1) {
    const angle = (Math.PI * 2 * index) / 8;
    shapes.push({
      id: `${groupId}-ray-${index}`,
      groupId,
      kind: "sun",
      label: "太阳光线",
      type: "line",
      x1: options.x + Math.cos(angle) * (options.r + 8),
      y1: options.y + Math.sin(angle) * (options.r + 8),
      x2: options.x + Math.cos(angle) * (options.r + 24),
      y2: options.y + Math.sin(angle) * (options.r + 24),
      stroke: options.color,
      strokeWidth: 3,
      opacity: 0.8,
    });
  }
}

function addMoon(shapes, options) {
  const groupId = generateId("moon");
  shapes.push({ id: `${groupId}-base`, groupId, kind: "moon", label: "月亮", type: "circle", x: options.x, y: options.y, r: options.r, fill: options.color });
  shapes.push({ id: `${groupId}-cut`, groupId, kind: "moon", label: "月亮阴影", type: "circle", x: options.x + options.r * 0.35, y: options.y - options.r * 0.15, r: options.r * 0.92, fill: options.cutoutColor, opacity: 0.9 });
}

function addCloud(shapes, options) {
  const groupId = generateId("cloud");
  shapes.push(
    { id: `${groupId}-left`, groupId, kind: "cloud", label: "云朵", type: "circle", x: options.x - 22 * options.scale, y: options.y, r: 20 * options.scale, fill: options.color },
    { id: `${groupId}-mid`, groupId, kind: "cloud", label: "云朵", type: "circle", x: options.x + 4 * options.scale, y: options.y - 10 * options.scale, r: 26 * options.scale, fill: options.color },
    { id: `${groupId}-right`, groupId, kind: "cloud", label: "云朵", type: "circle", x: options.x + 32 * options.scale, y: options.y + 2 * options.scale, r: 19 * options.scale, fill: options.color },
    { id: `${groupId}-base`, groupId, kind: "cloud", label: "云朵底座", type: "rect", x: options.x - 38 * options.scale, y: options.y - 2 * options.scale, w: 78 * options.scale, h: 26 * options.scale, radius: 13 * options.scale, fill: options.color },
  );
}

function addMountain(shapes, options) {
  const groupId = generateId("mountain");
  shapes.push({ id: `${groupId}-body`, groupId, kind: "mountain", label: "山体", type: "polygon", points: [[options.x, options.y], [options.x + options.width / 2, options.y - options.height], [options.x + options.width, options.y]], fill: options.fill });
  shapes.push({ id: `${groupId}-snow`, groupId, kind: "mountain", label: "雪顶", type: "polygon", points: [[options.x + options.width * 0.4, options.y - options.height * 0.36], [options.x + options.width / 2, options.y - options.height], [options.x + options.width * 0.6, options.y - options.height * 0.36]], fill: options.snow, opacity: 0.72 });
}

function addTree(shapes, options) {
  const groupId = generateId("tree");
  const trunkColor = options.trunkColor || "#6b4f33";
  shapes.push(
    { id: `${groupId}-trunk`, groupId, kind: "tree", label: "树干", type: "rect", x: options.x - 8 * options.scale, y: options.y - 44 * options.scale, w: 16 * options.scale, h: 52 * options.scale, fill: trunkColor },
    { id: `${groupId}-leaf-1`, groupId, kind: "tree", label: "树冠", type: "polygon", points: [[options.x, options.y - 114 * options.scale], [options.x - 34 * options.scale, options.y - 28 * options.scale], [options.x + 34 * options.scale, options.y - 28 * options.scale]], fill: options.foliage },
    { id: `${groupId}-leaf-2`, groupId, kind: "tree", label: "树冠", type: "polygon", points: [[options.x, options.y - 84 * options.scale], [options.x - 28 * options.scale, options.y - 4 * options.scale], [options.x + 28 * options.scale, options.y - 4 * options.scale]], fill: mixColor(options.foliage, "#ffffff", 0.1) },
  );
}

function addRiver(shapes, options) {
  const groupId = generateId("river");
  shapes.push({ id: `${groupId}-body`, groupId, kind: "river", label: "河流", type: "polygon", points: [[0, options.yTop + 30], [150, options.yTop - 5], [310, options.yTop + 18], [520, options.yTop - 10], [800, options.yTop + 24], [800, 600], [0, 600]], fill: options.fill, opacity: 0.82 });
  shapes.push({ id: `${groupId}-highlight`, groupId, kind: "river", label: "河流高光", type: "polyline", points: [[20, options.yTop + 34], [148, options.yTop + 8], [320, options.yTop + 28], [490, options.yTop + 6], [690, options.yTop + 24]], stroke: options.highlight, strokeWidth: 5, opacity: 0.6 });
}

function addPerson(shapes, options) {
  const groupId = generateId("person");
  shapes.push(
    { id: `${groupId}-head`, groupId, kind: "person", label: "人物头部", type: "circle", x: options.x, y: options.y - 38 * options.scale, r: 12 * options.scale, fill: options.color },
    { id: `${groupId}-body`, groupId, kind: "person", label: "人物身体", type: "rect", x: options.x - 8 * options.scale, y: options.y - 24 * options.scale, w: 16 * options.scale, h: 46 * options.scale, fill: options.color },
    { id: `${groupId}-leg-left`, groupId, kind: "person", label: "人物左腿", type: "line", x1: options.x - 4 * options.scale, y1: options.y + 20 * options.scale, x2: options.x - 12 * options.scale, y2: options.y + 58 * options.scale, stroke: options.color, strokeWidth: 5 },
    { id: `${groupId}-leg-right`, groupId, kind: "person", label: "人物右腿", type: "line", x1: options.x + 4 * options.scale, y1: options.y + 20 * options.scale, x2: options.x + 13 * options.scale, y2: options.y + 58 * options.scale, stroke: options.color, strokeWidth: 5 },
  );
}

function addCat(shapes, options) {
  const groupId = generateId("cat");
  shapes.push(
    { id: `${groupId}-body`, groupId, kind: "cat", label: "猫身体", type: "ellipse", x: options.x, y: options.y, rx: 22 * options.scale, ry: 17 * options.scale, fill: options.color },
    { id: `${groupId}-head`, groupId, kind: "cat", label: "猫头部", type: "circle", x: options.x, y: options.y - 18 * options.scale, r: 14 * options.scale, fill: options.color },
    { id: `${groupId}-ear-left`, groupId, kind: "cat", label: "左耳", type: "polygon", points: [[options.x - 11 * options.scale, options.y - 26 * options.scale], [options.x - 19 * options.scale, options.y - 42 * options.scale], [options.x - 2 * options.scale, options.y - 30 * options.scale]], fill: options.color },
    { id: `${groupId}-ear-right`, groupId, kind: "cat", label: "右耳", type: "polygon", points: [[options.x + 11 * options.scale, options.y - 26 * options.scale], [options.x + 19 * options.scale, options.y - 42 * options.scale], [options.x + 2 * options.scale, options.y - 30 * options.scale]], fill: options.color },
  );
}

function addCar(shapes, options) {
  const groupId = generateId("car");
  shapes.push(
    { id: `${groupId}-body`, groupId, kind: "car", label: "车身", type: "rect", x: options.x - 44 * options.scale, y: options.y - 20 * options.scale, w: 88 * options.scale, h: 24 * options.scale, radius: 8 * options.scale, fill: options.color, shadowColor: "rgba(0,0,0,0.25)", shadowBlur: 12 },
    { id: `${groupId}-roof`, groupId, kind: "car", label: "车顶", type: "polygon", points: [[options.x - 20 * options.scale, options.y - 20 * options.scale], [options.x + 8 * options.scale, options.y - 38 * options.scale], [options.x + 30 * options.scale, options.y - 38 * options.scale], [options.x + 40 * options.scale, options.y - 20 * options.scale]], fill: options.color },
    { id: `${groupId}-wheel-left`, groupId, kind: "car", label: "左轮", type: "circle", x: options.x - 22 * options.scale, y: options.y + 8 * options.scale, r: 9 * options.scale, fill: "#111827" },
    { id: `${groupId}-wheel-right`, groupId, kind: "car", label: "右轮", type: "circle", x: options.x + 22 * options.scale, y: options.y + 8 * options.scale, r: 9 * options.scale, fill: "#111827" },
  );
}

function addBuilding(shapes, options) {
  const groupId = generateId("building");
  shapes.push({ id: `${groupId}-body`, groupId, kind: "building", label: "建筑主体", type: "rect", x: options.x, y: options.y, w: options.width, h: options.height, fill: options.fill });
  const windowColor = options.neon ? "#ffd7a8" : "rgba(255, 232, 163, 0.72)";
  const accentColor = options.neon ? "#8ff7ff" : windowColor;
  const rows = Math.max(3, Math.floor(options.height / 42));
  const cols = Math.max(2, Math.floor(options.width / 28));
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      shapes.push({
        id: `${groupId}-window-${row}-${col}`,
        groupId,
        kind: "building",
        label: "窗户",
        type: "rect",
        x: options.x + 12 + col * 24,
        y: options.y + 14 + row * 28,
        w: 11,
        h: 14,
        fill: (row + col) % 3 === 0 ? accentColor : windowColor,
        opacity: options.neon ? 0.9 : 0.75,
      });
    }
  }
}

function addHouse(shapes, options) {
  const groupId = generateId("house");
  shapes.push(
    { id: `${groupId}-wall`, groupId, kind: "house", label: "房屋墙体", type: "rect", x: options.x - 48 * options.scale, y: options.y - 42 * options.scale, w: 96 * options.scale, h: 64 * options.scale, fill: options.wall },
    { id: `${groupId}-roof`, groupId, kind: "house", label: "房顶", type: "polygon", points: [[options.x - 58 * options.scale, options.y - 42 * options.scale], [options.x, options.y - 88 * options.scale], [options.x + 58 * options.scale, options.y - 42 * options.scale]], fill: options.roof },
    { id: `${groupId}-window`, groupId, kind: "house", label: "窗户", type: "rect", x: options.x - 12 * options.scale, y: options.y - 8 * options.scale, w: 24 * options.scale, h: 24 * options.scale, fill: "#ffe7b2" },
  );
}

function addStars(shapes, count, color, anchor) {
  for (let index = 0; index < count; index += 1) {
    const groupId = generateId("star");
    const x = anchor ? anchor.x + index * 10 : 50 + ((index * 67) % 700);
    const y = anchor ? anchor.y + index * 8 : 50 + ((index * 37) % 180);
    shapes.push({ id: `${groupId}-dot`, groupId, kind: "star", label: "星星", type: "circle", x, y, r: anchor ? 4 : 3 + (index % 2), fill: color, opacity: 0.9 });
  }
}

function addBird(shapes, options) {
  const groupId = generateId("bird");
  shapes.push({
    id: `${groupId}-line`,
    groupId,
    kind: "bird",
    label: "鸟",
    type: "polyline",
    points: [[options.x - 14 * options.scale, options.y], [options.x - 2 * options.scale, options.y - 8 * options.scale], [options.x + 10 * options.scale, options.y], [options.x + 22 * options.scale, options.y - 8 * options.scale], [options.x + 34 * options.scale, options.y]],
    stroke: options.color,
    strokeWidth: 2.5,
  });
}

function addWaveBand(shapes, options) {
  const groupId = generateId("wave-band");
  shapes.push({ id: `${groupId}-body`, groupId, kind: "river", label: "海面", type: "rect", x: 0, y: options.y, w: CANVAS_WIDTH, h: options.height, fill: options.color, opacity: 0.88 });
}

function addWaveLine(shapes, options) {
  const groupId = generateId("wave-line");
  shapes.push({
    id: `${groupId}-line`,
    groupId,
    kind: "river",
    label: "浪线",
    type: "polyline",
    points: [[0, options.y], [110, options.y - 12], [210, options.y + 8], [345, options.y - 10], [470, options.y + 10], [615, options.y - 12], [800, options.y + 6]],
    stroke: options.color,
    strokeWidth: 4,
  });
}

function addGroundReflection(shapes, options) {
  const groupId = generateId("reflection");
  shapes.push({ id: `${groupId}-base`, groupId, kind: "reflection", label: "地面反光", type: "rect", x: 0, y: options.y, w: CANVAS_WIDTH, h: CANVAS_HEIGHT - options.y, fill: options.color });
}

function addSign(shapes, options) {
  const groupId = generateId("sign");
  shapes.push(
    { id: `${groupId}-panel`, groupId, kind: "building", label: "招牌底板", type: "rect", x: options.x, y: options.y, w: 64, h: 28, radius: 6, fill: "rgba(10,18,32,0.62)", stroke: options.color, strokeWidth: 2 },
    { id: `${groupId}-text`, groupId, kind: "building", label: "招牌文字", type: "text", x: options.x + 12, y: options.y + 20, text: options.text, fontSize: 15, fontWeight: 700, fill: options.color },
  );
}

function addRain(shapes) {
  for (let index = 0; index < 34; index += 1) {
    const groupId = generateId("rain");
    const x = 20 + index * 23;
    const y = 100 + (index % 6) * 24;
    shapes.push({ id: `${groupId}-line`, groupId, kind: "rain", label: "雨线", type: "line", x1: x, y1: y, x2: x - 16, y2: y + 56, stroke: "rgba(202,225,255,0.45)", strokeWidth: 1.3 });
  }
}

function addSnow(shapes) {
  for (let index = 0; index < 24; index += 1) {
    const groupId = generateId("snow");
    const x = 40 + index * 30;
    const y = 70 + (index % 5) * 78;
    shapes.push({ id: `${groupId}-flake`, groupId, kind: "star", label: "雪花", type: "circle", x, y, r: 3, fill: "#f3f8ff", opacity: 0.92 });
  }
}

function addFog(shapes) {
  const groupId = generateId("fog");
  shapes.push(
    { id: `${groupId}-band-1`, groupId, kind: "fog", label: "雾层", type: "rect", x: 0, y: 250, w: CANVAS_WIDTH, h: 72, fill: "rgba(255,255,255,0.1)" },
    { id: `${groupId}-band-2`, groupId, kind: "fog", label: "雾层", type: "rect", x: 0, y: 340, w: CANVAS_WIDTH, h: 86, fill: "rgba(255,255,255,0.08)" },
  );
}

function translateShape(shape, dx, dy) {
  const next = clone(shape);
  if (next.type === "rect" || next.type === "circle" || next.type === "ellipse" || next.type === "text") {
    next.x += dx;
    next.y += dy;
  } else if (next.type === "line") {
    next.x1 += dx;
    next.y1 += dy;
    next.x2 += dx;
    next.y2 += dy;
  } else if (next.type === "polyline" || next.type === "polygon") {
    next.points = next.points.map(([x, y]) => [x + dx, y + dy]);
  }
  return next;
}

function scaleShape(shape, factor, cx, cy) {
  const next = clone(shape);
  if (next.type === "rect") {
    next.x = cx + (next.x - cx) * factor;
    next.y = cy + (next.y - cy) * factor;
    next.w *= factor;
    next.h *= factor;
    next.radius *= factor;
  } else if (next.type === "circle") {
    next.x = cx + (next.x - cx) * factor;
    next.y = cy + (next.y - cy) * factor;
    next.r *= factor;
  } else if (next.type === "ellipse") {
    next.x = cx + (next.x - cx) * factor;
    next.y = cy + (next.y - cy) * factor;
    next.rx *= factor;
    next.ry *= factor;
  } else if (next.type === "line") {
    next.x1 = cx + (next.x1 - cx) * factor;
    next.y1 = cy + (next.y1 - cy) * factor;
    next.x2 = cx + (next.x2 - cx) * factor;
    next.y2 = cy + (next.y2 - cy) * factor;
  } else if (next.type === "polyline" || next.type === "polygon") {
    next.points = next.points.map(([x, y]) => [cx + (x - cx) * factor, cy + (y - cy) * factor]);
  } else if (next.type === "text") {
    next.x = cx + (next.x - cx) * factor;
    next.y = cy + (next.y - cy) * factor;
    next.fontSize *= factor;
  }
  return next;
}

function getGroupBounds(shapes) {
  const xs = [];
  const ys = [];
  shapes.forEach((shape) => {
    if (shape.type === "rect") {
      xs.push(shape.x, shape.x + shape.w);
      ys.push(shape.y, shape.y + shape.h);
    } else if (shape.type === "circle") {
      xs.push(shape.x - shape.r, shape.x + shape.r);
      ys.push(shape.y - shape.r, shape.y + shape.r);
    } else if (shape.type === "ellipse") {
      xs.push(shape.x - shape.rx, shape.x + shape.rx);
      ys.push(shape.y - shape.ry, shape.y + shape.ry);
    } else if (shape.type === "line") {
      xs.push(shape.x1, shape.x2);
      ys.push(shape.y1, shape.y2);
    } else if (shape.type === "polyline" || shape.type === "polygon") {
      shape.points.forEach(([x, y]) => {
        xs.push(x);
        ys.push(y);
      });
    } else if (shape.type === "text") {
      xs.push(shape.x);
      ys.push(shape.y);
    }
  });
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}

function numberOr(value, fallback) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function clampNumber(value, min, max, fallback = min) {
  const numeric = numberOr(value, fallback);
  return Math.min(max, Math.max(min, numeric));
}

function shiftBrightness(hex, amount) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  return rgbToHex({
    r: clampColor(rgb.r + 255 * amount),
    g: clampColor(rgb.g + 255 * amount),
    b: clampColor(rgb.b + 255 * amount),
  });
}

function mixColor(colorA, colorB, ratio) {
  const a = hexToRgb(colorA);
  const b = hexToRgb(colorB);
  if (!a || !b) return colorA;
  const mix = clampNumber(ratio, 0, 1, 0.5);
  return rgbToHex({
    r: clampColor(a.r + (b.r - a.r) * mix),
    g: clampColor(a.g + (b.g - a.g) * mix),
    b: clampColor(a.b + (b.b - a.b) * mix),
  });
}

function hexToRgb(value) {
  const match = String(value || "").trim().match(/^#?([0-9a-f]{6})$/i);
  if (!match) return null;
  const hex = match[1];
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  };
}

function rgbToHex(rgb) {
  const toHex = (value) => clampColor(value).toString(16).padStart(2, "0");
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

function clampColor(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

module.exports = {
  createBaseState,
  applyOperation,
};
