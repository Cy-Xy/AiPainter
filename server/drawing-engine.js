const crypto = require("node:crypto");

const SUPPORTED_ELEMENT_TYPES = new Set(["rect", "circle", "ellipse", "triangle", "line", "text", "star", "diamond", "pentagon", "hexagon", "group"]);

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
      parentId: element.parentId || null,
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
    case "create_group":
      return createGroup(document, command);
    case "update_element":
      return updateElement(document, command);
    case "move_element":
      return moveElement(document, command);
    case "stretch_element":
      return stretchElement(document, command);
    case "delete_element":
      return deleteElement(document, command);
    case "delete_elements":
      return deleteElements(document, command);
    case "invalid_operation":
      return {
        changed: false,
        message: String(command?.message || "这个操作当前无法执行。"),
      };
    default:
      return { changed: false, message: "无法识别的操作类型。" };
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
  const element = normalizeElement(normalizeCreateElementInput(command));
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

function createGroup(document, command) {
  const group = normalizeGroup(normalizeCreateGroupInput(command));
  if (!group) {
    return {
      changed: false,
      message: "创建组合对象失败，缺少必要参数。",
    };
  }

  document.elements.push(group);
  document.elements.push(...group.children);
  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已创建组合对象 ${group.name}。`,
  };
}

function updateElement(document, command) {
  const targets = resolveTargets(document, command?.target);
  if (!targets.length) {
    return {
      changed: false,
      message: "没有找到要修改的元素。",
    };
  }

  const changedNames = [];
  for (const target of targets) {
    applyElementChanges(target, command?.changes || command || {});
    changedNames.push(target.name);
  }

  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已更新元素 ${changedNames.join("、")}。`,
  };
}

function moveElement(document, command) {
  const targets = resolveTargets(document, command?.target);
  if (!targets.length) {
    return {
      changed: false,
      message: "没有找到要移动的元素。",
    };
  }

  const moveDelta = command?.delta || command?.offset || null;
  const moveTo = command?.to || command?.position || command?.location || null;
  const relativeTo = command?.relativeTo || command?.reference || command?.anchor || null;
  const placement = String(command?.placement || command?.relation || command?.align || command?.relativePosition || "").toLowerCase();

  if (moveDelta && (Number.isFinite(Number(moveDelta.x)) || Number.isFinite(Number(moveDelta.y)))) {
    const dx = numberOr(moveDelta.x, 0);
    const dy = numberOr(moveDelta.y, 0);
    for (const target of targets) {
      translateElementTree(document, target, dx, dy);
    }

    if (command?.summary) {
      document.summary = String(command.summary);
    }

    return {
      changed: true,
      message: `已移动元素 ${targets.map((item) => item.name).join("、")}。`,
    };
  }

  if (relativeTo && placement) {
    const anchor = resolveElement(document, relativeTo);
    if (!anchor) {
      return {
        changed: false,
        message: "没有找到相对定位所需的参考元素。",
      };
    }

    for (const target of targets) {
      const point = resolveRelativePlacement(target, anchor, placement);
      const dx = point.x - target.x;
      const dy = point.y - target.y;
      translateElementTree(document, target, dx, dy);
    }

    if (command?.summary) {
      document.summary = String(command.summary);
    }

    return {
      changed: true,
      message: `已移动元素 ${targets.map((item) => item.name).join("、")}。`,
    };
  }

  const to = moveTo || {};
  for (const target of targets) {
    const dx = numberOr(to.x, target.x) - target.x;
    const dy = numberOr(to.y, target.y) - target.y;
    translateElementTree(document, target, dx, dy);
  }

  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已移动元素 ${targets.map((item) => item.name).join("、")}。`,
  };
}

function stretchElement(document, command) {
  const targets = resolveTargets(document, command?.target);
  if (!targets.length) {
    return {
      changed: false,
      message: "没有找到要拉伸的元素。",
    };
  }

  const axis = command?.axis === "y" ? "y" : "x";
  const percent = clampNumber(command?.percent, -90, 400, 0);
  const factor = 1 + percent / 100;

  for (const target of targets) {
    if (axis === "x") {
      target.width = Math.max(6, Math.round(target.width * factor));
    } else {
      target.height = Math.max(6, Math.round(target.height * factor));
    }
  }

  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已${axis === "x" ? "水平" : "垂直"}拉伸元素 ${targets.map((item) => item.name).join("、")}。`,
  };
}

function deleteElement(document, command) {
  const targets = resolveTargets(document, command?.target);
  if (!targets.length) {
    return {
      changed: false,
      message: "没有找到要删除的元素。",
    };
  }

  const targetIds = new Set();
  for (const item of targets) {
    collectElementTree(document, item, targetIds);
  }

  document.elements = document.elements.filter((item) => !targetIds.has(item.id));
  if (command?.summary) {
    document.summary = String(command.summary);
  }

  return {
    changed: true,
    message: `已删除元素 ${targets.map((item) => item.name).join("、")}。`,
  };
}

function deleteElements(document, command) {
  const targets = resolveTargets(document, command?.target);
  if (!targets.length) {
    return {
      changed: false,
      message: "没有找到要删除的元素。",
    };
  }

  const targetIds = new Set();
  for (const item of targets) {
    collectElementTree(document, item, targetIds);
  }

  document.elements = document.elements.filter((item) => !targetIds.has(item.id));
  return {
    changed: true,
    message: `已批量删除 ${targets.length} 个目标。`,
  };
}

function resolveTargets(document, target) {
  const normalizedTarget = normalizeResolverTarget(target);
  const elements = Array.isArray(document?.elements) ? document.elements : [];
  if (!elements.length || !normalizedTarget) return [];

  if (normalizedTarget.id) {
    const byId = elements.find((item) => item.id === normalizedTarget.id);
    if (byId) {
      return [byId];
    }
  }

  if (normalizedTarget.ids || normalizedTarget.elementIds) {
    const ids = new Set([...(normalizedTarget.ids || []), ...(normalizedTarget.elementIds || [])].map(String));
    return elements.filter((item) => ids.has(item.id));
  }

  const candidates = filterElements(elements, normalizedTarget);
  if (!candidates.length) return [];

  if (normalizedTarget.all === true) {
    return candidates;
  }

  if (Number.isInteger(normalizedTarget.index) && candidates[normalizedTarget.index]) {
    return [candidates[normalizedTarget.index]];
  }

  if (normalizedTarget.latest === true) {
    return [candidates[candidates.length - 1]];
  }

  return [candidates[candidates.length - 1]];
}

function resolveElement(document, target) {
  const normalizedTarget = normalizeResolverTarget(target);
  const elements = Array.isArray(document?.elements) ? document.elements : [];
  if (!elements.length || !normalizedTarget) return null;

  if (normalizedTarget.id) {
    const byId = elements.find((item) => item.id === normalizedTarget.id);
    if (byId) return byId;
  }

  const candidates = filterElements(elements, normalizedTarget);
  if (!candidates.length) return null;

  if (Number.isInteger(normalizedTarget.index) && candidates[normalizedTarget.index]) {
    return candidates[normalizedTarget.index];
  }

  if (normalizedTarget.latest === true) {
    return candidates[candidates.length - 1] || null;
  }

  return candidates[candidates.length - 1] || null;
}

function filterElements(elements, target) {
  let candidates = Array.isArray(elements) ? elements.slice() : [];

  if (target.parentId) {
    candidates = candidates.filter((item) => item.parentId === target.parentId);
  }

  if (target.type) {
    candidates = candidates.filter((item) => item.type === target.type);
  }

  const targetFill = normalizeColor(target.fill);
  if (targetFill) {
    candidates = candidates.filter((item) => normalizeColor(item.fill) === targetFill);
  }

  const targetStroke = normalizeColor(target.stroke);
  if (targetStroke) {
    candidates = candidates.filter((item) => normalizeColor(item.stroke) === targetStroke);
  }

  if (target.text) {
    const exactTextMatches = candidates.filter((item) => String(item.text || "") === String(target.text));
    candidates =
      exactTextMatches.length > 0
        ? exactTextMatches
        : candidates.filter((item) => String(item.text || "").includes(String(target.text)));
  }

  if (target.name) {
    const exactNameMatches = candidates.filter((item) => item.name === target.name);
    if (exactNameMatches.length > 0) {
      candidates = exactNameMatches;
    } else if (!isGenericResolverName(target.name)) {
      const fuzzyNameMatches = candidates.filter((item) => String(item.name || "").includes(String(target.name)) || String(target.name).includes(String(item.name || "")));
      if (fuzzyNameMatches.length === 1) {
        candidates = fuzzyNameMatches;
      }
    }
  }

  return candidates;
}

function isGenericResolverName(name) {
  const text = String(name || "").trim();
  if (!text) {
    return true;
  }

  const lower = text.toLowerCase();
  const genericFragments = [
    "矩形",
    "圆形",
    "椭圆",
    "三角形",
    "五角星",
    "菱形",
    "五边形",
    "六边形",
    "线条",
    "文本",
    "元素",
    "对象",
    "形状",
    "图形",
    "rectangle",
    "circle",
    "ellipse",
    "triangle",
    "star",
    "diamond",
    "pentagon",
    "hexagon",
    "line",
    "text",
  ];

  return genericFragments.some((fragment) => lower.includes(fragment));
}

function normalizeResolverTarget(target) {
  if (!target) {
    return target;
  }

  if (typeof target === "string") {
    return { name: target };
  }

  if (typeof target !== "object") {
    return target;
  }

  return {
    ...target,
    type: normalizeResolverType(target.type ?? target.elementType ?? target.shape ?? target.kind),
    fill: target.fill ?? target.color ?? target.fillColor ?? target.colour ?? target.backgroundColor ?? target.background_color,
    stroke: target.stroke ?? target.borderColor ?? target.border_color,
    name: normalizeResolverName(target.name ?? target.label, target.type ?? target.elementType ?? target.shape ?? target.kind),
    latest: target.latest ?? target.recent,
  };
}

function normalizeResolverType(type) {
  const value = String(type || "").trim().toLowerCase();
  if (!value) {
    return undefined;
  }

  const aliasMap = {
    矩形: "rect",
    rectangle: "rect",
    square: "rect",
    box: "rect",
    rounded_rectangle: "rect",
    roundedrectangle: "rect",
    圆形: "circle",
    circular: "circle",
    椭圆: "ellipse",
    oval: "ellipse",
    三角形: "triangle",
    线条: "line",
    文本: "text",
    五角星: "star",
    five_pointed_star: "star",
    fivepointedstar: "star",
    star_shape: "star",
    菱形: "diamond",
    rhombus: "diamond",
    lozenge: "diamond",
    五边形: "pentagon",
    pentagram: "star",
    polygon5: "pentagon",
    六边形: "hexagon",
    polygon6: "hexagon",
  };

  return aliasMap[value] || value;
}

function normalizeResolverName(name, hintedType) {
  const text = String(name || "").trim();
  if (!text) {
    return undefined;
  }

  const normalizedType = normalizeResolverType(hintedType);
  const lower = text.toLowerCase();
  const shapeHints = [
    "矩形",
    "圆形",
    "椭圆",
    "三角形",
    "五角星",
    "菱形",
    "五边形",
    "六边形",
    "线条",
    "文本",
    "rectangle",
    "circle",
    "ellipse",
    "triangle",
    "star",
    "diamond",
    "pentagon",
    "hexagon",
    "line",
    "text",
  ];
  const colorHints = [
    "红",
    "橙",
    "黄",
    "绿",
    "蓝",
    "紫",
    "粉",
    "白",
    "黑",
    "灰",
    "棕",
    "青",
    "米色",
    "red",
    "orange",
    "yellow",
    "green",
    "blue",
    "purple",
    "pink",
    "white",
    "black",
    "gray",
    "brown",
    "cyan",
    "beige",
    "gold",
  ];

  const looksDescriptive = text.includes("元素") || text.includes("对象") || text.includes("形状") || text.includes("图形");
  const looksGeneric = shapeHints.some((hint) => lower.includes(hint)) || colorHints.some((hint) => lower.includes(hint));

  if (looksDescriptive || (normalizedType && looksGeneric)) {
    return undefined;
  }

  if (normalizedType && text.toLowerCase() === normalizedType) {
    return undefined;
  }

  if (normalizedType && text.includes("元素")) {
    return undefined;
  }

  return text;
}

function collectElementTree(document, element, outputIds) {
  if (!element || outputIds.has(element.id)) return;
  outputIds.add(element.id);
  const children = Array.isArray(document?.elements) ? document.elements.filter((item) => item.parentId === element.id) : [];
  for (const child of children) {
    collectElementTree(document, child, outputIds);
  }
}

function normalizeCreateElementInput(command) {
  if (command?.element && typeof command.element === "object") {
    return command.element;
  }

  const position = command?.position || {};
  const size = command?.size || {};

  return {
    id: command?.id,
    parentId: command?.parentId,
    name: command?.name,
    type: command?.elementType || command?.shape || command?.kind || command?.type,
    x: command?.x ?? position.x,
    y: command?.y ?? position.y,
    width: command?.width ?? size.width,
    height: command?.height ?? size.height,
    fill: command?.fill,
    stroke: command?.stroke,
    strokeWidth: command?.strokeWidth,
    opacity: command?.opacity,
    rotation: command?.rotation,
    text: command?.text,
    fontSize: command?.fontSize,
    lineCap: command?.lineCap,
  };
}

function normalizeCreateGroupInput(command) {
  if (command?.group && typeof command.group === "object") {
    return command.group;
  }

  return {
    id: command?.id,
    parentId: command?.parentId,
    name: command?.name,
    x: command?.x,
    y: command?.y,
    width: command?.width,
    height: command?.height,
    fill: command?.fill,
    stroke: command?.stroke,
    strokeWidth: command?.strokeWidth,
    opacity: command?.opacity,
    rotation: command?.rotation,
    children: Array.isArray(command?.children)
      ? command.children.map((child) => normalizeCreateElementInput(child))
      : [],
  };
}

function normalizeGroup(group) {
  const type = "group";
  const children = Array.isArray(group?.children) ? group.children.map((child) => normalizeElement({ ...child, parentId: group.id || null })).filter(Boolean) : [];
  if (!children.length) return null;

  const bounds = getBounds(children);

  return {
    id: group?.id || `group-${crypto.randomBytes(4).toString("hex")}`,
    parentId: group?.parentId || null,
    name: String(group?.name || "组合对象"),
    type,
    x: numberOr(group?.x, bounds.x),
    y: numberOr(group?.y, bounds.y),
    width: clampNumber(group?.width, 6, 2000, bounds.width),
    height: clampNumber(group?.height, 6, 2000, bounds.height),
    fill: normalizeColor(group?.fill) || "transparent",
    stroke: normalizeColor(group?.stroke) || "transparent",
    strokeWidth: clampNumber(group?.strokeWidth, 0, 24, 0),
    opacity: clampNumber(group?.opacity, 0.05, 1, 1),
    rotation: clampNumber(group?.rotation, -360, 360, 0),
    children: children.map((child) => ({
      ...child,
      parentId: group?.id || null,
    })),
  };
}

function getBounds(elements) {
  if (!elements.length) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  const xs = elements.map((item) => item.x);
  const ys = elements.map((item) => item.y);
  const widths = elements.map((item) => item.x + item.width);
  const heights = elements.map((item) => item.y + item.height);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...widths);
  const maxY = Math.max(...heights);

  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

function translateElement(element, dx, dy) {
  element.x += dx;
  element.y += dy;
}

function translateElementTree(document, element, dx, dy) {
  translateElement(element, dx, dy);
  const children = Array.isArray(document?.elements) ? document.elements.filter((item) => item.parentId === element.id) : [];
  for (const child of children) {
    translateElementTree(document, child, dx, dy);
  }
}

function normalizeElement(element) {
  const type = String(element?.type || "").trim();
  if (!SUPPORTED_ELEMENT_TYPES.has(type)) {
    return null;
  }

  if (type === "group") {
    return normalizeGroup(element);
  }

  return {
    id: element?.id || `element-${crypto.randomBytes(4).toString("hex")}`,
    parentId: element?.parentId || null,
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
  const next = normalizeChangePayload(changes);

  if (next.name !== undefined) element.name = String(next.name);
  if (next.type !== undefined && SUPPORTED_ELEMENT_TYPES.has(String(next.type).trim()) && String(next.type).trim() !== "group") {
    element.type = String(next.type).trim();
    if (next.name === undefined) {
      element.name = defaultNameForType(element.type);
    }
    if (next.fill === undefined) {
      element.fill = defaultFillForType(element.type);
    }
  }
  if (next.x !== undefined) element.x = numberOr(next.x, element.x);
  if (next.y !== undefined) element.y = numberOr(next.y, element.y);
  if (next.width !== undefined) element.width = clampNumber(next.width, 6, 2000, element.width);
  if (next.height !== undefined) element.height = clampNumber(next.height, 6, 2000, element.height);
  if (next.fill !== undefined) element.fill = normalizeColor(next.fill) || element.fill;
  if (next.stroke !== undefined) element.stroke = normalizeColor(next.stroke) || element.stroke;
  if (next.strokeWidth !== undefined) {
    element.strokeWidth = clampNumber(next.strokeWidth, 0, 24, element.strokeWidth);
  }
  if (next.opacity !== undefined) {
    element.opacity = clampNumber(next.opacity, 0.05, 1, element.opacity);
  }
  if (next.rotation !== undefined) {
    element.rotation = clampNumber(next.rotation, -360, 360, element.rotation);
  }
  if (next.text !== undefined) element.text = String(next.text);
  if (next.fontSize !== undefined) {
    element.fontSize = clampNumber(next.fontSize, 10, 160, element.fontSize);
  }
}

function normalizeChangePayload(changes) {
  if (!changes || typeof changes !== "object") {
    return {};
  }

  return {
    ...changes,
    fill: changes.fill ?? changes.color ?? changes.fillColor ?? changes.colour ?? changes.backgroundColor ?? changes.background_color,
    stroke: changes.stroke ?? changes.borderColor ?? changes.border_color,
    type: changes.type ?? changes.elementType ?? changes.shape ?? changes.kind,
    name: changes.name ?? changes.label,
    x: changes.x ?? changes.left,
    y: changes.y ?? changes.top,
    width: changes.width ?? changes.w,
    height: changes.height ?? changes.h,
    strokeWidth: changes.strokeWidth ?? changes.borderWidth,
    fontSize: changes.fontSize ?? changes.font_size,
  };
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

function resolveRelativePlacement(target, anchor, placement) {
  if (placement.includes("above") || placement.includes("top") || placement.includes("上")) {
    return {
      x: Math.round(anchor.x + (anchor.width - target.width) / 2),
      y: Math.round(anchor.y - target.height - 24),
    };
  }

  if (placement.includes("below") || placement.includes("bottom") || placement.includes("下")) {
    return {
      x: Math.round(anchor.x + (anchor.width - target.width) / 2),
      y: Math.round(anchor.y + anchor.height + 24),
    };
  }

  if (placement.includes("left") || placement.includes("左")) {
    return {
      x: Math.round(anchor.x - target.width - 24),
      y: Math.round(anchor.y + (anchor.height - target.height) / 2),
    };
  }

  return {
    x: Math.round(anchor.x + anchor.width + 24),
    y: Math.round(anchor.y + (anchor.height - target.height) / 2),
  };
}

function defaultFillForType(type) {
  const defaults = {
    rect: "#d86c3d",
    circle: "#3b82f6",
    ellipse: "#22c55e",
    triangle: "#f59e0b",
    star: "#facc15",
    diamond: "#06b6d4",
    pentagon: "#8b5cf6",
    hexagon: "#ec4899",
    line: "#2f6f6c",
    text: "#2e2418",
    group: "transparent",
  };
  return defaults[type] || "#d86c3d";
}

function defaultNameForType(type) {
  const names = {
    rect: "矩形",
    circle: "圆形",
    ellipse: "椭圆",
    triangle: "三角形",
    star: "五角星",
    diamond: "菱形",
    pentagon: "五边形",
    hexagon: "六边形",
    line: "线条",
    text: "文本",
    group: "组合对象",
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
