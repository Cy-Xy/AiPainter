const crypto = require("node:crypto");
const { generateOrEditImage, normalizeSize } = require("./ai-image-service");
const {
  createEmptyDocument,
  createHistoryVersion,
  summarizeDocument,
  applyCanvasSize,
  applyCommands,
} = require("./drawing-engine");
const { resolveDrawCommands } = require("./draw-command-service");

const IMAGE_HISTORY_LIMIT = 12;
const DRAW_HISTORY_LIMIT = 20;

const state = createInitialState();

function createInitialState() {
  const preferences = { width: 1000, height: 760 };

  return {
    activeMode: "draw",
    preferences,
    imageSession: {
      currentIndex: -1,
      images: [],
    },
    drawSession: {
      currentIndex: 0,
      versions: [
        createHistoryVersion({
          prompt: "",
          summary: "等待新的绘图指令。",
          document: createEmptyDocument(preferences),
          commands: [],
          parserMeta: null,
        }),
      ],
    },
    updatedAt: Date.now(),
  };
}

function setPreferences(width, height) {
  const next = normalizeSize(width, height);
  state.preferences.width = next.width;
  state.preferences.height = next.height;
}

function setActiveMode(mode) {
  state.activeMode = mode === "image" ? "image" : "draw";
  state.updatedAt = Date.now();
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
  const session = state.imageSession;
  if (session.currentIndex < 0 || session.currentIndex >= session.images.length) {
    return null;
  }
  return session.images[session.currentIndex];
}

function getCurrentDrawVersion() {
  const session = state.drawSession;
  return session.versions[session.currentIndex] || session.versions[0];
}

function truncateImageFuture() {
  const session = state.imageSession;
  if (session.currentIndex < session.images.length - 1) {
    session.images = session.images.slice(0, session.currentIndex + 1);
  }
}

function truncateDrawFuture() {
  const session = state.drawSession;
  if (session.currentIndex < session.versions.length - 1) {
    session.versions = session.versions.slice(0, session.currentIndex + 1);
  }
}

function pushImageEntry(entry) {
  const session = state.imageSession;
  truncateImageFuture();
  session.images.push(entry);

  if (session.images.length > IMAGE_HISTORY_LIMIT) {
    const overflow = session.images.length - IMAGE_HISTORY_LIMIT;
    session.images = session.images.slice(overflow);
  }

  session.currentIndex = session.images.length - 1;
  state.updatedAt = Date.now();
}

function pushDrawVersion(version) {
  const session = state.drawSession;
  truncateDrawFuture();
  session.versions.push(version);

  if (session.versions.length > DRAW_HISTORY_LIMIT) {
    const overflow = session.versions.length - DRAW_HISTORY_LIMIT;
    session.versions = session.versions.slice(overflow);
  }

  session.currentIndex = session.versions.length - 1;
  state.updatedAt = Date.now();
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

function toClientDrawVersion(version, active) {
  if (!version) return null;
  return {
    id: version.id,
    prompt: version.prompt,
    summary: version.summary,
    commands: version.commands,
    parserMeta: version.parserMeta,
    document: version.document,
    createdAt: version.createdAt,
    active,
  };
}

function getSnapshot() {
  const imageCurrent = getCurrentImage();
  const drawCurrent = getCurrentDrawVersion();

  return {
    activeMode: state.activeMode,
    preferences: { ...state.preferences },
    imageSession: {
      currentIndex: state.imageSession.currentIndex,
      historyLength: state.imageSession.images.length,
      currentImage: toClientImage(imageCurrent, true),
      images: state.imageSession.images.map((item, index) => toClientImage(item, index === state.imageSession.currentIndex)),
    },
    drawSession: {
      currentIndex: state.drawSession.currentIndex,
      historyLength: state.drawSession.versions.length,
      currentVersion: toClientDrawVersion(drawCurrent, true),
      versions: state.drawSession.versions.map((item, index) => toClientDrawVersion(item, index === state.drawSession.currentIndex)),
      documentSummary: summarizeDocument(drawCurrent.document),
    },
    updatedAt: state.updatedAt,
  };
}

async function generateImage({ prompt, width, height }) {
  setActiveMode("image");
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

  pushImageEntry(
    createImageEntry({
      prompt,
      mode: "generate",
      width: imageResult.width,
      height: imageResult.height,
      imageUrl: imageResult.imageUrl,
      localFilePath: imageResult.localFilePath,
      sourceImageUrl: imageResult.sourceImageUrl,
      requestId: imageResult.requestId,
    }),
  );

  return {
    ok: true,
    message: "已生成新的图片版本。",
    state: getSnapshot(),
  };
}

async function editImage({ prompt, width, height, selection }) {
  setActiveMode("image");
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

  pushImageEntry(
    createImageEntry({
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
    }),
  );

  return {
    ok: true,
    message: selection ? "已根据选区修改当前图片。" : "已基于当前图片生成修改版本。",
    state: getSnapshot(),
  };
}

async function executeDrawCommand({ prompt, width, height, canvasImage, documentSummary }) {
  setActiveMode("draw");
  setPreferences(width, height);

  const currentVersion = getCurrentDrawVersion();
  const workingDocument = cloneDocument(currentVersion.document);
  applyCanvasSize(workingDocument, state.preferences.width, state.preferences.height);

  const { parsedCommands, parserMeta } = await resolveDrawCommands({
    prompt,
    document: workingDocument,
    width: state.preferences.width,
    height: state.preferences.height,
    canvasImage,
    documentSummary,
  });

  if (!parsedCommands.length) {
    return {
      ok: false,
      message: "没有识别到可执行的绘图命令，请再说具体一点。",
      parsedCommands,
      parserMeta,
      state: getSnapshot(),
    };
  }

  if (parsedCommands.length === 1 && parsedCommands[0].type === "undo") {
    const result = undo("draw");
    return { ...result, parsedCommands, parserMeta };
  }

  if (parsedCommands.length === 1 && parsedCommands[0].type === "redo") {
    const result = redo("draw");
    return { ...result, parsedCommands, parserMeta };
  }

  if (parsedCommands.length === 1 && parsedCommands[0].type === "reset") {
    const result = resetSession("draw");
    return { ...result, parsedCommands, parserMeta };
  }

  const applied = applyCommands(workingDocument, parsedCommands);
  if (!applied.changed) {
    return {
      ok: false,
      message: applied.message || "命令已解析，但没有对画布产生变化。",
      parsedCommands,
      parserMeta,
      state: getSnapshot(),
    };
  }

  pushDrawVersion(
    createHistoryVersion({
      prompt,
      summary: applied.message || parserMeta.message || "已更新画布。",
      document: applied.document,
      commands: parsedCommands,
      parserMeta,
    }),
  );

  return {
    ok: true,
    message: applied.message || "已根据指令更新画布。",
    parsedCommands,
    parserMeta,
    state: getSnapshot(),
  };
}

function undo(mode = state.activeMode) {
  if (mode === "image") {
    const session = state.imageSession;
    if (session.currentIndex <= 0) {
      return {
        ok: false,
        message: "已经没有更早的图片版本可以撤销了。",
        state: getSnapshot(),
      };
    }

    session.currentIndex -= 1;
    state.updatedAt = Date.now();
    return {
      ok: true,
      message: "已撤销到上一张图片。",
      state: getSnapshot(),
    };
  }

  const session = state.drawSession;
  if (session.currentIndex <= 0) {
    return {
      ok: false,
      message: "已经没有更早的绘图版本可以撤销了。",
      state: getSnapshot(),
    };
  }

  session.currentIndex -= 1;
  state.updatedAt = Date.now();
  return {
    ok: true,
    message: "已撤销到上一版绘图方案。",
    state: getSnapshot(),
  };
}

function redo(mode = state.activeMode) {
  if (mode === "image") {
    const session = state.imageSession;
    if (session.currentIndex >= session.images.length - 1) {
      return {
        ok: false,
        message: "已经没有可恢复的图片版本了。",
        state: getSnapshot(),
      };
    }

    session.currentIndex += 1;
    state.updatedAt = Date.now();
    return {
      ok: true,
      message: "已恢复到下一张图片。",
      state: getSnapshot(),
    };
  }

  const session = state.drawSession;
  if (session.currentIndex >= session.versions.length - 1) {
    return {
      ok: false,
      message: "已经没有可恢复的绘图版本了。",
      state: getSnapshot(),
    };
  }

  session.currentIndex += 1;
  state.updatedAt = Date.now();
  return {
    ok: true,
    message: "已恢复到下一版绘图方案。",
    state: getSnapshot(),
  };
}

function resetSession(mode = state.activeMode) {
  if (mode === "image") {
    state.imageSession.currentIndex = -1;
    state.imageSession.images = [];
    state.updatedAt = Date.now();
    return {
      ok: true,
      message: "已清空当前图片会话。",
      state: getSnapshot(),
    };
  }

  state.drawSession.currentIndex = 0;
  state.drawSession.versions = [
    createHistoryVersion({
      prompt: "",
      summary: "等待新的绘图指令。",
      document: createEmptyDocument(state.preferences),
      commands: [],
      parserMeta: null,
    }),
  ];
  state.updatedAt = Date.now();

  return {
    ok: true,
    message: "已重置当前绘图文档。",
    state: getSnapshot(),
  };
}

function updateMode(mode) {
  setActiveMode(mode);
  return {
    ok: true,
    message: `已切换到${state.activeMode === "image" ? "AI 生图" : "AI 绘图"}模式。`,
    state: getSnapshot(),
  };
}

function cloneDocument(document) {
  return JSON.parse(JSON.stringify(document));
}

module.exports = {
  getSnapshot,
  updateMode,
  generateImage,
  editImage,
  executeDrawCommand,
  undo,
  redo,
  resetSession,
};
