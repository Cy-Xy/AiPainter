const crypto = require("node:crypto");
const { generateOrEditImage, normalizeSize } = require("./ai-image-service");

const HISTORY_LIMIT = 12;

const state = createInitialState();

function createInitialState() {
  return {
    currentIndex: -1,
    images: [],
    preferences: {
      width: 1000,
      height: 760,
    },
    updatedAt: Date.now(),
  };
}

function createImageEntry({
  prompt,
  mode,
  width,
  height,
  imageUrl,
  localFilePath,
  sourceImageUrl,
  requestId,
  referenceImageUrl,
  selection,
}) {
  return {
    id: crypto.randomUUID(),
    prompt,
    mode,
    width,
    height,
    imageUrl,
    localFilePath,
    sourceImageUrl,
    requestId,
    referenceImageUrl: referenceImageUrl || null,
    selection: selection || null,
    createdAt: Date.now(),
  };
}

function getCurrentImage() {
  if (state.currentIndex < 0 || state.currentIndex >= state.images.length) {
    return null;
  }

  return state.images[state.currentIndex];
}

function truncateFutureHistory() {
  if (state.currentIndex < state.images.length - 1) {
    state.images = state.images.slice(0, state.currentIndex + 1);
  }
}

function pushHistory(entry) {
  truncateFutureHistory();
  state.images.push(entry);

  if (state.images.length > HISTORY_LIMIT) {
    const overflow = state.images.length - HISTORY_LIMIT;
    state.images = state.images.slice(overflow);
  }

  state.currentIndex = state.images.length - 1;
  state.updatedAt = Date.now();
}

function setPreferences(width, height) {
  const nextSize = normalizeSize(width, height);
  state.preferences.width = nextSize.width;
  state.preferences.height = nextSize.height;
}

function toClientImage(item, active) {
  if (!item) return null;

  return {
    id: item.id,
    prompt: item.prompt,
    mode: item.mode,
    width: item.width,
    height: item.height,
    imageUrl: item.imageUrl,
    sourceImageUrl: item.sourceImageUrl,
    requestId: item.requestId,
    referenceImageUrl: item.referenceImageUrl,
    selection: item.selection,
    createdAt: item.createdAt,
    active,
  };
}

function getSnapshot() {
  return {
    currentIndex: state.currentIndex,
    historyLength: state.images.length,
    currentImage: toClientImage(getCurrentImage(), true),
    images: state.images.map((item, index) => toClientImage(item, index === state.currentIndex)),
    preferences: { ...state.preferences },
    updatedAt: state.updatedAt,
  };
}

async function generateImage({ prompt, width, height }) {
  setPreferences(width, height);
  const imageResult = await generateOrEditImage({
    prompt,
    width: state.preferences.width,
    height: state.preferences.height,
  });

  if (!imageResult.ok) {
    return {
      ok: false,
      message: imageResult.detail || "图片生成失败，请检查模型配置。",
      error: imageResult,
      state: getSnapshot(),
    };
  }

  const entry = createImageEntry({
    prompt,
    mode: "generate",
    width: imageResult.width,
    height: imageResult.height,
    imageUrl: imageResult.imageUrl,
    localFilePath: imageResult.localFilePath,
    sourceImageUrl: imageResult.sourceImageUrl,
    requestId: imageResult.requestId,
  });

  pushHistory(entry);

  return {
    ok: true,
    message: "已生成新图片。",
    state: getSnapshot(),
  };
}

async function editImage({ prompt, width, height, selection }) {
  const current = getCurrentImage();
  if (!current) {
    return {
      ok: false,
      message: "还没有可编辑的图片，请先生成第一张图片。",
      state: getSnapshot(),
    };
  }

  setPreferences(width, height);
  const imageResult = await generateOrEditImage({
    prompt,
    width: state.preferences.width,
    height: state.preferences.height,
    referenceImageUrl: current.sourceImageUrl || current.imageUrl,
    referenceImageFilePath: current.localFilePath,
    selection,
  });

  if (!imageResult.ok) {
    return {
      ok: false,
      message: imageResult.detail || "图片编辑失败，请检查模型配置或输入描述。",
      error: imageResult,
      state: getSnapshot(),
    };
  }

  const entry = createImageEntry({
    prompt,
    mode: "edit",
    width: imageResult.width,
    height: imageResult.height,
    imageUrl: imageResult.imageUrl,
    localFilePath: imageResult.localFilePath,
    sourceImageUrl: imageResult.sourceImageUrl,
    requestId: imageResult.requestId,
    referenceImageUrl: current.imageUrl,
    selection: selection || null,
  });

  pushHistory(entry);

  return {
    ok: true,
    message: selection ? "已按选区修改当前图片。" : "已基于当前图片生成修改版本。",
    state: getSnapshot(),
  };
}

function undo() {
  if (state.currentIndex <= 0) {
    return {
      ok: false,
      message: "已经没有更早的图片可以撤销了。",
      state: getSnapshot(),
    };
  }

  state.currentIndex -= 1;
  state.updatedAt = Date.now();
  return {
    ok: true,
    message: "已撤销到上一张图片。",
    state: getSnapshot(),
  };
}

function redo() {
  if (state.currentIndex >= state.images.length - 1) {
    return {
      ok: false,
      message: "已经没有可恢复的后续图片了。",
      state: getSnapshot(),
    };
  }

  state.currentIndex += 1;
  state.updatedAt = Date.now();
  return {
    ok: true,
    message: "已恢复到下一张图片。",
    state: getSnapshot(),
  };
}

function resetSession() {
  state.currentIndex = -1;
  state.images = [];
  state.updatedAt = Date.now();

  return {
    ok: true,
    message: "已清空当前会话历史。",
    state: getSnapshot(),
  };
}

module.exports = {
  getSnapshot,
  generateImage,
  editImage,
  undo,
  redo,
  resetSession,
};
