const DEFAULT_PROVIDER = "alibaba";

const PROVIDER_PRESETS = {
  alibaba: {
    label: "阿里云百炼",
    chatBaseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    chatModel: "qwen-max",
    imageModel: "wan2.7-image-pro",
    imageGenerationURL: "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation",
  },
  custom: {
    label: "自定义 OpenAI 兼容服务",
    chatBaseURL: "",
    chatModel: "",
    imageModel: "",
    imageGenerationURL: "",
  },
};

const runtimeConfig = createDefaultConfig();

function createDefaultConfig() {
  const preset = PROVIDER_PRESETS[DEFAULT_PROVIDER];
  return {
    provider: DEFAULT_PROVIDER,
    chatBaseURL: preset.chatBaseURL,
    apiKey: "",
    chatModel: preset.chatModel,
    imageModel: preset.imageModel,
    imageGenerationURL: preset.imageGenerationURL,
  };
}

function sanitizeText(value, fallback = "") {
  return String(value ?? fallback).trim();
}

function getPreset(name) {
  return PROVIDER_PRESETS[name] || null;
}

function applyPreset(name, preserveApiKey = true) {
  const preset = getPreset(name);
  if (!preset) return getRuntimeConfig();

  const previousKey = runtimeConfig.apiKey;
  runtimeConfig.provider = name;
  runtimeConfig.chatBaseURL = preset.chatBaseURL;
  runtimeConfig.chatModel = preset.chatModel;
  runtimeConfig.imageModel = preset.imageModel;
  runtimeConfig.imageGenerationURL = preset.imageGenerationURL;
  runtimeConfig.apiKey = preserveApiKey ? previousKey : "";

  return getRuntimeConfig();
}

function updateRuntimeConfig(input = {}) {
  const nextProvider = sanitizeText(input.provider, runtimeConfig.provider || DEFAULT_PROVIDER);
  if (nextProvider !== runtimeConfig.provider && getPreset(nextProvider)) {
    applyPreset(nextProvider);
  }

  runtimeConfig.provider = getPreset(nextProvider) ? nextProvider : "custom";
  runtimeConfig.chatBaseURL = sanitizeText(input.chatBaseURL, runtimeConfig.chatBaseURL);
  runtimeConfig.apiKey = sanitizeText(input.apiKey, runtimeConfig.apiKey);
  runtimeConfig.chatModel = sanitizeText(input.chatModel, runtimeConfig.chatModel);
  runtimeConfig.imageModel = sanitizeText(input.imageModel, runtimeConfig.imageModel);
  runtimeConfig.imageGenerationURL = sanitizeText(input.imageGenerationURL, runtimeConfig.imageGenerationURL);

  return getRuntimeConfig();
}

function getRuntimeConfig() {
  return {
    provider: runtimeConfig.provider,
    chatBaseURL: runtimeConfig.chatBaseURL,
    apiKey: runtimeConfig.apiKey,
    chatModel: runtimeConfig.chatModel,
    imageModel: runtimeConfig.imageModel,
    imageGenerationURL: runtimeConfig.imageGenerationURL,
  };
}

function getRuntimeConfigPayload() {
  return {
    config: getRuntimeConfig(),
    presets: Object.entries(PROVIDER_PRESETS).map(([key, preset]) => ({
      key,
      label: preset.label,
      defaults: {
        chatBaseURL: preset.chatBaseURL,
        chatModel: preset.chatModel,
        imageModel: preset.imageModel,
        imageGenerationURL: preset.imageGenerationURL,
      },
    })),
  };
}

module.exports = {
  applyPreset,
  getRuntimeConfig,
  getRuntimeConfigPayload,
  updateRuntimeConfig,
};
