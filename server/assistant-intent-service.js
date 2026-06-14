const OpenAI = require("openai");
const { getRuntimeConfig } = require("./runtime-config");

const ALLOWED_ACTIONS = new Set([
  "draw_command",
  "image_generate",
  "image_edit",
  "undo",
  "redo",
  "reset",
  "export_image",
  "invalid",
]);

function buildIntentSystemPrompt() {
  return [
    "You classify user intent for a local AI painting tool.",
    "Return JSON only. No markdown.",
    'The top-level object must be {"action":"...", "message":"..."}',
    "Allowed actions are: draw_command, image_generate, image_edit, undo, redo, reset, export_image, invalid.",
    "Use undo for 撤销/撤回/回退, redo for 重做/反撤回/恢复刚刚的撤回, reset for 清空画布/重新开始, export_image for 导出图片/保存图片/下载图片.",
    "Use draw_command for vector-element editing instructions such as create, move, recolor, resize, replace, and delete.",
    "Use image_generate for text-to-image generation requests.",
    "Use image_edit for requests to modify the current image result.",
    "If the request is ambiguous or unsupported, return invalid with a short message.",
  ].join(" ");
}

function normalizeAction(action, { mode, hasCurrentImage }) {
  const value = String(action || "").trim();
  if (!ALLOWED_ACTIONS.has(value)) {
    return "invalid";
  }

  if (value === "image_edit" && !hasCurrentImage) {
    return "image_generate";
  }

  if (value === "image_generate" && mode === "draw" && hasCurrentImage) {
    return "image_edit";
  }

  return value;
}

function fallbackInterpretAssistantAction({ prompt, mode, hasCurrentImage }) {
  const normalized = normalizePrompt(prompt);

  if (!normalized) {
    return {
      ok: false,
      action: "invalid",
      message: "请输入指令后再提交。",
    };
  }

  if (matchesAny(normalized, ["取消刚刚的撤回", "反撤回", "恢复刚刚的撤回", "重做", "恢复上一步"])) {
    return { ok: true, action: "redo", message: "已使用本地兜底识别为重做操作。" };
  }

  if (matchesAny(normalized, ["撤销", "撤回", "回退", "上一步"])) {
    return { ok: true, action: "undo", message: "已使用本地兜底识别为撤回操作。" };
  }

  if (matchesAny(normalized, ["导出图片", "保存图片", "下载图片", "导出画布"])) {
    return { ok: true, action: "export_image", message: "已使用本地兜底识别为导出操作。" };
  }

  if (matchesAny(normalized, ["清空画布", "重置画布", "重新开始", "清空当前模式", "重置当前模式"])) {
    return { ok: true, action: "reset", message: "已使用本地兜底识别为重置操作。" };
  }

  if (matchesAny(normalized, ["生图", "生成图片", "生成一张图", "图片编辑", "修改图片", "编辑图片"])) {
    if (matchesAny(normalized, ["修改", "编辑"]) && hasCurrentImage) {
      return { ok: true, action: "image_edit", message: "已使用本地兜底识别为图片编辑操作。" };
    }
    return { ok: true, action: "image_generate", message: "已使用本地兜底识别为图片生成操作。" };
  }

  return {
    ok: true,
    action: mode === "image" && hasCurrentImage ? "image_edit" : "draw_command",
    message: "已使用本地兜底识别为绘图操作。",
  };
}

async function interpretAssistantAction({ prompt, mode, hasCurrentImage }) {
  const cleanedPrompt = String(prompt || "").trim();
  if (!cleanedPrompt) {
    return {
      ok: false,
      action: "invalid",
      message: "请输入指令后再提交。",
    };
  }

  const runtimeConfig = getRuntimeConfig();
  const activeProvider = runtimeConfig.provider || "alibaba";

  if (!runtimeConfig.chatBaseURL || !runtimeConfig.chatModel || !runtimeConfig.apiKey) {
    return {
      ...fallbackInterpretAssistantAction({ prompt, mode, hasCurrentImage }),
      provider: activeProvider,
      reason: "config-not-ready",
      fallbackUsed: true,
    };
  }

  const client = new OpenAI({
    apiKey: runtimeConfig.apiKey,
    baseURL: runtimeConfig.chatBaseURL,
  });

  const completion = await client.chat.completions.create({
    model: runtimeConfig.chatModel,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: buildIntentSystemPrompt() },
      {
        role: "user",
        content: JSON.stringify({
          prompt: cleanedPrompt,
          currentMode: mode === "image" ? "image" : "draw",
          hasCurrentImage: Boolean(hasCurrentImage),
        }),
      },
    ],
  });

  try {
    const content = completion.choices?.[0]?.message?.content || "{}";
    const payload = JSON.parse(content);
    const action = normalizeAction(payload.action, {
      mode,
      hasCurrentImage: Boolean(hasCurrentImage),
    });

    if (action === "invalid") {
      return {
        ...fallbackInterpretAssistantAction({ prompt, mode, hasCurrentImage }),
        provider: activeProvider,
        reason: "invalid-model-intent",
        fallbackUsed: true,
      };
    }

    return {
      ok: true,
      provider: activeProvider,
      action,
      message: String(payload.message || ""),
      fallbackUsed: false,
    };
  } catch (error) {
    return {
      ...fallbackInterpretAssistantAction({ prompt, mode, hasCurrentImage }),
      provider: activeProvider,
      reason: error.message || "intent-parse-error",
      fallbackUsed: true,
    };
  }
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

module.exports = {
  interpretAssistantAction,
};
