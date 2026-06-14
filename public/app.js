const canvas = document.getElementById("drawCanvas");
const context = canvas.getContext("2d");

const elements = {
  modeBadge: document.getElementById("modeBadge"),
  drawModeButton: document.getElementById("drawModeButton"),
  imageModeButton: document.getElementById("imageModeButton"),
  statusBadge: document.getElementById("statusBadge"),
  statusText: document.getElementById("statusText"),
  promptInput: document.getElementById("promptInput"),
  micButton: document.getElementById("micButton"),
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
  workspaceEyebrow: document.getElementById("workspaceEyebrow"),
  workspaceTitle: document.getElementById("workspaceTitle"),
  workspaceMeta: document.getElementById("workspaceMeta"),
  historyBadge: document.getElementById("historyBadge"),
  parserBadge: document.getElementById("parserBadge"),
  historyCount: document.getElementById("historyCount"),
  historyList: document.getElementById("historyList"),
  drawLayout: document.getElementById("drawLayout"),
  drawWorkspace: document.getElementById("drawWorkspace"),
  drawInspector: document.getElementById("drawInspector"),
  imageWorkspace: document.getElementById("imageWorkspace"),
  drawActions: document.getElementById("drawActions"),
  imageActions: document.getElementById("imageActions"),
  selectionPanel: document.getElementById("selectionPanel"),
  elementCountBadge: document.getElementById("elementCountBadge"),
  elementList: document.getElementById("elementList"),
  emptyState: document.getElementById("emptyState"),
  imageViewport: document.getElementById("imageViewport"),
  generatedImage: document.getElementById("generatedImage"),
  selectionOverlay: document.getElementById("selectionOverlay"),
  selectionSummary: document.getElementById("selectionSummary"),
  configButton: document.getElementById("configButton"),
  configModal: document.getElementById("configModal"),
  configBackdrop: document.getElementById("configBackdrop"),
  closeConfigButton: document.getElementById("closeConfigButton"),
  providerSelect: document.getElementById("providerSelect"),
  chatBaseURLInput: document.getElementById("chatBaseURLInput"),
  chatModelInput: document.getElementById("chatModelInput"),
  imageModelInput: document.getElementById("imageModelInput"),
  imageGenerationURLInput: document.getElementById("imageGenerationURLInput"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  applyPresetButton: document.getElementById("applyPresetButton"),
  saveConfigButton: document.getElementById("saveConfigButton"),
};

const appState = {
  snapshot: null,
  lastPrompt: "",
  recognition: null,
  selectionEnabled: true,
  selection: null,
  dragStart: null,
  config: null,
  presets: [],
  isListening: false,
  autoSubmitTimer: null,
};

function setStatus(kind, label, summary) {
  elements.statusBadge.className = `badge ${kind}`;
  elements.statusBadge.textContent = label;
  elements.statusText.textContent = summary || label;
}

function currentMode() {
  return appState.snapshot?.activeMode === "image" ? "image" : "draw";
}

function getSizePayload() {
  const preferences = appState.snapshot?.preferences || {};
  return {
    width: preferences.width || 1000,
    height: preferences.height || 760,
  };
}

function getCurrentCanvasDataUrl() {
  if (!canvas || !canvas.width || !canvas.height) {
    return "";
  }

  try {
    return canvas.toDataURL("image/png");
  } catch (error) {
    console.warn("Failed to export canvas image", error);
    return "";
  }
}

function downloadDataUrl(dataUrl, filename) {
  if (!dataUrl) {
    return;
  }

  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload?.message || `Request failed: ${response.status}`);
  }

  return payload;
}

async function postJson(url, body) {
  return requestJson(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
}

async function resolveAssistantIntent(prompt) {
  return postJson("/api/assistant/intent", {
    prompt,
    mode: currentMode(),
    hasCurrentImage: Boolean(appState.snapshot?.imageSession?.currentImage),
  });
}

async function executeDrawRequest(prompt) {
  setStatus("thinking", "处理中", "正在解析绘图指令");
  const payload = await postJson("/api/draw/command", {
    prompt,
    ...getSizePayload(),
    canvasImage: getCurrentCanvasDataUrl(),
    documentSummary: appState.snapshot?.drawSession?.documentSummary || null,
  });
  applyResponse(payload, { clearSelection: false });
}

async function executeGenerateImageRequest(prompt) {
  setStatus("thinking", "处理中", "正在生成图片");
  const payload = await postJson("/api/image/generate", { prompt, ...getSizePayload() });
  applyResponse(payload, { clearSelection: true });
}

async function executeEditImageRequest(prompt) {
  setStatus("thinking", "处理中", "正在修改当前图片");
  const payload = await postJson("/api/image/edit", {
    prompt,
    ...getSizePayload(),
    selection: appState.selection,
  });
  applyResponse(payload, { clearSelection: true });
}

async function dispatchAssistantIntent(action, prompt) {
  if (action === "undo") {
    await handleUndo();
    return true;
  }

  if (action === "redo") {
    await handleRedo();
    return true;
  }

  if (action === "reset") {
    await handleReset();
    return true;
  }

  if (action === "export_image") {
    openCurrentImage();
    setStatus("idle", "空闲", "图片已开始导出");
    return true;
  }

  if (action === "draw_command") {
    await executeDrawRequest(prompt);
    return true;
  }

  if (action === "image_generate") {
    await executeGenerateImageRequest(prompt);
    return true;
  }

  if (action === "image_edit") {
    await executeEditImageRequest(prompt);
    return true;
  }

  return false;
}

async function submitPromptWithAssistantIntent() {
  const prompt = elements.promptInput.value.trim();
  if (!prompt) {
    return;
  }

  appState.lastPrompt = prompt;

  try {
    setStatus("thinking", "处理中", "正在判断操作类型");
    const intent = await resolveAssistantIntent(prompt);
    const handled = await dispatchAssistantIntent(intent.action, prompt);
    if (!handled) {
      throw new Error(intent.message || "模型没有返回可执行的操作类型。");
    }
  } catch (error) {
    applyFailure(error, "操作识别或执行失败。");
  }
}

async function fetchSession() {
  const payload = await requestJson("/api/session");
  appState.snapshot = payload;
  render();
}

async function fetchConfig() {
  const payload = await requestJson("/api/config");
  appState.config = payload.config || {};
  appState.presets = payload.presets || [];
  renderConfigOptions();
  syncConfigForm();
}

function applyResponse(payload, options = {}) {
  const { clearSelection: shouldClearSelection = false } = options;
  appState.snapshot = payload.state || appState.snapshot;

  if (payload.ok) {
    setStatus("idle", "空闲", "本地服务已连接");
  } else {
    setStatus("error", "失败", "请求处理失败");
  }

  if (shouldClearSelection) {
    clearSelection();
  }

  render();
}

function applyFailure(error, fallbackMessage) {
  console.error(error);
  setStatus("error", "异常", error?.message || fallbackMessage || "无法连接或处理当前请求");
}

function setModeButtonState(button, active) {
  button.classList.toggle("active", active);
  button.classList.toggle("primary", active);
  button.classList.toggle("ghost", !active);
}

function render() {
  if (!appState.snapshot) {
    return;
  }

  const mode = currentMode();
  const drawSession = appState.snapshot.drawSession;
  const imageSession = appState.snapshot.imageSession;

  elements.modeBadge.textContent = mode === "image" ? "AI 生图" : "AI 绘图";
  setModeButtonState(elements.drawModeButton, mode === "draw");
  setModeButtonState(elements.imageModeButton, mode === "image");
  elements.drawLayout.classList.toggle("hidden", mode !== "draw");
  elements.drawActions.classList.toggle("hidden", mode !== "draw");
  elements.imageActions.classList.toggle("hidden", mode !== "image");
  elements.selectionPanel.classList.toggle("hidden", mode !== "image");
  elements.drawWorkspace.classList.toggle("hidden", mode !== "draw");
  elements.drawInspector.classList.toggle("hidden", mode !== "draw");
  elements.imageWorkspace.classList.toggle("hidden", mode !== "image");

  if (mode === "draw") {
    renderDraw(drawSession);
  } else {
    renderImage(imageSession);
  }

  renderSelectionSummary();
}

function renderDraw(drawSession) {
  const current = drawSession.currentVersion;
  const documentData = current?.document;
  const parserText = current?.parserMeta
    ? current.parserMeta.mode === "ai"
      ? "AI 解析"
      : "规则解析"
    : "等待解析";

  elements.workspaceEyebrow.textContent = "Draw Workspace";
  elements.workspaceTitle.textContent = documentData?.title || "当前绘图文档";
  elements.workspaceMeta.textContent = current?.summary || "等待新的绘图指令";
  elements.historyBadge.textContent = `${drawSession.currentIndex + 1} / ${drawSession.historyLength}`;
  elements.parserBadge.textContent = parserText;
  elements.historyCount.textContent = `${drawSession.historyLength} 条记录`;
  elements.elementCountBadge.textContent = `${documentData?.elements?.length || 0} 个对象`;

  elements.undoButton.disabled = drawSession.currentIndex <= 0;
  elements.redoButton.disabled = drawSession.currentIndex >= drawSession.historyLength - 1;
  elements.exportButton.disabled = !documentData;
  elements.editButton.disabled = true;

  renderElementList(documentData?.elements || []);
  renderHistory(drawSession.versions, "draw");
  renderCanvas(documentData);
}

function renderImage(imageSession) {
  const current = imageSession.currentImage;

  elements.workspaceEyebrow.textContent = "Image Workspace";
  elements.workspaceTitle.textContent = "当前图片结果";
  elements.workspaceMeta.textContent = current
    ? `${current.width} x ${current.height} · ${formatTime(current.createdAt)} · ${current.mode === "edit" ? "编辑版本" : "生成版本"}`
    : "还没有生成图片";
  elements.historyBadge.textContent = `${current ? imageSession.currentIndex + 1 : 0} / ${imageSession.historyLength}`;
  elements.parserBadge.textContent = current
    ? current.mode === "edit"
      ? "图片编辑"
      : "图片生成"
    : "待生成";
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
          <div class="element-meta">尺寸：${Math.round(item.width)} x ${Math.round(item.height)} · 填充：${escapeHtml(item.fill || "transparent")}</div>
          <div class="element-meta">父对象：${escapeHtml(item.parentId || "无")}</div>
        </article>
      `,
    )
    .join("");
}

function renderHistory(items, mode) {
  if (!items.length) {
    elements.historyList.innerHTML = `
      <div class="history-item">
        <strong>还没有记录</strong>
        <p>执行第一条指令后，这里会显示最近的交互记录。</p>
      </div>
    `;
    return;
  }

  const reversed = items.slice().reverse();
  elements.historyList.innerHTML = reversed
    .map((item) => {
      const title =
        mode === "draw"
          ? item.active
            ? "当前绘图版本"
            : "绘图版本"
          : item.mode === "edit"
            ? "图片编辑版本"
            : "图片生成版本";
      const secondary =
        mode === "draw"
          ? item.prompt || item.summary || "绘图更新"
          : `${item.width} x ${item.height} · ${formatTime(item.createdAt)}`;
      const tertiary =
        mode === "draw"
          ? `${(item.document?.elements || []).length} 个对象 · ${formatTime(item.createdAt)}`
          : item.prompt || "无提示词";

      return `
        <article class="history-item ${item.active ? "active" : ""}">
          <strong>${escapeHtml(title)}</strong>
          <p>${escapeHtml(secondary)}</p>
          <p>${escapeHtml(tertiary)}</p>
        </article>
      `;
    })
    .join("");
}

function renderCanvas(documentData) {
  if (!documentData) {
    return;
  }

  const width = documentData.canvas?.width || 1000;
  const height = documentData.canvas?.height || 760;

  canvas.width = width;
  canvas.height = height;
  context.clearRect(0, 0, width, height);
  context.fillStyle = documentData.canvas?.background || "#f6f1e8";
  context.fillRect(0, 0, width, height);

  const elementsToDraw = Array.isArray(documentData.elements) ? documentData.elements : [];
  elementsToDraw.forEach((item) => drawElement(item));
}

function drawElement(item) {
  if (item.type === "group") {
    return;
  }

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
      if (item.strokeWidth > 0) {
        context.stroke();
      }
      break;
    case "circle":
    case "ellipse":
      context.beginPath();
      context.ellipse(item.width / 2, item.height / 2, item.width / 2, item.height / 2, 0, 0, Math.PI * 2);
      context.fill();
      if (item.strokeWidth > 0) {
        context.stroke();
      }
      break;
    case "triangle":
      context.beginPath();
      context.moveTo(item.width / 2, 0);
      context.lineTo(0, item.height);
      context.lineTo(item.width, item.height);
      context.closePath();
      context.fill();
      if (item.strokeWidth > 0) {
        context.stroke();
      }
      break;
    case "diamond":
      drawPolygonPath([
        [item.width / 2, 0],
        [item.width, item.height / 2],
        [item.width / 2, item.height],
        [0, item.height / 2],
      ]);
      break;
    case "pentagon":
      drawRegularPolygonPath(5, item.width, item.height, -Math.PI / 2);
      break;
    case "hexagon":
      drawRegularPolygonPath(6, item.width, item.height, Math.PI / 6);
      break;
    case "star":
      drawStarPath(item.width, item.height);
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

function drawPolygonPath(points) {
  if (!points.length) {
    return;
  }

  context.beginPath();
  context.moveTo(points[0][0], points[0][1]);
  for (let index = 1; index < points.length; index += 1) {
    context.lineTo(points[index][0], points[index][1]);
  }
  context.closePath();
  context.fill();
  if (context.lineWidth > 0) {
    context.stroke();
  }
}

function drawRegularPolygonPath(sides, width, height, rotation = -Math.PI / 2) {
  const cx = width / 2;
  const cy = height / 2;
  const rx = width / 2;
  const ry = height / 2;
  const points = [];

  for (let index = 0; index < sides; index += 1) {
    const angle = rotation + (Math.PI * 2 * index) / sides;
    points.push([cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry]);
  }

  drawPolygonPath(points);
}

function drawStarPath(width, height) {
  const cx = width / 2;
  const cy = height / 2;
  const outer = Math.min(width, height) / 2;
  const inner = outer * 0.45;
  const points = [];

  for (let index = 0; index < 10; index += 1) {
    const angle = -Math.PI / 2 + (Math.PI * index) / 5;
    const radius = index % 2 === 0 ? outer : inner;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }

  drawPolygonPath(points);
}

function renderSelectionSummary() {
  if (!appState.selection) {
    elements.selectionSummary.textContent = "未选择区域";
    return;
  }

  const { x, y, width, height } = appState.selection;
  elements.selectionSummary.textContent = `${Math.round(x)}, ${Math.round(y)} · ${Math.round(width)} x ${Math.round(height)}`;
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

  if (!current) {
    return null;
  }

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
  if (!point) {
    return;
  }

  appState.dragStart = point;
  clearSelection();
}

function moveSelection(event) {
  if (!appState.dragStart || currentMode() !== "image") {
    return;
  }

  const point = pointerToImagePoint(event);
  if (!point) {
    return;
  }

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

function clearAutoSubmit() {
  if (appState.autoSubmitTimer) {
    window.clearTimeout(appState.autoSubmitTimer);
    appState.autoSubmitTimer = null;
  }
}

function scheduleAutoSubmit() {
  clearAutoSubmit();
  appState.autoSubmitTimer = window.setTimeout(() => {
    if (appState.isListening) {
      stopRecognition();
    }
  }, 3000);
}

function updateMicButton() {
  if (appState.isListening) {
    elements.micButton.textContent = "停止语音";
    elements.micButton.className = "button danger";
  } else {
    elements.micButton.textContent = "开始语音";
    elements.micButton.className = "button secondary";
  }
}

function toggleRecognition() {
  if (appState.isListening) {
    stopRecognition();
  } else {
    startRecognition();
  }
}

function startRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    setStatus("error", "不支持", "当前浏览器不支持语音识别");
    return;
  }

  if (!appState.recognition) {
    const recognition = new SpeechRecognition();
    recognition.lang = "zh-CN";
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => {
      appState.isListening = true;
      updateMicButton();
      scheduleAutoSubmit();
      setStatus("listening", "监听中", "正在等待语音输入");
    };

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0].transcript)
        .join("");
      elements.promptInput.value = transcript;
      appState.lastPrompt = transcript;
      scheduleAutoSubmit();
    };

    recognition.onerror = (event) => {
      appState.isListening = false;
      updateMicButton();
      clearAutoSubmit();
      setStatus("error", "失败", "语音识别失败");
    };

    recognition.onend = () => {
      appState.isListening = false;
      updateMicButton();
      clearAutoSubmit();

      const prompt = elements.promptInput.value.trim();
      if (!prompt) {
        setStatus("idle", "空闲", "本地服务已连接");
        return;
      }

      submitPromptWithAssistantIntent();
    };

    appState.recognition = recognition;
  }

  appState.recognition.start();
}

function stopRecognition() {
  clearAutoSubmit();
  if (appState.recognition) {
    appState.recognition.stop();
  }
}

async function changeMode(mode) {
  try {
    setStatus("thinking", "处理中", "正在切换工作模式");
    const payload = await postJson("/api/mode", { mode });
    applyResponse(payload, { clearSelection: false });
  } catch (error) {
    applyFailure(error, "模式切换失败。");
  }
}

async function handleDrawCommand() {
  await submitPromptWithAssistantIntent();
}

async function handleGenerateImage() {
  await submitPromptWithAssistantIntent();
}

async function handleEditImage() {
  await submitPromptWithAssistantIntent();
}

async function handleUndo() {
  try {
    const payload = await postJson("/api/undo", { mode: currentMode() });
    applyResponse(payload, { clearSelection: currentMode() === "image" });
  } catch (error) {
    applyFailure(error, "撤销失败。");
  }
}

async function handleRedo() {
  try {
    const payload = await postJson("/api/redo", { mode: currentMode() });
    applyResponse(payload, { clearSelection: currentMode() === "image" });
  } catch (error) {
    applyFailure(error, "重做失败。");
  }
}

async function handleReset() {
  try {
    const payload = await postJson("/api/reset", { mode: currentMode() });
    applyResponse(payload, { clearSelection: currentMode() === "image" });
  } catch (error) {
    applyFailure(error, "重置失败。");
  }
}

function openCurrentImage() {
  if (currentMode() === "draw") {
    downloadDataUrl(
      getCurrentCanvasDataUrl(),
      `aipainter-draw-${canvas.width || 1000}x${canvas.height || 760}.png`,
    );
    return;
  }

  const image = appState.snapshot?.imageSession?.currentImage;
  if (!image?.imageUrl) {
    return;
  }

  downloadDataUrl(image.imageUrl, `aipainter-${image.mode || "image"}-${image.width || 1000}x${image.height || 760}.png`);
}

function openConfigModal() {
  elements.configModal.classList.remove("hidden");
  elements.configModal.setAttribute("aria-hidden", "false");
}

function closeConfigModal() {
  elements.configModal.classList.add("hidden");
  elements.configModal.setAttribute("aria-hidden", "true");
}

function renderConfigOptions() {
  elements.providerSelect.innerHTML = appState.presets
    .map((preset) => `<option value="${escapeHtml(preset.key)}">${escapeHtml(preset.label)}</option>`)
    .join("");
}

function syncConfigForm() {
  const config = appState.config || {};
  elements.providerSelect.value = config.provider || "alibaba";
  elements.chatBaseURLInput.value = config.chatBaseURL || "";
  elements.chatModelInput.value = config.chatModel || "";
  elements.imageModelInput.value = config.imageModel || "";
  elements.imageGenerationURLInput.value = config.imageGenerationURL || "";
  elements.apiKeyInput.value = config.apiKey || "";
}

function buildConfigPayload() {
  return {
    provider: elements.providerSelect.value,
    chatBaseURL: elements.chatBaseURLInput.value.trim(),
    chatModel: elements.chatModelInput.value.trim(),
    imageModel: elements.imageModelInput.value.trim(),
    imageGenerationURL: elements.imageGenerationURLInput.value.trim(),
    apiKey: elements.apiKeyInput.value.trim(),
  };
}

function applyPresetDefaults() {
  const selected = appState.presets.find((preset) => preset.key === elements.providerSelect.value);
  if (!selected) {
    return;
  }

  const defaults = selected.defaults || {};
  elements.chatBaseURLInput.value = defaults.chatBaseURL || "";
  elements.chatModelInput.value = defaults.chatModel || "";
  elements.imageModelInput.value = defaults.imageModel || "";
  elements.imageGenerationURLInput.value = defaults.imageGenerationURL || "";
}

async function saveConfig() {
  try {
    const payload = await postJson("/api/config", buildConfigPayload());
    appState.config = payload.config || appState.config;
    syncConfigForm();
    setStatus("idle", "空闲", "模型配置已保存");
    closeConfigModal();
  } catch (error) {
    applyFailure(error, "配置保存失败。");
  }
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
elements.micButton.addEventListener("click", toggleRecognition);
elements.clearSelectionButton.addEventListener("click", clearSelection);
elements.toggleSelectionButton.addEventListener("click", () => {
  appState.selectionEnabled = !appState.selectionEnabled;
  elements.toggleSelectionButton.textContent = appState.selectionEnabled ? "关闭框选" : "开启框选";
});
elements.configButton.addEventListener("click", openConfigModal);
elements.closeConfigButton.addEventListener("click", closeConfigModal);
elements.configBackdrop.addEventListener("click", closeConfigModal);
elements.applyPresetButton.addEventListener("click", applyPresetDefaults);
elements.saveConfigButton.addEventListener("click", saveConfig);
elements.providerSelect.addEventListener("change", applyPresetDefaults);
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

elements.imageViewport.addEventListener("pointerdown", beginSelection);
elements.imageViewport.addEventListener("pointermove", moveSelection);
elements.imageViewport.addEventListener("pointerup", endSelection);
elements.imageViewport.addEventListener("pointerleave", () => {
  if (appState.dragStart) {
    endSelection();
  }
});

updateMicButton();

Promise.all([fetchSession(), fetchConfig()])
  .then(() => {
    setStatus("idle", "空闲", "本地服务已连接");
  })
  .catch((error) => {
    applyFailure(error, "无法连接本地服务，请确认后端已经启动。");
  });
