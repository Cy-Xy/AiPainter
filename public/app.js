const canvas = document.getElementById("drawCanvas");
const context = canvas.getContext("2d");

const elements = {
  modeBadge: document.getElementById("modeBadge"),
  drawModeButton: document.getElementById("drawModeButton"),
  imageModeButton: document.getElementById("imageModeButton"),
  statusBadge: document.getElementById("statusBadge"),
  statusText: document.getElementById("statusText"),
  assistantMessage: document.getElementById("assistantMessage"),
  promptInput: document.getElementById("promptInput"),
  widthInput: document.getElementById("widthInput"),
  heightInput: document.getElementById("heightInput"),
  micButton: document.getElementById("micButton"),
  stopButton: document.getElementById("stopButton"),
  retryButton: document.getElementById("retryButton"),
  drawCommandButton: document.getElementById("drawCommandButton"),
  generateButton: document.getElementById("generateButton"),
  editButton: document.getElementById("editButton"),
  clearSelectionButton: document.getElementById("clearSelectionButton"),
  toggleSelectionButton: document.getElementById("toggleSelectionButton"),
  undoButton: document.getElementById("undoButton"),
  redoButton: document.getElementById("redoButton"),
  resetButton: document.getElementById("resetButton"),
  exportButton: document.getElementById("exportButton"),
  transcriptBox: document.getElementById("transcriptBox"),
  workspaceEyebrow: document.getElementById("workspaceEyebrow"),
  workspaceTitle: document.getElementById("workspaceTitle"),
  workspaceMeta: document.getElementById("workspaceMeta"),
  historyBadge: document.getElementById("historyBadge"),
  parserBadge: document.getElementById("parserBadge"),
  historyCount: document.getElementById("historyCount"),
  historyList: document.getElementById("historyList"),
  drawWorkspace: document.getElementById("drawWorkspace"),
  imageWorkspace: document.getElementById("imageWorkspace"),
  drawActions: document.getElementById("drawActions"),
  imageActions: document.getElementById("imageActions"),
  selectionPanel: document.getElementById("selectionPanel"),
  drawChips: document.getElementById("drawChips"),
  imageChips: document.getElementById("imageChips"),
  elementCountBadge: document.getElementById("elementCountBadge"),
  elementList: document.getElementById("elementList"),
  emptyState: document.getElementById("emptyState"),
  imageViewport: document.getElementById("imageViewport"),
  generatedImage: document.getElementById("generatedImage"),
  selectionOverlay: document.getElementById("selectionOverlay"),
  selectionSummary: document.getElementById("selectionSummary"),
};

const appState = {
  snapshot: null,
  lastPrompt: "",
  recognition: null,
  selectionEnabled: true,
  selection: null,
  dragStart: null,
};

async function fetchSession() {
  const response = await fetch("/api/session");
  const payload = await response.json();
  appState.snapshot = payload;
  syncSizeInputs(payload.preferences);
  render();
}

function syncSizeInputs(preferences) {
  if (!preferences) return;
  elements.widthInput.value = preferences.width || 1000;
  elements.heightInput.value = preferences.height || 760;
}

function getSizePayload() {
  return {
    width: Number.parseInt(elements.widthInput.value, 10) || 1000,
    height: Number.parseInt(elements.heightInput.value, 10) || 760,
  };
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  return response.json();
}

async function changeMode(mode) {
  const payload = await postJson("/api/mode", { mode });
  applyResponse(payload, { speak: false, clearSelection: false });
}

async function handleDrawCommand() {
  const prompt = elements.promptInput.value.trim();
  if (!prompt) return;

  appState.lastPrompt = prompt;
  setStatus("thinking", "处理中", "正在解析绘图指令...");
  const payload = await postJson("/api/draw/command", {
    prompt,
    ...getSizePayload(),
  });
  applyResponse(payload, { speak: false, clearSelection: false });
}

async function handleGenerateImage() {
  const prompt = elements.promptInput.value.trim();
  if (!prompt) return;

  appState.lastPrompt = prompt;
  setStatus("thinking", "处理中", "正在生成图片...");
  const payload = await postJson("/api/image/generate", {
    prompt,
    ...getSizePayload(),
  });
  applyResponse(payload, { speak: false, clearSelection: true });
}

async function handleEditImage() {
  const prompt = elements.promptInput.value.trim();
  if (!prompt) return;

  appState.lastPrompt = prompt;
  setStatus("thinking", "处理中", "正在基于当前图片进行修改...");
  const payload = await postJson("/api/image/edit", {
    prompt,
    ...getSizePayload(),
    selection: appState.selection,
  });
  applyResponse(payload, { speak: false, clearSelection: true });
}

async function handleUndo() {
  const mode = currentMode();
  setStatus("thinking", "处理中", "正在撤销...");
  const payload = await postJson("/api/undo", { mode });
  applyResponse(payload, { speak: false, clearSelection: mode === "image" });
}

async function handleRedo() {
  const mode = currentMode();
  setStatus("thinking", "处理中", "正在重做...");
  const payload = await postJson("/api/redo", { mode });
  applyResponse(payload, { speak: false, clearSelection: mode === "image" });
}

async function handleReset() {
  const mode = currentMode();
  setStatus("thinking", "处理中", "正在重置当前模式...");
  const payload = await postJson("/api/reset", { mode });
  applyResponse(payload, { speak: false, clearSelection: mode === "image" });
}

function applyResponse(payload, options = {}) {
  const { speak = false, clearSelection: shouldClearSelection = false } = options;
  appState.snapshot = payload.state || appState.snapshot;
  syncSizeInputs(appState.snapshot?.preferences);
  setStatus(payload.ok ? "idle" : "error", payload.ok ? "空闲" : "失败", payload.message || "请求已完成");
  elements.assistantMessage.textContent = payload.message || "请求已完成";
  if (speak) {
    speakMessage(payload.message || "");
  }
  if (shouldClearSelection) {
    clearSelection();
  }
  render();
}

function setStatus(kind, label, text) {
  elements.statusBadge.className = `badge ${kind}`;
  elements.statusBadge.textContent = label;
  elements.statusText.textContent = text || label;
}

function currentMode() {
  return appState.snapshot?.activeMode === "image" ? "image" : "draw";
}

function render() {
  if (!appState.snapshot) return;

  const mode = currentMode();
  const drawSession = appState.snapshot.drawSession;
  const imageSession = appState.snapshot.imageSession;

  elements.modeBadge.textContent = mode === "image" ? "AI 生图" : "AI 绘图";
  elements.drawModeButton.classList.toggle("active", mode === "draw");
  elements.imageModeButton.classList.toggle("active", mode === "image");
  elements.drawActions.classList.toggle("hidden", mode !== "draw");
  elements.imageActions.classList.toggle("hidden", mode !== "image");
  elements.selectionPanel.classList.toggle("hidden", mode !== "image");
  elements.drawWorkspace.classList.toggle("hidden", mode !== "draw");
  elements.imageWorkspace.classList.toggle("hidden", mode !== "image");
  elements.drawChips.classList.toggle("hidden", mode !== "draw");
  elements.imageChips.classList.toggle("hidden", mode !== "image");

  if (mode === "draw") {
    renderDraw(drawSession);
  } else {
    renderImage(imageSession);
  }

  renderHistory(mode === "draw" ? drawSession.versions : imageSession.images, mode);
  renderSelectionSummary();
}

function renderDraw(drawSession) {
  const current = drawSession.currentVersion;
  const document = current?.document;
  const parserText = current?.parserMeta
    ? current.parserMeta.mode === "ai"
      ? "AI 解析"
      : "规则解析"
    : "等待解析";

  elements.workspaceEyebrow.textContent = "Draw Workspace";
  elements.workspaceTitle.textContent = document?.title || "当前绘图文档";
  elements.workspaceMeta.textContent = current?.summary || "等待新的绘图指令";
  elements.historyBadge.textContent = `${drawSession.currentIndex + 1} / ${drawSession.historyLength}`;
  elements.parserBadge.textContent = parserText;
  elements.historyCount.textContent = `${drawSession.historyLength} 条记录`;
  elements.elementCountBadge.textContent = `${document?.elements?.length || 0} 个对象`;

  elements.undoButton.disabled = drawSession.currentIndex <= 0;
  elements.redoButton.disabled = drawSession.currentIndex >= drawSession.historyLength - 1;
  elements.exportButton.disabled = true;
  elements.editButton.disabled = true;

  renderElementList(document?.elements || []);
  renderCanvas(document);
}

function renderImage(imageSession) {
  const current = imageSession.currentImage;

  elements.workspaceEyebrow.textContent = "Image Workspace";
  elements.workspaceTitle.textContent = "当前图片结果";
  elements.workspaceMeta.textContent = current
    ? `${current.width} × ${current.height} · ${formatTime(current.createdAt)} · ${current.mode === "edit" ? "编辑版本" : "生成版本"}`
    : "还没有生成图片";
  elements.historyBadge.textContent = `${current ? imageSession.currentIndex + 1 : 0} / ${imageSession.historyLength}`;
  elements.parserBadge.textContent = current ? (current.mode === "edit" ? "图片编辑" : "图片生成") : "待生成";
  elements.historyCount.textContent = `${imageSession.historyLength} 条记录`;

  elements.undoButton.disabled = !current || imageSession.currentIndex <= 0;
  elements.redoButton.disabled = !current || imageSession.currentIndex >= imageSession.historyLength - 1;
  elements.exportButton.disabled = !current;
  elements.editButton.disabled = !current;

  if (!current) {
    elements.emptyState.classList.remove("hidden");
    elements.imageViewport.classList.add("hidden");
    elements.generatedImage.removeAttribute("src");
    return;
  }

  elements.generatedImage.src = current.imageUrl;
  elements.generatedImage.alt = current.prompt || "当前生成图片";
  elements.emptyState.classList.add("hidden");
  elements.imageViewport.classList.remove("hidden");
}

function renderElementList(items) {
  if (!items.length) {
    elements.elementList.innerHTML = `
      <div class="element-item">
        <strong>还没有对象</strong>
        <p>先执行一条绘图指令，例如“添加一个蓝色圆形元素”。</p>
      </div>
    `;
    return;
  }

  elements.elementList.innerHTML = items
    .map(
      (item) => `
        <article class="element-item">
          <strong>${escapeHtml(item.name)}</strong>
          <div class="element-meta">类型：${escapeHtml(item.type)} · 位置：(${Math.round(item.x)}, ${Math.round(item.y)})</div>
          <div class="element-meta">尺寸：${Math.round(item.width)} × ${Math.round(item.height)} · 填充：${escapeHtml(item.fill)}</div>
        </article>
      `,
    )
    .join("");
}

function renderHistory(items, mode) {
  if (!items.length) {
    elements.historyList.innerHTML = `
      <div class="history-item">
        <strong>还没有历史记录</strong>
        <p>执行第一条指令后，这里会显示最近的版本轨迹。</p>
      </div>
    `;
    return;
  }

  const reversed = items.slice().reverse();
  elements.historyList.innerHTML = reversed
    .map((item) => {
      const title = mode === "draw" ? (item.active ? "当前绘图版本" : "绘图版本") : item.mode === "edit" ? "图片编辑版本" : "图片生成版本";
      const secondary = mode === "draw"
        ? (item.prompt || item.summary || "绘图更新")
        : `${item.width} × ${item.height} · ${formatTime(item.createdAt)}`;
      const tertiary = mode === "draw"
        ? `${(item.document?.elements || []).length} 个对象 · ${formatTime(item.createdAt)}`
        : item.prompt;

      return `
        <article class="history-item ${item.active ? "active" : ""}">
          <strong>${escapeHtml(title)}</strong>
          <p>${escapeHtml(secondary)}</p>
          <p>${escapeHtml(tertiary || "")}</p>
        </article>
      `;
    })
    .join("");
}

function renderCanvas(document) {
  if (!document) return;

  const width = document.canvas?.width || 1000;
  const height = document.canvas?.height || 760;
  canvas.width = width;
  canvas.height = height;

  context.clearRect(0, 0, width, height);
  context.fillStyle = document.canvas?.background || "#f6f1e8";
  context.fillRect(0, 0, width, height);

  const elementsToDraw = Array.isArray(document.elements) ? document.elements : [];
  elementsToDraw.forEach((item) => drawElement(item));
}

function drawElement(item) {
  context.save();
  context.globalAlpha = item.opacity ?? 1;
  context.translate(item.x, item.y);
  context.rotate(((item.rotation || 0) * Math.PI) / 180);
  context.lineWidth = item.strokeWidth || 2;
  context.strokeStyle = item.stroke || "#2e2418";
  context.fillStyle = item.fill || "#d86c3d";
  context.lineCap = item.lineCap || "round";
  context.lineJoin = "round";

  switch (item.type) {
    case "rect":
      context.beginPath();
      context.rect(0, 0, item.width, item.height);
      context.fill();
      if (item.strokeWidth > 0) context.stroke();
      break;
    case "circle":
      context.beginPath();
      context.ellipse(item.width / 2, item.height / 2, item.width / 2, item.height / 2, 0, 0, Math.PI * 2);
      context.fill();
      if (item.strokeWidth > 0) context.stroke();
      break;
    case "ellipse":
      context.beginPath();
      context.ellipse(item.width / 2, item.height / 2, item.width / 2, item.height / 2, 0, 0, Math.PI * 2);
      context.fill();
      if (item.strokeWidth > 0) context.stroke();
      break;
    case "triangle":
      context.beginPath();
      context.moveTo(item.width / 2, 0);
      context.lineTo(0, item.height);
      context.lineTo(item.width, item.height);
      context.closePath();
      context.fill();
      if (item.strokeWidth > 0) context.stroke();
      break;
    case "line":
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(item.width, item.height);
      context.stroke();
      break;
    case "text":
      context.font = `600 ${item.fontSize || 28}px Microsoft YaHei, sans-serif`;
      context.textBaseline = "top";
      context.fillText(item.text || item.name || "文本", 0, 0);
      break;
    default:
      break;
  }

  context.restore();
}

function renderSelectionSummary() {
  if (!appState.selection) {
    elements.selectionSummary.textContent = "未选择区域";
    return;
  }

  const { x, y, width, height } = appState.selection;
  elements.selectionSummary.textContent = `${Math.round(x)}, ${Math.round(y)} · ${Math.round(width)} × ${Math.round(height)}`;
}

function clearSelection() {
  appState.selection = null;
  appState.dragStart = null;
  elements.selectionOverlay.classList.add("hidden");
  elements.selectionOverlay.style.left = "0px";
  elements.selectionOverlay.style.top = "0px";
  elements.selectionOverlay.style.width = "0px";
  elements.selectionOverlay.style.height = "0px";
  renderSelectionSummary();
}

function updateSelectionOverlay(selection) {
  elements.selectionOverlay.classList.remove("hidden");
  elements.selectionOverlay.style.left = `${selection.left}px`;
  elements.selectionOverlay.style.top = `${selection.top}px`;
  elements.selectionOverlay.style.width = `${selection.width}px`;
  elements.selectionOverlay.style.height = `${selection.height}px`;
}

function pointerToImagePoint(event) {
  const rect = elements.imageViewport.getBoundingClientRect();
  const current = appState.snapshot?.imageSession?.currentImage;
  if (!current) return null;

  const viewX = event.clientX - rect.left;
  const viewY = event.clientY - rect.top;
  const scaleX = current.width / rect.width;
  const scaleY = current.height / rect.height;

  return {
    viewX,
    viewY,
    imageX: viewX * scaleX,
    imageY: viewY * scaleY,
  };
}

function beginSelection(event) {
  if (currentMode() !== "image" || !appState.selectionEnabled || !appState.snapshot?.imageSession?.currentImage) {
    return;
  }

  const point = pointerToImagePoint(event);
  if (!point) return;

  appState.dragStart = point;
  clearSelection();
}

function moveSelection(event) {
  if (!appState.dragStart || currentMode() !== "image") return;
  const point = pointerToImagePoint(event);
  if (!point) return;

  const left = Math.min(appState.dragStart.viewX, point.viewX);
  const top = Math.min(appState.dragStart.viewY, point.viewY);
  const width = Math.abs(point.viewX - appState.dragStart.viewX);
  const height = Math.abs(point.viewY - appState.dragStart.viewY);

  updateSelectionOverlay({ left, top, width, height });

  appState.selection = {
    x: Math.min(appState.dragStart.imageX, point.imageX),
    y: Math.min(appState.dragStart.imageY, point.imageY),
    width: Math.abs(point.imageX - appState.dragStart.imageX),
    height: Math.abs(point.imageY - appState.dragStart.imageY),
  };
  renderSelectionSummary();
}

function endSelection() {
  if (!appState.selection) {
    clearSelection();
    return;
  }

  if (appState.selection.width < 10 || appState.selection.height < 10) {
    clearSelection();
  }

  appState.dragStart = null;
}

function speakMessage(message) {
  if (!("speechSynthesis" in window) || !message) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = "zh-CN";
  window.speechSynthesis.speak(utterance);
}

function startRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    setStatus("error", "不支持", "当前浏览器不支持语音识别");
    elements.assistantMessage.textContent = "当前浏览器不支持语音识别，你仍然可以直接输入文字。";
    return;
  }

  if (!appState.recognition) {
    const recognition = new SpeechRecognition();
    recognition.lang = "zh-CN";
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setStatus("listening", "监听中", "正在听你说话...");
    };

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0].transcript)
        .join("");
      elements.transcriptBox.textContent = transcript;
      elements.promptInput.value = transcript;
      const lastResult = event.results[event.results.length - 1];
      if (lastResult.isFinal) {
        appState.lastPrompt = transcript;
      }
    };

    recognition.onerror = (event) => {
      setStatus("error", "失败", `语音识别失败：${event.error || "未知错误"}`);
    };

    recognition.onend = () => {
      setStatus("idle", "空闲", "语音监听已结束");
    };

    appState.recognition = recognition;
  }

  appState.recognition.start();
}

function stopRecognition() {
  if (appState.recognition) {
    appState.recognition.stop();
  }
  setStatus("idle", "空闲", "语音监听已停止");
}

function openCurrentImage() {
  const image = appState.snapshot?.imageSession?.currentImage;
  if (!image?.imageUrl) return;
  window.open(image.imageUrl, "_blank", "noopener,noreferrer");
}

function formatTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString("zh-CN", { hour12: false });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

elements.drawModeButton.addEventListener("click", () => changeMode("draw"));
elements.imageModeButton.addEventListener("click", () => changeMode("image"));
elements.drawCommandButton.addEventListener("click", handleDrawCommand);
elements.generateButton.addEventListener("click", handleGenerateImage);
elements.editButton.addEventListener("click", handleEditImage);
elements.retryButton.addEventListener("click", () => {
  elements.promptInput.value = appState.lastPrompt;
});
elements.undoButton.addEventListener("click", handleUndo);
elements.redoButton.addEventListener("click", handleRedo);
elements.resetButton.addEventListener("click", handleReset);
elements.exportButton.addEventListener("click", openCurrentImage);
elements.micButton.addEventListener("click", startRecognition);
elements.stopButton.addEventListener("click", stopRecognition);
elements.clearSelectionButton.addEventListener("click", clearSelection);
elements.toggleSelectionButton.addEventListener("click", () => {
  appState.selectionEnabled = !appState.selectionEnabled;
  elements.toggleSelectionButton.textContent = appState.selectionEnabled ? "关闭框选" : "开启框选";
});
elements.promptInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
    if (currentMode() === "image") {
      if (appState.snapshot?.imageSession?.currentImage) {
        handleEditImage();
      } else {
        handleGenerateImage();
      }
    } else {
      handleDrawCommand();
    }
  }
});

document.querySelectorAll(".draw-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    elements.promptInput.value = chip.dataset.prompt || "";
  });
});

document.querySelectorAll(".image-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    elements.promptInput.value = chip.dataset.prompt || "";
  });
});

elements.imageViewport.addEventListener("pointerdown", beginSelection);
elements.imageViewport.addEventListener("pointermove", moveSelection);
elements.imageViewport.addEventListener("pointerup", endSelection);
elements.imageViewport.addEventListener("pointerleave", () => {
  if (appState.dragStart) {
    endSelection();
  }
});

fetchSession().catch(() => {
  setStatus("error", "异常", "无法连接本地服务");
  elements.assistantMessage.textContent = "无法连接本地服务，请确认后端已经启动。";
});
