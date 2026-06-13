const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { loadAiConfig, CONFIG_FILE } = require("./config-loader");

const GENERATED_DIR = path.join(__dirname, "..", "public", "generated");

function ensureGeneratedDir() {
  if (!fs.existsSync(GENERATED_DIR)) {
    fs.mkdirSync(GENERATED_DIR, { recursive: true });
  }
}

function sanitizeDimension(value, fallback, min, max) {
  const numeric = Number.parseInt(value, 10);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, numeric));
}

function normalizeSize(width, height) {
  return {
    width: sanitizeDimension(width, 1000, 256, 2048),
    height: sanitizeDimension(height, 760, 256, 2048),
  };
}

function encodeLocalImageAsDataUrl(filePath) {
  const buffer = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mimeType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

function buildAlibabaPayload({ prompt, width, height, referenceImageUrl, referenceImageFilePath, selection }) {
  const { width: safeWidth, height: safeHeight } = normalizeSize(width, height);
  const content = [];

  if (referenceImageFilePath && fs.existsSync(referenceImageFilePath)) {
    content.push({ image: encodeLocalImageAsDataUrl(referenceImageFilePath) });
  } else if (referenceImageUrl) {
    content.push({ image: referenceImageUrl });
  }

  content.push({ text: prompt });

  const parameters = {
    n: 1,
    watermark: false,
    thinking_mode: true,
    size: `${safeWidth}*${safeHeight}`,
  };

  if (
    selection &&
    Number.isFinite(selection.x) &&
    Number.isFinite(selection.y) &&
    Number.isFinite(selection.width) &&
    Number.isFinite(selection.height)
  ) {
    parameters.bbox_list = [
      {
        x: Math.max(0, Math.round(selection.x)),
        y: Math.max(0, Math.round(selection.y)),
        width: Math.max(1, Math.round(selection.width)),
        height: Math.max(1, Math.round(selection.height)),
      },
    ];
  }

  return {
    model: "wan2.7-image-pro",
    input: {
      messages: [
        {
          role: "user",
          content,
        },
      ],
    },
    parameters,
  };
}

async function downloadImageToLocalFile(imageUrl) {
  ensureGeneratedDir();

  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error(`Failed to download generated image: HTTP ${response.status}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const ext = guessImageExtension(response.headers.get("content-type"), imageUrl);
  const filename = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
  const filePath = path.join(GENERATED_DIR, filename);
  fs.writeFileSync(filePath, buffer);

  return {
    filePath,
    publicUrl: `/generated/${filename}`,
  };
}

function guessImageExtension(contentType, imageUrl) {
  if (typeof contentType === "string") {
    if (contentType.includes("png")) return "png";
    if (contentType.includes("webp")) return "webp";
    if (contentType.includes("jpeg")) return "jpg";
  }

  const url = String(imageUrl || "").toLowerCase();
  if (url.includes(".png")) return "png";
  if (url.includes(".webp")) return "webp";
  return "jpg";
}

function extractImageUrl(payload) {
  const direct = payload.output?.choices?.[0]?.message?.content?.find((item) => item?.image)?.image;
  if (direct) return direct;

  const taskResults = payload.output?.task_status === "SUCCEEDED" ? payload.output?.results : null;
  if (Array.isArray(taskResults) && taskResults[0]?.url) {
    return taskResults[0].url;
  }

  return null;
}

async function generateOrEditImage({ prompt, width, height, referenceImageUrl, referenceImageFilePath, selection }) {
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
      provider: activeProvider || "alibaba",
      reason: "config-not-ready",
      detail: `请先在 ${CONFIG_FILE} 中填写可用的阿里云 API Key。`,
    };
  }

  const payload = buildAlibabaPayload({
    prompt,
    width,
    height,
    referenceImageUrl,
    referenceImageFilePath,
    selection,
  });

  const response = await fetch(providerConfig.imageGenerationURL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${providerConfig.apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  const result = await response.json();

  if (!response.ok || result.code) {
    return {
      ok: false,
      provider: activeProvider,
      reason: result.code || `http-${response.status}`,
      detail: result.message || "图片生成请求失败。",
    };
  }

  const remoteImageUrl = extractImageUrl(result);
  if (!remoteImageUrl) {
    return {
      ok: false,
      provider: activeProvider,
      reason: "missing-image-url",
      detail: "模型响应中没有返回可用的图片地址。",
    };
  }

  const localImage = await downloadImageToLocalFile(remoteImageUrl);
  const { width: safeWidth, height: safeHeight } = normalizeSize(width, height);

  return {
    ok: true,
    provider: activeProvider,
    imageUrl: localImage.publicUrl,
    localFilePath: localImage.filePath,
    sourceImageUrl: remoteImageUrl,
    requestId: result.request_id || null,
    width: safeWidth,
    height: safeHeight,
  };
}

module.exports = {
  GENERATED_DIR,
  normalizeSize,
  generateOrEditImage,
};
