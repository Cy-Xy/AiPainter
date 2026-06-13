const OpenAI = require("openai");
const { loadAiConfig, CONFIG_FILE } = require("./config-loader");

function buildSystemPrompt() {
  return [
    "You are a command parser for an AI voice drawing tool.",
    "Convert a user's Chinese instruction into a JSON array of command objects.",
    "Return JSON only. No markdown.",
    "Each object must contain an intent field.",
    "Supported intents: generate, redraw-part, add, remove, adjust-color, scale-object, move-object, undo, redo, reset, help, empty.",
    "Optional fields: objectType, target, amount, color, direction, prompt.",
    "Valid objectType values: tree, house, mountain, cloud, sun, moon, bird, river, person, cat, car, building, star.",
    "Valid target values: sky, ground, all.",
    "Valid color values: blue, red, yellow, white, green, pink, purple, orange, dark.",
    "Valid direction values: left, right, up, down.",
    "Use generate for whole-scene creation or complete replacement requests.",
    "Use redraw-part for local refinement requests such as re-drawing only one object, one area, or a small part of the image.",
    "For generate and redraw-part intents, preserve the original request in prompt.",
    "If there are multiple actionable commands in one sentence, return multiple objects in order.",
    "If the request is blank return [{\"intent\":\"empty\",\"prompt\":\"\"}].",
  ].join(" ");
}

async function parseCommandsWithAi(text) {
  const prompt = String(text || "").trim();
  if (!prompt) {
    return {
      ok: true,
      provider: "none",
      parsed: [{ intent: "empty", prompt }],
      mode: "blank",
    };
  }

  const loaded = loadAiConfig();
  const activeProvider = loaded.config.activeProvider;
  const providerConfig = loaded.config.providers?.[activeProvider];

  if (!loaded.ready || !providerConfig || !providerConfig.enabled || !providerConfig.apiKey || providerConfig.apiKey.includes("REPLACE_WITH")) {
    return {
      ok: false,
      provider: activeProvider || "alibaba",
      reason: "config-not-ready",
      detail: `Please create ${CONFIG_FILE} and fill in a valid API key.`,
    };
  }

  const client = new OpenAI({
    apiKey: providerConfig.apiKey,
    baseURL: providerConfig.baseURL,
  });

  const completion = await client.chat.completions.create({
    model: providerConfig.model,
    temperature: 0.1,
    messages: [
      { role: "system", content: buildSystemPrompt() },
      { role: "user", content: prompt },
    ],
    response_format: { type: "json_object" },
  });

  const content = completion.choices?.[0]?.message?.content || "{}";
  const parsedPayload = JSON.parse(content);
  const commands = Array.isArray(parsedPayload.commands)
    ? parsedPayload.commands
    : Array.isArray(parsedPayload)
      ? parsedPayload
      : [];

  if (!commands.length) {
    return {
      ok: false,
      provider: activeProvider,
      reason: "empty-ai-result",
      detail: "AI parser returned no commands.",
    };
  }

  return {
    ok: true,
    provider: activeProvider,
    parsed: commands.map((item) => ({
      ...item,
      prompt: item.prompt || prompt,
    })),
    mode: "ai",
  };
}

module.exports = {
  parseCommandsWithAi,
};
