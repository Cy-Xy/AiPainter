const crypto = require("node:crypto");

const BASE_BACKGROUND = {
  skyTop: "#183a6b",
  skyBottom: "#f0c988",
  ground: "#2f4f3f",
  accent: "#f7e7b4",
};

const THEME_PALETTES = {
  forest: {
    skyTop: "#385170",
    skyBottom: "#f6c177",
    ground: "#355c3d",
    accent: "#c7f0bd",
  },
  beach: {
    skyTop: "#3a7bd5",
    skyBottom: "#ffd194",
    ground: "#f2d398",
    accent: "#6ec6ff",
  },
  city: {
    skyTop: "#243b55",
    skyBottom: "#f6b965",
    ground: "#323949",
    accent: "#68d9ff",
  },
  mountain: {
    skyTop: "#4b6cb7",
    skyBottom: "#d9a7c7",
    ground: "#586f7c",
    accent: "#f2f7ff",
  },
  space: {
    skyTop: "#060b27",
    skyBottom: "#16213e",
    ground: "#261447",
    accent: "#a6b1ff",
  },
  cyberpunk: {
    skyTop: "#180b36",
    skyBottom: "#ff7aa2",
    ground: "#1d2033",
    accent: "#00f5d4",
  },
  watercolor: {
    skyTop: "#7aa7d8",
    skyBottom: "#f7d6bf",
    ground: "#88b48b",
    accent: "#fff4d6",
  },
};

const OBJECT_STYLES = {
  tree: { width: 28, height: 90, color: "#244d2c" },
  house: { width: 100, height: 82, color: "#d98c52" },
  mountain: { width: 180, height: 170, color: "#6c7f92" },
  cloud: { width: 90, height: 40, color: "#f7f8fb" },
  sun: { width: 60, height: 60, color: "#ffd34d" },
  moon: { width: 56, height: 56, color: "#eef3ff" },
  bird: { width: 24, height: 18, color: "#1a1a1a" },
  river: { width: 240, height: 70, color: "#68b7ff" },
  person: { width: 42, height: 96, color: "#39424e" },
  cat: { width: 40, height: 52, color: "#f4f0e8" },
  car: { width: 92, height: 42, color: "#ff5a5f" },
  building: { width: 110, height: 180, color: "#4d566a" },
  star: { width: 12, height: 12, color: "#fff7cc" },
};

function createBaseState() {
  return {
    scene: {
      title: "未命名作品",
      theme: "custom",
      style: "illustration",
      timeOfDay: "sunset",
      weather: "clear",
      prompt: "",
      background: { ...BASE_BACKGROUND },
      objects: [],
      narration: "准备好了，请直接说出你想画什么。",
    },
    history: [],
    future: [],
    updatedAt: Date.now(),
  };
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

function saveHistory(state) {
  state.history.push(cloneState(state.scene));
  if (state.history.length > 20) {
    state.history.shift();
  }
  state.future = [];
}

function undoState(state) {
  if (state.history.length === 0) {
    return { changed: false, message: "已经没有可撤销的操作了。" };
  }

  state.future.push(cloneState(state.scene));
  state.scene = state.history.pop();
  state.updatedAt = Date.now();
  return { changed: true, message: "已撤销上一步。" };
}

function redoState(state) {
  if (state.future.length === 0) {
    return { changed: false, message: "已经没有可恢复的操作了。" };
  }

  state.history.push(cloneState(state.scene));
  state.scene = state.future.pop();
  state.updatedAt = Date.now();
  return { changed: true, message: "已恢复刚才的修改。" };
}

function resetState(state) {
  const fresh = createBaseState();
  state.scene = fresh.scene;
  state.history = [];
  state.future = [];
  state.updatedAt = Date.now();
}

function generateId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
}

function pickTheme(prompt) {
  if (/赛博|未来|霓虹|科技/i.test(prompt)) return "cyberpunk";
  if (/森林|树|草地/i.test(prompt)) return "forest";
  if (/海边|大海|沙滩/i.test(prompt)) return "beach";
  if (/城市|楼|街道/i.test(prompt)) return "city";
  if (/山|雪山|高峰/i.test(prompt)) return "mountain";
  if (/宇宙|星空|太空/i.test(prompt)) return "space";
  if (/水彩/i.test(prompt)) return "watercolor";
  return "forest";
}

function pickTimeOfDay(prompt) {
  if (/夜|夜景|晚上/i.test(prompt)) return "night";
  if (/黄昏|日落|傍晚/i.test(prompt)) return "sunset";
  if (/清晨|早晨/i.test(prompt)) return "morning";
  return "day";
}

function pickWeather(prompt) {
  if (/雨|下雨/i.test(prompt)) return "rainy";
  if (/雪/i.test(prompt)) return "snowy";
  if (/雾/i.test(prompt)) return "foggy";
  return "clear";
}

function pickStyle(prompt) {
  if (/写实/i.test(prompt)) return "realistic";
  if (/二次元|动漫/i.test(prompt)) return "anime";
  if (/油画/i.test(prompt)) return "oil";
  if (/水彩/i.test(prompt)) return "watercolor";
  if (/海报|电影感/i.test(prompt)) return "poster";
  return "illustration";
}

function buildSceneObjects(theme, timeOfDay, weather) {
  const objects = [];

  if (theme === "forest") {
    objects.push(makeObject("mountain", "远山", 420, 260, 1.1));
    objects.push(makeObject("river", "小河", 310, 500, 1));
    objects.push(makeObject("tree", "松树", 130, 420, 1.25));
    objects.push(makeObject("tree", "松树", 620, 430, 1.4));
    objects.push(makeObject("person", "旅行者", 400, 510, 1));
  } else if (theme === "beach") {
    objects.push(makeObject("sun", "太阳", 660, 100, 1));
    objects.push(makeObject("cloud", "云朵", 180, 120, 1));
    objects.push(makeObject("river", "海浪", 400, 490, 1.7, "#56c6ff"));
    objects.push(makeObject("person", "海边人物", 300, 500, 1.05));
    objects.push(makeObject("tree", "椰树", 110, 390, 1.2));
  } else if (theme === "city") {
    objects.push(makeObject("building", "高楼", 160, 310, 1.2));
    objects.push(makeObject("building", "高楼", 320, 280, 1.5));
    objects.push(makeObject("building", "高楼", 540, 300, 1.4));
    objects.push(makeObject("car", "汽车", 240, 530, 1));
    objects.push(makeObject("person", "行人", 470, 520, 0.95));
  } else if (theme === "mountain") {
    objects.push(makeObject("mountain", "主峰", 400, 260, 1.6));
    objects.push(makeObject("mountain", "山脉", 180, 310, 1.1));
    objects.push(makeObject("river", "溪流", 460, 520, 1.15));
    objects.push(makeObject("tree", "树木", 150, 470, 0.95));
  } else if (theme === "space") {
    for (let index = 0; index < 18; index += 1) {
      objects.push(makeObject("star", "星星", 80 + index * 38, 70 + (index % 4) * 28, 1));
    }
    objects.push(makeObject("moon", "月球", 620, 160, 1.8));
    objects.push(makeObject("mountain", "外星山体", 400, 410, 1.5, "#5b4b8a"));
  } else if (theme === "cyberpunk") {
    objects.push(makeObject("building", "霓虹大楼", 170, 280, 1.3, "#363b63"));
    objects.push(makeObject("building", "霓虹大楼", 360, 250, 1.6, "#272b47"));
    objects.push(makeObject("building", "霓虹大楼", 580, 290, 1.35, "#393f73"));
    objects.push(makeObject("car", "悬浮车", 320, 520, 1.15, "#00f5d4"));
    objects.push(makeObject("person", "街头人物", 510, 520, 0.95, "#f3a6ff"));
  } else {
    objects.push(makeObject("tree", "树", 160, 430, 1.2));
    objects.push(makeObject("house", "小屋", 420, 470, 1));
    objects.push(makeObject("cloud", "云", 190, 120, 1));
  }

  if (timeOfDay === "night") {
    objects.push(makeObject("moon", "月亮", 660, 100, 1));
    for (let index = 0; index < 10; index += 1) {
      objects.push(makeObject("star", "星星", 90 + index * 60, 70 + (index % 3) * 18, 1));
    }
  } else if (timeOfDay !== "night") {
    objects.push(makeObject("sun", "太阳", 650, 110, 1));
  }

  if (weather === "rainy") {
    objects.push(makeObject("cloud", "乌云", 160, 120, 1.2, "#ced4ea"));
    objects.push(makeObject("cloud", "乌云", 470, 150, 1.25, "#c3c9dd"));
  } else if (weather === "snowy") {
    for (let index = 0; index < 24; index += 1) {
      objects.push(makeObject("star", "雪花", 60 + index * 30, 80 + (index % 5) * 70, 0.9, "#f3f8ff"));
    }
  }

  return objects;
}

function makeObject(type, label, x, y, scale, color) {
  const base = OBJECT_STYLES[type] || { width: 60, height: 60, color: "#ffffff" };
  return {
    id: generateId(type),
    type,
    label,
    x,
    y,
    scale,
    color: color || base.color,
    width: base.width,
    height: base.height,
  };
}

function applyPromptScene(state, prompt) {
  const theme = pickTheme(prompt);
  const timeOfDay = pickTimeOfDay(prompt);
  const weather = pickWeather(prompt);
  const style = pickStyle(prompt);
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
  }

  state.scene = {
    title: buildSceneTitle(theme, timeOfDay, style),
    theme,
    style,
    timeOfDay,
    weather,
    prompt,
    background: palette,
    objects: buildSceneObjects(theme, timeOfDay, weather),
    narration: `已根据你的描述生成一幅${themeLabel(theme)}场景。`,
  };

  state.updatedAt = Date.now();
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
  const timeMap = {
    night: "夜景",
    sunset: "黄昏",
    morning: "清晨",
    day: "日景",
  };
  const styleMap = {
    realistic: "写实",
    anime: "动漫",
    oil: "油画",
    watercolor: "水彩",
    poster: "海报",
    illustration: "",
  };
  const styleText = styleMap[style] ? `${styleMap[style]} ` : "";
  return `${styleText}${themeLabel(theme)}${timeMap[timeOfDay] || "场景"}`.trim();
}

function findObjectType(text) {
  const entries = [
    ["tree", /树|松树|椰树/],
    ["house", /房子|小屋|屋子/],
    ["mountain", /山|雪山|高山/],
    ["cloud", /云/],
    ["sun", /太阳/],
    ["moon", /月亮|月球/],
    ["bird", /鸟/],
    ["river", /河|水|溪流|海浪/],
    ["person", /人|人物|主角|女孩|男孩/],
    ["cat", /猫/],
    ["car", /车|汽车|悬浮车/],
    ["building", /楼|建筑|大楼/],
    ["star", /星|星星|雪花/],
  ];

  const match = entries.find((entry) => entry[1].test(text));
  return match ? match[0] : null;
}

function findPosition(text) {
  if (/左上/.test(text)) return { x: 180, y: 160 };
  if (/右上/.test(text)) return { x: 620, y: 160 };
  if (/左下/.test(text)) return { x: 180, y: 500 };
  if (/右下/.test(text)) return { x: 620, y: 500 };
  if (/左边|左侧/.test(text)) return { x: 180, y: 440 };
  if (/右边|右侧/.test(text)) return { x: 620, y: 440 };
  if (/中间|中央/.test(text)) return { x: 400, y: 420 };
  if (/天空|上方/.test(text)) return { x: 420, y: 140 };
  return { x: 420, y: 430 };
}

function findColor(text) {
  const colors = [
    ["#5aa9ff", /蓝/],
    ["#ff7b7b", /红/],
    ["#ffd166", /黄|金/],
    ["#ffffff", /白/],
    ["#22c55e", /绿/],
    ["#f472b6", /粉/],
    ["#a78bfa", /紫/],
    ["#111827", /黑/],
    ["#fb923c", /橙/],
  ];
  const match = colors.find((entry) => entry[1].test(text));
  return match ? match[0] : null;
}

function addObject(state, type, text) {
  const position = findPosition(text);
  const scale = /大一点|大一些|更大/.test(text) ? 1.35 : /小一点|小一些|更小/.test(text) ? 0.8 : 1;
  const color = findColor(text) || undefined;
  const label = `${typeLabel(type)}`;
  const object = makeObject(type, label, position.x, position.y, scale, color);
  state.scene.objects.push(object);
  state.updatedAt = Date.now();
  return object;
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
  };
  return map[type] || "元素";
}

function removeObject(state, type, text) {
  const objects = state.scene.objects;
  if (objects.length === 0) return null;

  if (type) {
    const index = [...objects].reverse().findIndex((item) => item.type === type);
    if (index >= 0) {
      const actualIndex = objects.length - 1 - index;
      return objects.splice(actualIndex, 1)[0];
    }
  }

  if (/左/.test(text)) {
    const leftmost = objects.reduce((best, item, index) => (best === null || item.x < objects[best].x ? index : best), null);
    return leftmost === null ? null : objects.splice(leftmost, 1)[0];
  }

  return objects.pop();
}

function shiftSceneColor(state, target, amount) {
  shiftSceneColorWithTone(state, target, amount, null);
}

function shiftSceneColorWithTone(state, target, amount, color) {
  const background = state.scene.background;
  const palette = colorPalette(color, amount);

  if (target === "sky") {
    background.skyTop = palette.skyTop;
    background.skyBottom = palette.skyBottom;
  } else if (target === "ground") {
    background.ground = palette.ground;
  } else {
    background.skyTop = palette.skyTop;
    background.skyBottom = palette.skyBottom;
    background.ground = palette.ground;
    background.accent = palette.accent;
  }
  state.updatedAt = Date.now();
}

function colorPalette(color, amount) {
  const palettes = {
    blue: {
      skyTop: "#3a6cf4",
      skyBottom: "#8cc7ff",
      ground: amount > 0 ? "#3d6d59" : "#274237",
      accent: "#d6ebff",
    },
    red: {
      skyTop: "#9f3351",
      skyBottom: "#ffb199",
      ground: "#5b4333",
      accent: "#ffe0d8",
    },
    yellow: {
      skyTop: "#ffb347",
      skyBottom: "#ffe39f",
      ground: "#6e7a38",
      accent: "#fff2be",
    },
    green: {
      skyTop: "#4c7d65",
      skyBottom: "#c2f0c2",
      ground: "#2f5b3e",
      accent: "#ddffdc",
    },
    purple: {
      skyTop: "#5a3d8c",
      skyBottom: "#d8b4fe",
      ground: "#3b3252",
      accent: "#f4e8ff",
    },
    pink: {
      skyTop: "#d55d92",
      skyBottom: "#ffd1e8",
      ground: "#664253",
      accent: "#fff0f8",
    },
    orange: {
      skyTop: "#ff8c42",
      skyBottom: "#ffd5a6",
      ground: "#76503b",
      accent: "#fff2da",
    },
    white: {
      skyTop: "#afc8e4",
      skyBottom: "#f7fbff",
      ground: "#cfd6dd",
      accent: "#ffffff",
    },
    dark: {
      skyTop: "#172033",
      skyBottom: "#384864",
      ground: "#232f28",
      accent: "#a9bdd7",
    },
    default: {
      skyTop: amount > 0 ? "#4f83ff" : "#233b6e",
      skyBottom: amount > 0 ? "#ffd7a1" : "#6f7ea5",
      ground: amount > 0 ? "#4d7c52" : "#24392c",
      accent: amount > 0 ? "#fff0bd" : "#c0d4ff",
    },
  };

  return palettes[color] || palettes.default;
}

function adjustObjectScale(state, type, amount) {
  const target = [...state.scene.objects].reverse().find((item) => !type || item.type === type);
  if (!target) return null;
  target.scale = Math.max(0.55, Math.min(2.4, target.scale + amount));
  state.updatedAt = Date.now();
  return target;
}

function moveObject(state, type, direction) {
  const target = [...state.scene.objects].reverse().find((item) => !type || item.type === type);
  if (!target) return null;
  if (direction === "up") target.y -= 30;
  if (direction === "down") target.y += 30;
  if (direction === "left") target.x -= 40;
  if (direction === "right") target.x += 40;
  state.updatedAt = Date.now();
  return target;
}

function applyOperation(state, parsed) {
  if (parsed.intent === "generate") {
    saveHistory(state);
    applyPromptScene(state, parsed.prompt);
    return { message: state.scene.narration };
  }

  if (parsed.intent === "reset") {
    resetState(state);
    return { message: "已清空当前作品，可以重新开始创作。" };
  }

  if (parsed.intent === "undo") return undoState(state);
  if (parsed.intent === "redo") return redoState(state);

  if (parsed.intent === "help") {
    return {
      changed: false,
      message: "你可以说：生成一幅海边日落、加一棵树、删除左边的人物、天空更蓝一点、撤销、重做、导出图片。",
    };
  }

  if (parsed.intent === "add") {
    saveHistory(state);
    const object = addObject(state, parsed.objectType, parsed.prompt);
    return { message: `已添加${object.label}。` };
  }

  if (parsed.intent === "remove") {
    saveHistory(state);
    const removed = removeObject(state, parsed.objectType, parsed.prompt);
    if (!removed) {
      state.history.pop();
      return { changed: false, message: "没有找到可以删除的对象。" };
    }
    return { message: `已删除${removed.label}。` };
  }

  if (parsed.intent === "adjust-color") {
    saveHistory(state);
    shiftSceneColorWithTone(state, parsed.target, parsed.amount, parsed.color);
    return { message: parsed.color ? "已按你的要求调整颜色。" : parsed.amount > 0 ? "已调整画面，让它更明亮一些。" : "已调整画面，让它更沉稳一些。" };
  }

  if (parsed.intent === "scale-object") {
    saveHistory(state);
    const scaled = adjustObjectScale(state, parsed.objectType, parsed.amount);
    if (!scaled) {
      state.history.pop();
      return { changed: false, message: "我没有找到要调整大小的对象。" };
    }
    return { message: `已调整${scaled.label}的大小。` };
  }

  if (parsed.intent === "move-object") {
    saveHistory(state);
    const moved = moveObject(state, parsed.objectType, parsed.direction);
    if (!moved) {
      state.history.pop();
      return { changed: false, message: "我没有找到要移动的对象。" };
    }
    return { message: `已移动${moved.label}。` };
  }

  return {
    changed: false,
    message: "我听到了你的指令，但这版原型还不能完整执行。可以试试生成场景、添加元素、删除元素、调亮、撤销或重做。",
  };
}

module.exports = {
  createBaseState,
  applyOperation,
};
