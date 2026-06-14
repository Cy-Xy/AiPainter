const OpenAI = require("openai");
const { loadAiConfig, CONFIG_FILE } = require("./config-loader");
const { summarizeDocument } = require("./drawing-engine");

function buildDrawCommandSystemPrompt() {
  return [
    "You are a command planner for an AI drawing tool that works like a primitive vector editor.",
    "Return JSON only. No markdown.",
    'The top-level object must be {"commands": [...], "message": "..."}.',
    "Supported command types are: reset_document, set_background, create_element, update_element, move_element, stretch_element, delete_element, undo, redo, reset.",
    "For create_element, provide an element object with name, type, x, y, width, height, fill, stroke, strokeWidth, opacity.",
    "Supported element types are: rect, circle, ellipse, triangle, line, text.",
    "For text elements, also provide text and fontSize.",
    "For update_element, provide target and changes.",
    "Target should prefer an existing element id or name from the current document summary when possible.",
    "For move_element, use target and to:{x,y}.",
    "For stretch_element, use target, axis:'x' or 'y', and percent.",
    "If the user wants a brand new drawing or complete replacement, start with reset_document and then create multiple elements.",
    "If the user asks to undo, redo, or reset, return only that single command.",
    "Prefer concrete, drawable plans built from primitive shapes instead of abstract descriptions.",
    "Use the current canvas width and height provided in the input.",
  ].join(" ");
}

async function parseDrawCommandsWithAi({ prompt, document, width, height }) {
  const cleanedPrompt = String(prompt || "").trim();
  if (!cleanedPrompt) {
    return {
      ok: true,
      mode: "blank",
      provider: "none",
      parsed: [],
      message: "",
    };
  }

  const loaded = loadAiConfig();
  const activeProvider = loaded.config.activeProvider;
  const providerConfig = loaded.config.providers?.[activeProvider];

  if (
    !loaded.ready ||
    !providerConfig ||
    !providerConfig.enabled ||
    !providerConfig.apiKey ||
    String(providerConfig.apiKey).includes("REPLACE_WITH")
  ) {
    return {
      ok: false,
      mode: "rule",
      provider: activeProvider || "alibaba",
      reason: "config-not-ready",
      detail: `请先在 ${CONFIG_FILE} 中填写可用的阿里云 API Key。`,
    };
  }

  const client = new OpenAI({
    apiKey: providerConfig.apiKey,
    baseURL: providerConfig.baseURL,
  });

  const completion = await client.chat.completions.create({
    model: providerConfig.model,
    temperature: 0.25,
    messages: [
      { role: "system", content: buildDrawCommandSystemPrompt() },
      {
        role: "user",
        content: JSON.stringify({
          prompt: cleanedPrompt,
          canvas: { width, height },
          currentDocument: summarizeDocument(document),
        }),
      },
    ],
    response_format: { type: "json_object" },
  });

  const content = completion.choices?.[0]?.message?.content || "{}";
  const payload = JSON.parse(content);
  const commands = Array.isArray(payload.commands) ? payload.commands : [];

  if (!commands.length) {
    return {
      ok: false,
      mode: "rule",
      provider: activeProvider,
      reason: "empty-ai-result",
      detail: "AI 没有返回可执行的绘图命令。",
    };
  }

  return {
    ok: true,
    mode: "ai",
    provider: activeProvider,
    parsed: commands,
    message: payload.message || "",
  };
}

function parseDrawCommandsWithRules(prompt) {
  const cleanedPrompt = String(prompt || "").trim();
  const normalized = cleanedPrompt.replace(/\s+/g, "");
  if (!normalized) return [];

  if (/(撤销|回退|上一步)/.test(normalized)) {
    return [{ type: "undo" }];
  }

  if (/(重做|恢复)/.test(normalized)) {
    return [{ type: "redo" }];
  }

  if (/(清空|重置|重新开始)/.test(normalized)) {
    return [{ type: "reset" }];
  }

  if (/(背景|画布)/.test(normalized) && /(改成|换成|填充|颜色)/.test(normalized)) {
    const backgroundColor = detectColor(normalized);
    if (backgroundColor) {
      return [{ type: "set_background", fill: backgroundColor }];
    }
  }

  if (/(生成一张|生成一个场景|绘制一幅|画一个场景|画一幅)/.test(normalized)) {
    return buildSceneCommandsFromPrompt(cleanedPrompt);
  }

  const primitiveType = detectPrimitiveType(normalized);
  if (/(添加|创建|新增|画一个|加一个)/.test(normalized) && primitiveType) {
    const size = defaultSize(primitiveType);
    return [
      {
        type: "create_element",
        element: {
          name: detectElementName(normalized) || defaultElementName(primitiveType),
          type: primitiveType,
          x: detectCoordinate(normalized, "x") ?? 180,
          y: detectCoordinate(normalized, "y") ?? 180,
          width: detectSize(normalized, "width") ?? size.width,
          height: detectSize(normalized, "height") ?? size.height,
          fill: detectColor(normalized) || defaultFill(primitiveType),
          stroke: "#2e2418",
          strokeWidth: primitiveType === "line" ? 4 : 2,
          text: primitiveType === "text" ? detectQuotedText(cleanedPrompt) || "文本" : undefined,
          fontSize: primitiveType === "text" ? 28 : undefined,
        },
      },
    ];
  }

  if (/(移动|挪到|放到|拖到)/.test(normalized)) {
    return [
      {
        type: "move_element",
        target: {
          name: detectElementName(normalized),
          type: primitiveType,
        },
        to: {
          x: detectCoordinate(normalized, "x") ?? 240,
          y: detectCoordinate(normalized, "y") ?? 240,
        },
      },
    ];
  }

  if (/(填充|涂成|改成|换成).*(红|橙|黄|绿|蓝|紫|粉|白|黑|灰|棕|青|米色)/.test(normalized)) {
    const fill = detectColor(normalized);
    if (fill) {
      return [
        {
          type: "update_element",
          target: {
            name: detectElementName(normalized),
            type: primitiveType,
          },
          changes: { fill },
        },
      ];
    }
  }

  if (/(水平拉伸|横向拉伸|拉宽)/.test(normalized)) {
    return [
      {
        type: "stretch_element",
        target: {
          name: detectElementName(normalized),
          type: primitiveType,
        },
        axis: "x",
        percent: detectPercent(normalized) ?? 20,
      },
    ];
  }

  if (/(垂直拉伸|纵向拉伸|拉高)/.test(normalized)) {
    return [
      {
        type: "stretch_element",
        target: {
          name: detectElementName(normalized),
          type: primitiveType,
        },
        axis: "y",
        percent: detectPercent(normalized) ?? 20,
      },
    ];
  }

  if (/(删除|移除|去掉)/.test(normalized)) {
    return [
      {
        type: "delete_element",
        target: {
          name: detectElementName(normalized),
          type: primitiveType,
        },
      },
    ];
  }

  return [];
}

function buildSceneCommandsFromPrompt(prompt) {
  const normalized = String(prompt || "").replace(/\s+/g, "");
  const commands = [
    {
      type: "reset_document",
      title: sceneTitle(normalized),
      background: sceneBackground(normalized),
    },
  ];

  if (/(天空|日落|黄昏|海边|城市|森林)/.test(normalized)) {
    commands.push({
      type: "create_element",
      element: {
        name: "天空区域",
        type: "rect",
        x: 0,
        y: 0,
        width: 1000,
        height: 420,
        fill: sceneBackground(normalized),
        stroke: sceneBackground(normalized),
        strokeWidth: 0,
      },
    });
  }

  if (/(日落|太阳)/.test(normalized)) {
    commands.push({
      type: "create_element",
      element: {
        name: "太阳",
        type: "circle",
        x: 760,
        y: 120,
        width: 110,
        height: 110,
        fill: "#facc15",
        stroke: "#e69b00",
        strokeWidth: 2,
      },
    });
  }

  if (/(森林|树)/.test(normalized)) {
    commands.push(
      {
        type: "create_element",
        element: {
          name: "树冠",
          type: "triangle",
          x: 180,
          y: 180,
          width: 160,
          height: 220,
          fill: "#2f855a",
          stroke: "#234e3a",
          strokeWidth: 2,
        },
      },
      {
        type: "create_element",
        element: {
          name: "树干",
          type: "rect",
          x: 235,
          y: 365,
          width: 50,
          height: 130,
          fill: "#8b5a2b",
          stroke: "#6b3e17",
          strokeWidth: 2,
        },
      },
    );
  }

  if (/(城市|楼|建筑)/.test(normalized)) {
    commands.push(
      {
        type: "create_element",
        element: {
          name: "建筑A",
          type: "rect",
          x: 160,
          y: 230,
          width: 130,
          height: 290,
          fill: "#44546a",
          stroke: "#273445",
          strokeWidth: 2,
        },
      },
      {
        type: "create_element",
        element: {
          name: "建筑B",
          type: "rect",
          x: 340,
          y: 180,
          width: 150,
          height: 340,
          fill: "#364152",
          stroke: "#202733",
          strokeWidth: 2,
        },
      },
      {
        type: "create_element",
        element: {
          name: "建筑C",
          type: "rect",
          x: 560,
          y: 250,
          width: 125,
          height: 270,
          fill: "#4b5563",
          stroke: "#1f2937",
          strokeWidth: 2,
        },
      },
    );
  }

  if (/(海边|海|湖)/.test(normalized)) {
    commands.push({
      type: "create_element",
      element: {
        name: "水面",
        type: "ellipse",
        x: 460,
        y: 520,
        width: 620,
        height: 180,
        fill: "#60a5fa",
        stroke: "#2563eb",
        strokeWidth: 2,
      },
    });
  }

  if (/(山|山峰)/.test(normalized)) {
    commands.push(
      {
        type: "create_element",
        element: {
          name: "山峰A",
          type: "triangle",
          x: 90,
          y: 210,
          width: 260,
          height: 260,
          fill: "#6b7280",
          stroke: "#4b5563",
          strokeWidth: 2,
        },
      },
      {
        type: "create_element",
        element: {
          name: "山峰B",
          type: "triangle",
          x: 330,
          y: 190,
          width: 300,
          height: 300,
          fill: "#4b5563",
          stroke: "#374151",
          strokeWidth: 2,
        },
      },
    );
  }

  commands.push({
    type: "create_element",
    element: {
      name: "说明标题",
      type: "text",
      x: 90,
      y: 640,
      width: 420,
      height: 48,
      fill: "#2e2418",
      stroke: "#2e2418",
      strokeWidth: 0,
      text: sceneTitle(normalized),
      fontSize: 34,
    },
  });

  if (commands.length === 2) {
    commands.push({
      type: "create_element",
      element: {
        name: "主视觉矩形",
        type: "rect",
        x: 180,
        y: 180,
        width: 240,
        height: 200,
        fill: "#d86c3d",
        stroke: "#2e2418",
        strokeWidth: 2,
      },
    });
  }

  return commands;
}

function sceneTitle(text) {
  if (/(城市|楼|建筑)/.test(text)) return "城市草图方案";
  if (/(森林|树)/.test(text)) return "森林草图方案";
  if (/(海边|海|湖)/.test(text)) return "水景草图方案";
  if (/(山|山峰)/.test(text)) return "山景草图方案";
  return "AI 绘图草图方案";
}

function sceneBackground(text) {
  if (/(夜景|夜晚)/.test(text)) return "#1f2a44";
  if (/(日落|黄昏)/.test(text)) return "#f4b183";
  if (/(森林|树)/.test(text)) return "#dcefd8";
  if (/(海边|海|湖)/.test(text)) return "#d8edf9";
  return "#f6f1e8";
}

function detectPrimitiveType(text) {
  const entries = [
    ["triangle", /(三角形|三角)/],
    ["circle", /(圆形|圆)/],
    ["ellipse", /椭圆/],
    ["rect", /(矩形|方块|长方形|正方形)/],
    ["line", /(线条|直线|线段)/],
    ["text", /(文字|文本|标题)/],
  ];

  const match = entries.find((entry) => entry[1].test(text));
  return match ? match[0] : null;
}

function detectColor(text) {
  const entries = [
    ["#ef4444", /(红|红色)/],
    ["#f97316", /(橙|橙色)/],
    ["#facc15", /(黄|黄色|金色)/],
    ["#22c55e", /(绿|绿色)/],
    ["#3b82f6", /(蓝|蓝色)/],
    ["#8b5cf6", /(紫|紫色)/],
    ["#ec4899", /(粉|粉色)/],
    ["#ffffff", /(白|白色)/],
    ["#111827", /(黑|黑色|深色)/],
    ["#9ca3af", /(灰|灰色)/],
    ["#8b5a2b", /(棕|棕色|褐色)/],
    ["#06b6d4", /(青|青色|湖蓝)/],
    ["#f6f1e8", /(米色|浅米色)/],
  ];

  const match = entries.find((entry) => entry[1].test(text));
  return match ? match[0] : null;
}

function detectPercent(text) {
  const match = text.match(/([0-9]{1,3})%/);
  return match ? Number(match[1]) : null;
}

function detectCoordinate(text, axis) {
  const match = text.match(/\(([0-9]{1,4})[,，]([0-9]{1,4})\)/);
  if (!match) return null;
  return axis === "x" ? Number(match[1]) : Number(match[2]);
}

function detectSize(text, kind) {
  const match = text.match(/宽([0-9]{1,4}).*高([0-9]{1,4})/);
  if (!match) return null;
  return kind === "width" ? Number(match[1]) : Number(match[2]);
}

function detectElementName(text) {
  const exactPattern = /(天空区域|水面|太阳|树冠|树干|建筑A|建筑B|建筑C|山峰A|山峰B|说明标题|主视觉矩形|矩形元素|圆形元素|椭圆元素|三角形元素|线条元素|文本元素)/;
  const exact = text.match(exactPattern);
  if (exact) return exact[1];

  const generic = text.match(/([\u4e00-\u9fa5A-Za-z0-9]+)(元素|矩形|圆形|椭圆|三角形|线条|文本)/);
  return generic ? `${generic[1]}${generic[2]}` : null;
}

function detectQuotedText(text) {
  const match = text.match(/["“”']([^"“”']+)["“”']/);
  return match ? match[1] : null;
}

function defaultElementName(type) {
  const names = {
    rect: "矩形元素",
    circle: "圆形元素",
    ellipse: "椭圆元素",
    triangle: "三角形元素",
    line: "线条元素",
    text: "文本元素",
  };
  return names[type] || "新元素";
}

function defaultSize(type) {
  const sizes = {
    rect: { width: 180, height: 120 },
    circle: { width: 120, height: 120 },
    ellipse: { width: 180, height: 110 },
    triangle: { width: 160, height: 150 },
    line: { width: 180, height: 8 },
    text: { width: 260, height: 48 },
  };
  return sizes[type] || { width: 120, height: 120 };
}

function defaultFill(type) {
  const fills = {
    rect: "#d86c3d",
    circle: "#3b82f6",
    ellipse: "#22c55e",
    triangle: "#f59e0b",
    line: "#2f6f6c",
    text: "#2e2418",
  };
  return fills[type] || "#d86c3d";
}

async function resolveDrawCommands({ prompt, document, width, height }) {
  try {
    const aiResult = await parseDrawCommandsWithAi({ prompt, document, width, height });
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

    const fallback = parseDrawCommandsWithRules(prompt);
    return {
      parsedCommands: fallback,
      parserMeta: {
        mode: "rule",
        provider: aiResult.provider || "alibaba",
        fallbackUsed: true,
        message: "",
        reason: aiResult.reason || "ai-unavailable",
      },
    };
  } catch (error) {
    return {
      parsedCommands: parseDrawCommandsWithRules(prompt),
      parserMeta: {
        mode: "rule",
        provider: "alibaba",
        fallbackUsed: true,
        message: "",
        reason: error.message || "ai-parser-error",
      },
    };
  }
}

module.exports = {
  resolveDrawCommands,
};
