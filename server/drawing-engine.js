const crypto = require("node:crypto");

const SUPPORTED_ELEMENT_TYPES = new Set(["rect", "circle", "ellipse", "triangle", "line", "text"]);

const COLOR_ALIASES = {
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#facc15",
  green: "#22c55e",
  blue: "#3b82f6",
  purple: "#8b5cf6",
  pink: "#ec4899",
  white: "#ffffff",
  black: "#111827",
  gray: "#9ca3af",
  brown: "#8b5a2b",
  cyan: "#06b6d4",
  gold: "#d4a63f",
  beige: "#f6f1e8",
  red_cn: "#ef4444",
  orange_cn: "#f97316",
  yellow_cn: "#facc15",
  green_cn: "#22c55e",
  blue_cn: "#3b82f6",
  purple_cn: "#8b5cf6",
  pink_cn: "#ec4899",
  white_cn: "#ffffff",
  black_cn: "#111827",
  gray_cn: "#9ca3af",
  brown_cn: "#8b5a2b",
  cyan_cn: "#06b6d4",
  gold_cn: "#d4a63f",
  beige_cn: "#f6f1e8",
};

function createEmptyDocument({ width = 1000, height = 760 } = {}) {
  return {
    title: "未命名画布",
    summary: "等待新的绘图指令。",
    canvas: {
      width,
      height,
      background: "#f6f1e8",
    },
    elements: [],
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createHistoryVersion({ prompt, summary, document, commands, parserMeta }) {
  return {
    id: crypto.randomUUID(),
    prompt: prompt || "",
    summary: summary || "已更新画布。",
    commands: Array.isArray(commands) ? commands : [],
    parserMeta: parserMeta || null,
    document: clone(document),
    createdAt: Date.now(),
  };
}

function summarizeDocument(document) {
  const elements = Array.isArray(document?.elements) ? document.elements : [];

  return {
    title: document?.title || "未命名画布",
    canvas: {
      width: document?.canvas?.width || 1000,
      height: document?.canvas?.height || 760,
      background: document?.canvas?.background || "#f6f1e8",
    },
    elementCount: elements.length,
    elements: elements.slice(0, 40).map((element, index) => ({
      id: element.id,
      name: element.name,
      type: element.type,
      x: element.x,
      y: element.y,
      width: element.width,
      height: element.height,
      fill: element.fill,
      stroke: element.stroke,
      text: element.text || "",
      index,
    })),
  };
}

function applyCanvasSize(document, width, height) {
  if (!document?.canvas) return;
  if (Number.isFinite(Number(width))) {
    document.canvas.width = clampNumber(width, 256, 2048, 1000);
  }
  if (Number.isFinite(Number(height))) {
    document.canvas.height = clampNumber(height, 256, 2048, 760);
  }
}

function applyCommands(document, commands) {
  const nextDocument = clone(document);
  const messages = [];
  let changed = false;

  for (const command of commands) {
    const result = applySingleCommand(nextDocument, command);
    if (result.message) {
      messages.push(result.message);
    }
    if (result.changed) {
      changed = true;
    }
  }

  return {
    changed,
    document: nextDocument,
    message: messages.join(" "),
  };
}

function applySingleCommand(document, command) {
  switch (String(command?.type || "").trim()) {
    case "reset_document":
      return resetDocument(document, command);
    case "set_background":
      return setBackground(document, command);
    case "create_element":
      return createElement(document, command);
    case "update_element":
      return updateElement(document, command);
    case "move_element":
      return moveElement(document, command);
    case "stretch_element":
      return stretchElement(document, command);
    case "delete_element":
      return deleteElement(document, command);
    default:
      return { changed: false, message: "" };
  }
}

function resetDocument(document, command) {
  const fresh = createEmptyDocument({
    width: command?.canvas?.width || document.canvas.width,
    height: command?.canvas?.height || document.canvas.height,
  });

  document.title = String(command?.title || "新的绘图方案");
  document.summary = String(command?.summary || "已创建新的绘图方案。");
  document.canvas = fresh.canvas;
  document.canvas.background = normalizeColor(command?.background || command?.fill) || fresh.canvas.background;
  document.elements = [];

  return {
    changed: true,
    message: "已清空当前画布并开始新的绘图方案。",
  };
}

function setBackground(document, command) {
  const fill = normalizeColor(command?.fill || command?.background);
  if (!fill) {
    return {
      changed: false,
      message: "没有识别到可用的背景颜色。",
    };
  }

  document.canvas.background = fill;
  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已将画布背景改成 ${fill}。`,
  };
}

function createElement(document, command) {
  const element = normalizeElement(command?.element || command);
  if (!element) {
    return {
      changed: false,
      message: "创建元素失败，缺少必要参数。",
    };
  }

  document.elements.push(element);
  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已创建元素 ${element.name}。`,
  };
}

function updateElement(document, command) {
  const target = resolveElement(document, command?.target);
  if (!target) {
    return {
      changed: false,
      message: "没有找到要修改的元素。",
    };
  }

  applyElementChanges(target, command?.changes || {});
  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已更新元素 ${target.name}。`,
  };
}

function moveElement(document, command) {
  const target = resolveElement(document, command?.target);
  if (!target) {
    return {
      changed: false,
      message: "没有找到要移动的元素。",
    };
  }

  const to = command?.to || {};
  target.x = numberOr(to.x, target.x);
  target.y = numberOr(to.y, target.y);

  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已移动元素 ${target.name}。`,
  };
}

function stretchElement(document, command) {
  const target = resolveElement(document, command?.target);
  if (!target) {
    return {
      changed: false,
      message: "没有找到要拉伸的元素。",
    };
  }

  const axis = command?.axis === "y" ? "y" : "x";
  const percent = clampNumber(command?.percent, -90, 400, 0);
  const factor = 1 + percent / 100;

  if (axis === "x") {
    target.width = Math.max(6, Math.round(target.width * factor));
  } else {
    target.height = Math.max(6, Math.round(target.height * factor));
  }

  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已${axis === "x" ? "水平" : "垂直"}拉伸元素 ${target.name}。`,
  };
}

function deleteElement(document, command) {
  const target = resolveElement(document, command?.target);
  if (!target) {
    return {
      changed: false,
      message: "没有找到要删除的元素。",
    };
  }

  document.elements = document.elements.filter((item) => item.id !== target.id);
  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已删除元素 ${target.name}。`,
  };
}

function resolveElement(document, target) {
  const elements = Array.isArray(document?.elements) ? document.elements : [];
  if (!elements.length || !target) return null;

  if (target.id) {
    const byId = elements.find((item) => item.id === target.id);
    if (byId) return byId;
  }

  if (target.name) {
    const exact = elements.find((item) => item.name === target.name);
    if (exact) return exact;

    const fuzzy = elements.find((item) => String(item.name).includes(String(target.name)));
    if (fuzzy) return fuzzy;
  }

  if (target.type) {
    const matches = elements.filter((item) => item.type === target.type);
    if (!matches.length) return null;

    if (Number.isInteger(target.index) && matches[target.index]) {
      return matches[target.index];
    }

    return matches[matches.length - 1];
  }

  return elements[elements.length - 1] || null;
}

function normalizeElement(element) {
  const type = String(element?.type || "").trim();
  if (!SUPPORTED_ELEMENT_TYPES.has(type)) {
    return null;
  }

  return {
    id: element?.id || `element-${crypto.randomBytes(4).toString("hex")}`,
    name: String(element?.name || defaultNameForType(type)),
    type,
    x: numberOr(element?.x, 120),
    y: numberOr(element?.y, 120),
    width: clampNumber(element?.width, 6, 2000, type === "text" ? 220 : 120),
    height: clampNumber(element?.height, 6, 2000, type === "text" ? 48 : 120),
    fill: normalizeColor(element?.fill) || defaultFillForType(type),
    stroke: normalizeColor(element?.stroke) || "#2e2418",
    strokeWidth: clampNumber(element?.strokeWidth, 0, 24, type === "line" ? 4 : 2),
    opacity: clampNumber(element?.opacity, 0.05, 1, 1),
    rotation: clampNumber(element?.rotation, -360, 360, 0),
    text: type === "text" ? String(element?.text || element?.name || "文本") : "",
    fontSize: clampNumber(element?.fontSize, 10, 160, 28),
    lineCap: element?.lineCap === "square" ? "square" : "round",
  };
}

function applyElementChanges(element, changes) {
  if (changes.name !== undefined) element.name = String(changes.name);
  if (changes.x !== undefined) element.x = numberOr(changes.x, element.x);
  if (changes.y !== undefined) element.y = numberOr(changes.y, element.y);
  if (changes.width !== undefined) element.width = clampNumber(changes.width, 6, 2000, element.width);
  if (changes.height !== undefined) element.height = clampNumber(changes.height, 6, 2000, element.height);
  if (changes.fill !== undefined) element.fill = normalizeColor(changes.fill) || element.fill;
  if (changes.stroke !== undefined) element.stroke = normalizeColor(changes.stroke) || element.stroke;
  if (changes.strokeWidth !== undefined) {
    element.strokeWidth = clampNumber(changes.strokeWidth, 0, 24, element.strokeWidth);
  }
  if (changes.opacity !== undefined) {
    element.opacity = clampNumber(changes.opacity, 0.05, 1, element.opacity);
  }
  if (changes.rotation !== undefined) {
    element.rotation = clampNumber(changes.rotation, -360, 360, element.rotation);
  }
  if (changes.text !== undefined) element.text = String(changes.text);
  if (changes.fontSize !== undefined) {
    element.fontSize = clampNumber(changes.fontSize, 10, 160, element.fontSize);
  }
}

function normalizeColor(value) {
  if (!value) return null;
  const text = String(value).trim().toLowerCase();

  if (/^#[0-9a-f]{6}$/i.test(text)) {
    return text;
  }

  if (/^#[0-9a-f]{3}$/i.test(text)) {
    const match = text.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
    return `#${match[1]}${match[1]}${match[2]}${match[2]}${match[3]}${match[3]}`.toLowerCase();
  }

  const cnMap = [
    [/(红|红色)/, "red_cn"],
    [/(橙|橙色)/, "orange_cn"],
    [/(黄|黄色|金色)/, "yellow_cn"],
    [/(绿|绿色)/, "green_cn"],
    [/(蓝|蓝色)/, "blue_cn"],
    [/(紫|紫色)/, "purple_cn"],
    [/(粉|粉色)/, "pink_cn"],
    [/(白|白色)/, "white_cn"],
    [/(黑|黑色|深色)/, "black_cn"],
    [/(灰|灰色)/, "gray_cn"],
    [/(棕|棕色|褐色)/, "brown_cn"],
    [/(青|青色|湖蓝)/, "cyan_cn"],
    [/(米色|浅米色)/, "beige_cn"],
  ];

  for (const [pattern, key] of cnMap) {
    if (pattern.test(text)) {
      return COLOR_ALIASES[key];
    }
  }

  return COLOR_ALIASES[text] || null;
}

function defaultFillForType(type) {
  const defaults = {
    rect: "#d86c3d",
    circle: "#3b82f6",
    ellipse: "#22c55e",
    triangle: "#f59e0b",
    line: "#2f6f6c",
    text: "#2e2418",
  };
  return defaults[type] || "#d86c3d";
}

function defaultNameForType(type) {
  const names = {
    rect: "矩形",
    circle: "圆形",
    ellipse: "椭圆",
    triangle: "三角形",
    line: "线条",
    text: "文本",
  };
  return names[type] || "元素";
}

function numberOr(value, fallback) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function clampNumber(value, min, max, fallback) {
  const numeric = numberOr(value, fallback);
  return Math.max(min, Math.min(max, numeric));
}

module.exports = {
  createEmptyDocument,
  createHistoryVersion,
  summarizeDocument,
  applyCanvasSize,
  applyCommands,
  normalizeColor,
};
