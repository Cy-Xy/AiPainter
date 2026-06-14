const OpenAI = require("openai");
const { summarizeDocument } = require("./drawing-engine");
const { getRuntimeConfig } = require("./runtime-config");

const SUPPORTED_DRAW_TYPES = [
  "rect",
  "circle",
  "ellipse",
  "triangle",
  "line",
  "text",
  "star",
  "diamond",
  "pentagon",
  "hexagon",
  "group",
];

function buildDrawCommandSystemPrompt() {
  return [
    "You are a command planner for an AI drawing tool that behaves like a primitive vector editor.",
    "Return JSON only. No markdown.",
    'The top-level object must be {"commands":[...],"message":"...","unsupported":false}.',
    "Supported command types are: reset_document, set_background, create_element, create_group, update_element, move_element, stretch_element, delete_element, delete_elements, invalid_operation, undo, redo, reset.",
    `Supported element types are: ${SUPPORTED_DRAW_TYPES.join(", ")}.`,
    "Prefer direct element-level commands for create, move, recolor, resize, replace, and delete.",
    "Use the current canvas image and the current element JSON summary together.",
    "For update_element provide target and changes.",
    "For move_element provide target and either delta or to.",
    "Every command must have a type.",
  ].join(" ");
}

function buildRepairSystemPrompt() {
  return [
    "You repair invalid JSON drawing commands for a primitive vector editor.",
    "Return JSON only. No markdown.",
    'The top-level object must be {"commands":[...],"message":"...","unsupported":false}.',
    "Every command must have a type.",
    `Created or changed element types must be one of: ${SUPPORTED_DRAW_TYPES.filter((item) => item !== "group").join(", ")}.`,
    "Keep targets precise.",
  ].join(" ");
}

function isSupportedPrimitiveType(value) {
  return SUPPORTED_DRAW_TYPES.includes(String(value || "").trim());
}

function validateAiCommands(commands) {
  if (!Array.isArray(commands) || !commands.length) {
    return { ok: false, reason: "empty" };
  }

  for (const command of commands) {
    if (!command || typeof command !== "object") {
      return { ok: false, reason: "non-object-command" };
    }
    if (!command.type || typeof command.type !== "string") {
      return { ok: false, reason: "missing-command-type" };
    }
    if (command.type === "create_element") {
      const element = command.element || command;
      const type = element.type || element.elementType || element.shape || element.kind;
      if (!isSupportedPrimitiveType(type) || type === "group") {
        return { ok: false, reason: "invalid-create-element" };
      }
    }
  }

  return { ok: true, reason: null };
}

function normalizeAiCommands(commands) {
  if (!Array.isArray(commands)) {
    return [];
  }

  return commands
    .map((command) => normalizeAiCommand(command))
    .filter(Boolean);
}

function normalizeAiCommand(command) {
  if (!command || typeof command !== "object") {
    return null;
  }

  const type = String(command.type || "").trim();
  if (!type) {
    return null;
  }

  if (type === "create_element") {
    const element = normalizeCreateElementPayload(command.element || command);
    return { ...command, type, element };
  }

  if (type === "update_element") {
    const target = normalizeTargetPayload(command.target);
    const changes = normalizeChangesPayload(command.changes || command);
    return { ...command, type, target, changes };
  }

  if (type === "move_element") {
    const target = normalizeTargetPayload(command.target);
    const move = normalizeMovePayload(command);
    return { ...command, type, target, ...move };
  }

  if (type === "delete_element" || type === "delete_elements") {
    return { ...command, target: normalizeTargetPayload(command.target) };
  }

  return { ...command, type, target: normalizeTargetPayload(command.target) };
}

function normalizeCreateElementPayload(element) {
  if (!element || typeof element !== "object") {
    return element;
  }

  const normalized = { ...element };
  if (normalized.type == null) {
    normalized.type = normalized.elementType || normalized.shape || normalized.kind;
  }
  normalized.type = normalizePrimitiveType(normalized.type);
  if (normalized.fill == null) {
    normalized.fill = normalized.color || normalized.fillColor || normalized.colour || normalized.backgroundColor || normalized.background_color;
  }
  if (normalized.stroke == null) {
    normalized.stroke = normalized.borderColor || normalized.border_color;
  }
  return normalized;
}

function normalizeTargetPayload(target) {
  if (target == null) {
    return target;
  }

  if (typeof target === "string") {
    return { name: target };
  }

  if (typeof target !== "object") {
    return target;
  }

  const normalized = { ...target };
  if (normalized.type == null) {
    normalized.type = normalized.elementType || normalized.shape || normalized.kind;
  }
  normalized.type = normalizePrimitiveType(normalized.type);
  if (normalized.fill == null) {
    normalized.fill = normalized.color || normalized.fillColor || normalized.colour;
  }
  if (normalized.stroke == null) {
    normalized.stroke = normalized.borderColor || normalized.border_color;
  }
  if (normalized.latest == null && normalized.recent != null) {
    normalized.latest = Boolean(normalized.recent);
  }
  return normalized;
}

function normalizeChangesPayload(changes) {
  if (!changes || typeof changes !== "object") {
    return {};
  }

  const normalized = { ...changes };
  if (normalized.fill == null) {
    normalized.fill = normalized.color || normalized.fillColor || normalized.colour || normalized.backgroundColor || normalized.background_color;
  }
  if (normalized.type == null) {
    normalized.type = normalized.elementType || normalized.shape || normalized.kind;
  }
  normalized.type = normalizePrimitiveType(normalized.type);
  if (normalized.stroke == null) {
    normalized.stroke = normalized.borderColor || normalized.border_color;
  }
  return normalized;
}

function normalizeMovePayload(command) {
  if (!command || typeof command !== "object") {
    return {};
  }

  const directTarget = command.to || command.position || command.location || command.destination;
  const delta = command.delta || command.offset || command.translation;
  const normalized = {};

  if (directTarget && typeof directTarget === "object") {
    normalized.to = {
      x: directTarget.x ?? directTarget.left ?? directTarget.cx ?? command.x,
      y: directTarget.y ?? directTarget.top ?? directTarget.cy ?? command.y,
    };
  } else if (command.x !== undefined || command.y !== undefined) {
    normalized.to = {
      x: command.x,
      y: command.y,
    };
  }

  if (delta && typeof delta === "object") {
    normalized.delta = {
      x: delta.x ?? delta.dx ?? delta.offsetX ?? 0,
      y: delta.y ?? delta.dy ?? delta.offsetY ?? 0,
    };
  } else if (command.dx !== undefined || command.dy !== undefined) {
    normalized.delta = {
      x: command.dx ?? 0,
      y: command.dy ?? 0,
    };
  }

  if (!normalized.to && !normalized.delta && command.direction) {
    normalized.delta = directionToDelta(command.direction, command.distance ?? command.step ?? 40);
  }

  if (command.relativeTo || command.reference || command.anchor) {
    normalized.relativeTo = normalizeTargetPayload(command.relativeTo || command.reference || command.anchor);
    normalized.placement = String(command.placement || command.relation || command.align || command.relativePosition || "");
  }

  return normalized;
}

function normalizePrimitiveType(type) {
  const value = String(type || "").trim().toLowerCase();
  if (!value) {
    return type;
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

function directionToDelta(direction, distance) {
  const value = Number.isFinite(Number(distance)) ? Number(distance) : 40;
  const text = String(direction || "").toLowerCase();
  if (text.includes("left") || text.includes("左")) return { x: -value, y: 0 };
  if (text.includes("right") || text.includes("右")) return { x: value, y: 0 };
  if (text.includes("up") || text.includes("上")) return { x: 0, y: -value };
  return { x: 0, y: value };
}

function buildUserMessagePayload({ prompt, width, height, document, documentSummary, previousPayload, canvasImage }) {
  const payload = {
    prompt,
    canvas: { width, height },
    currentDocument: documentSummary || summarizeDocument(document),
    previousPayload: previousPayload || null,
  };

  if (!canvasImage) {
    return JSON.stringify(payload);
  }

  return [
    {
      type: "text",
      text: [
        "Analyze the current canvas image together with the currentDocument JSON summary.",
        "Prefer the JSON summary when identifying elements, and use the image as visual support.",
        JSON.stringify(payload),
      ].join("\n"),
    },
    {
      type: "image_url",
      image_url: {
        url: canvasImage,
      },
    },
  ];
}

async function requestAiCommandPayload(client, { systemPrompt, prompt, document, width, height, previousPayload, canvasImage, documentSummary }) {
  const completion = await client.chat.completions.create({
    model: getRuntimeConfig().chatModel,
    temperature: previousPayload ? 0 : 0.2,
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: buildUserMessagePayload({
          prompt,
          width,
          height,
          document,
          documentSummary,
          previousPayload,
          canvasImage,
        }),
      },
    ],
    response_format: { type: "json_object" },
  });

  const content = completion.choices?.[0]?.message?.content || "{}";
  return JSON.parse(content);
}

async function parseDrawCommandsWithAi({ prompt, document, width, height, canvasImage, documentSummary }) {
  const cleanedPrompt = String(prompt || "").trim();
  if (!cleanedPrompt) {
    return {
      ok: true,
      mode: "blank",
      provider: "none",
      parsed: [],
      message: "",
      unsupported: false,
    };
  }

  const runtimeConfig = getRuntimeConfig();
  const activeProvider = runtimeConfig.provider || "alibaba";

  if (!runtimeConfig.chatBaseURL || !runtimeConfig.chatModel || !runtimeConfig.apiKey) {
    return {
      ok: false,
      mode: "rule",
      provider: activeProvider,
      reason: "config-not-ready",
      detail: "模型配置尚未完成，已切换到本地安全兜底解析。",
      unsupported: false,
    };
  }

  const client = new OpenAI({
    apiKey: runtimeConfig.apiKey,
    baseURL: runtimeConfig.chatBaseURL,
  });

  const payload = await requestAiCommandPayload(client, {
    systemPrompt: buildDrawCommandSystemPrompt(),
    prompt: cleanedPrompt,
    document,
    width,
    height,
    canvasImage,
    documentSummary,
  });

  let commands = normalizeAiCommands(payload.commands);
  let validation = validateAiCommands(commands);

  if (!validation.ok && commands.length > 0) {
    const repairedPayload = await requestAiCommandPayload(client, {
      systemPrompt: buildRepairSystemPrompt(),
      prompt: cleanedPrompt,
      document,
      width,
      height,
      previousPayload: payload,
      canvasImage,
      documentSummary,
    });
    commands = normalizeAiCommands(repairedPayload.commands);
    validation = validateAiCommands(commands);
    if (validation.ok) {
      payload.message = repairedPayload.message || payload.message || "";
      payload.unsupported = repairedPayload.unsupported === true;
    }
  }

  if (!validation.ok) {
    return {
      ok: false,
      mode: "ai",
      provider: activeProvider,
      reason: "invalid-ai-commands",
      detail: "AI 返回了不完整的绘图命令，已切换到本地安全兜底。",
      parsed: [],
      message: payload.message || "",
      unsupported: true,
    };
  }

  if (payload.unsupported) {
    return {
      ok: false,
      mode: "ai",
      provider: activeProvider,
      reason: "unsupported",
      detail: payload.message || "当前操作暂时无法安全执行，已切换到本地安全兜底。",
      parsed: commands,
      message: payload.message || "",
      unsupported: true,
    };
  }

  return {
    ok: true,
    mode: "ai",
    provider: activeProvider,
    parsed: commands,
    message: payload.message || "",
    unsupported: false,
  };
}

async function resolveDrawCommands({ prompt, document, width, height, canvasImage, documentSummary }) {
  try {
    const aiResult = await parseDrawCommandsWithAi({ prompt, document, width, height, canvasImage, documentSummary });
    if (aiResult.ok && Array.isArray(aiResult.parsed) && aiResult.parsed.length > 0) {
      return {
        parsedCommands: aiResult.parsed,
        parserMeta: {
          mode: aiResult.mode,
          provider: aiResult.provider,
          fallbackUsed: false,
          message: aiResult.message || "",
          reason: null,
        },
      };
    }

    return {
      parsedCommands: buildSafeFallbackCommands(prompt, document, width, height),
      parserMeta: {
        mode: "fallback",
        provider: aiResult.provider || "alibaba",
        fallbackUsed: true,
        message: aiResult.detail || aiResult.message || "",
        reason: aiResult.reason || "ai-unavailable",
      },
    };
  } catch (error) {
    return {
      parsedCommands: buildSafeFallbackCommands(prompt, document, width, height),
      parserMeta: {
        mode: "fallback",
        provider: "alibaba",
        fallbackUsed: true,
        message: error.message || "",
        reason: error.message || "ai-parser-error",
      },
    };
  }
}

function buildSafeFallbackCommands(prompt, document, width, height) {
  const normalized = normalizePrompt(prompt);
  if (!normalized) {
    return [];
  }

  const elements = Array.isArray(document?.elements) ? document.elements : [];
  const latestRect = findLatestByType(elements, "rect");
  const latestStar = findLatestByType(elements, "star");
  const canvasWidth = Number(width) || document?.canvas?.width || 1000;
  const canvasHeight = Number(height) || document?.canvas?.height || 760;

  if (matchesAny(normalized, ["取消刚刚的撤回", "反撤回", "恢复刚刚的撤回", "重做", "恢复上一步"])) {
    return [{ type: "redo" }];
  }

  if (matchesAny(normalized, ["撤销", "撤回", "回退", "上一步"])) {
    return [{ type: "undo" }];
  }

  if (matchesAny(normalized, ["清空画布", "重置画布", "重新开始", "清空"])) {
    return [{ type: "reset" }];
  }

  if (matchesAny(normalized, ["导出图片", "保存图片", "下载图片", "导出画布"])) {
    return [
      {
        type: "invalid_operation",
        message: "这是导出操作，请使用前端的导出图片按钮。",
      },
    ];
  }

  if (containsRectCreate(normalized)) {
    return [
      {
        type: "create_element",
        element: {
          name: "矩形",
          type: "rect",
          x: clamp(180, 0, canvasWidth - 180),
          y: clamp(220, 0, canvasHeight - 120),
          width: 180,
          height: 120,
          fill: "#d86c3d",
          stroke: "#2e2418",
          strokeWidth: 2,
        },
      },
    ];
  }

  if (containsRectRedUpdate(normalized)) {
    if (!latestRect) {
      return [{ type: "invalid_operation", message: "当前画布里还没有可修改颜色的矩形。" }];
    }
    return [{ type: "update_element", target: { id: latestRect.id }, changes: { fill: "#ef4444" } }];
  }

  if (containsStarCreateOnRight(normalized)) {
    const base = latestRect || { x: 180, y: 220, width: 180, height: 120 };
    return [
      {
        type: "create_element",
        element: {
          name: "五角星",
          type: "star",
          x: clamp(Math.round(base.x + base.width + 40), 0, Math.max(0, canvasWidth - 140)),
          y: clamp(Math.round(base.y + Math.max(0, (base.height - 140) / 2)), 0, Math.max(0, canvasHeight - 140)),
          width: 140,
          height: 140,
          fill: "#facc15",
          stroke: "#2e2418",
          strokeWidth: 2,
        },
      },
    ];
  }

  if (containsMoveRectAboveStar(normalized)) {
    if (!latestRect || !latestStar) {
      return [{ type: "invalid_operation", message: "需要先有矩形和五角星，才能完成这次移动。" }];
    }

    return [
      {
        type: "move_element",
        target: { id: latestRect.id },
        to: {
          x: clamp(Math.round(latestStar.x + (latestStar.width - latestRect.width) / 2), 0, Math.max(0, canvasWidth - latestRect.width)),
          y: clamp(Math.round(latestStar.y - latestRect.height - 24), 0, Math.max(0, canvasHeight - latestRect.height)),
        },
      },
    ];
  }

  return [];
}

function normalizePrompt(prompt) {
  return String(prompt || "")
    .trim()
    .replace(/\s+/g, "")
    .replace(/[，。、“”"'！？!?,.]/g, "");
}

function matchesAny(text, phrases) {
  return phrases.some((phrase) => text.includes(phrase));
}

function containsRectCreate(text) {
  return matchesAny(text, ["画一个矩形", "生成一个矩形", "创建一个矩形", "添加一个矩形", "画矩形", "创建矩形", "添加矩形"]);
}

function containsRectRedUpdate(text) {
  return text.includes("矩形") && matchesAny(text, ["红色", "红"]) && matchesAny(text, ["改", "换", "变", "涂"]);
}

function containsStarCreateOnRight(text) {
  return text.includes("五角星") && matchesAny(text, ["右边", "右侧", "右面"]) && matchesAny(text, ["画", "生成", "创建", "添加"]);
}

function containsMoveRectAboveStar(text) {
  return text.includes("矩形") && text.includes("五角星") && matchesAny(text, ["上方", "上边", "上面", "正上方"]) && matchesAny(text, ["移动", "移到", "放到", "挪到"]);
}

function findLatestByType(elements, type) {
  const matches = (Array.isArray(elements) ? elements : []).filter((item) => item.type === type);
  return matches.length ? matches[matches.length - 1] : null;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

module.exports = {
  resolveDrawCommands,
};
