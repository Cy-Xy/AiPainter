const OpenAI = require("openai");
const { loadAiConfig, CONFIG_FILE } = require("./config-loader");

function buildSceneSystemPrompt() {
  return [
    "You create structured canvas drawing plans for an AI voice drawing tool.",
    "Return JSON only. No markdown.",
    "The top-level object must contain title, summary, background, and shapes.",
    "Background must be a solid fill or a linear gradient.",
    "Allowed shape types: rect, circle, ellipse, line, polyline, polygon, text.",
    "Every shape must include id, groupId, kind, label, type.",
    "Composite shapes of one object should share the same groupId.",
    "Each editable object must have its own unique groupId.",
    "Do not put multiple buildings, cars, trees, people, clouds, or other separate objects into one shared groupId.",
    "Use coordinates for an 800x600 canvas.",
    "Prioritize recognizable objects and readable illustration composition over abstract art.",
    "Use closed shapes, silhouette details, windows, trunks, leaves, outlines, and layered forms so objects look concrete.",
    "Allowed style fields: fill, stroke, strokeWidth, opacity, radius, shadowColor, shadowBlur, fontSize, fontWeight, align, baseline.",
    "For polygon and polyline use points: [[x,y],[x,y]].",
    "Do not use unsupported fields.",
  ].join(" ");
}

function buildPatchSystemPrompt() {
  return [
    "You create local canvas patch plans for an AI drawing editor.",
    "Return JSON only. No markdown.",
    "The top-level object must contain mode, summary, and shapes. It may contain background when the user is editing sky or ground.",
    "mode must be either replace-group or append.",
    "Allowed shape types: rect, circle, ellipse, line, polyline, polygon, text.",
    "Every shape must include id, groupId, kind, label, type.",
    "If you are redrawing one object, use only one object group in the output.",
    "When replacing one object, make the result more concrete and recognizable, not abstract.",
    "Stay close to the target bounds and preserve the rest of the scene.",
    "Use coordinates for an 800x600 canvas.",
    "Do not redraw the whole image. Only output the local patch.",
  ].join(" ");
}

async function createClient() {
  const loaded = loadAiConfig();
  const activeProvider = loaded.config.activeProvider;
  const providerConfig = loaded.config.providers?.[activeProvider];

  if (!loaded.ready || !providerConfig || !providerConfig.enabled || !providerConfig.apiKey || providerConfig.apiKey.includes("REPLACE_WITH")) {
    return {
      ok: false,
      provider: activeProvider || "alibaba",
      detail: `Please update ${CONFIG_FILE} with a valid Alibaba Cloud API key.`,
    };
  }

  return {
    ok: true,
    provider: activeProvider,
    client: new OpenAI({
      apiKey: providerConfig.apiKey,
      baseURL: providerConfig.baseURL,
    }),
    model: providerConfig.model,
  };
}

async function callPlanner(systemPrompt, payload) {
  const prepared = await createClient();
  if (!prepared.ok) {
    return prepared;
  }

  const completion = await prepared.client.chat.completions.create({
    model: prepared.model,
    temperature: 0.5,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: JSON.stringify(payload) },
    ],
    response_format: { type: "json_object" },
  });

  const content = completion.choices?.[0]?.message?.content || "{}";
  return {
    ok: true,
    provider: prepared.provider,
    payload: JSON.parse(content),
  };
}

async function planSceneDrawing(prompt, sceneMeta = {}) {
  const cleanedPrompt = String(prompt || "").trim();
  if (!cleanedPrompt) {
    return {
      ok: false,
      provider: "none",
      reason: "empty-prompt",
      detail: "The drawing planner requires a prompt.",
    };
  }

  const result = await callPlanner(buildSceneSystemPrompt(), {
    prompt: cleanedPrompt,
    sceneMeta,
    canvas: { width: 800, height: 600 },
  });

  if (!result.ok) {
    return {
      ok: false,
      provider: result.provider || "alibaba",
      reason: "config-not-ready",
      detail: result.detail,
    };
  }

  return {
    ok: true,
    provider: result.provider,
    plan: result.payload.plan || result.payload,
  };
}

async function planScenePatch(prompt, patchContext = {}) {
  const cleanedPrompt = String(prompt || "").trim();
  if (!cleanedPrompt) {
    return {
      ok: false,
      provider: "none",
      reason: "empty-prompt",
      detail: "The patch planner requires a prompt.",
    };
  }

  const result = await callPlanner(buildPatchSystemPrompt(), {
    prompt: cleanedPrompt,
    patchContext,
    canvas: { width: 800, height: 600 },
  });

  if (!result.ok) {
    return {
      ok: false,
      provider: result.provider || "alibaba",
      reason: "config-not-ready",
      detail: result.detail,
    };
  }

  return {
    ok: true,
    provider: result.provider,
    patch: result.payload.patch || result.payload,
  };
}

module.exports = {
  planSceneDrawing,
  planScenePatch,
};
