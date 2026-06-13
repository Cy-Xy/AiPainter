const elements = {
  statusBadge: document.getElementById("statusBadge"),
  statusText: document.getElementById("statusText"),
  assistantMessage: document.getElementById("assistantMessage"),
  promptInput: document.getElementById("promptInput"),
  widthInput: document.getElementById("widthInput"),
  heightInput: document.getElementById("heightInput"),
  micButton: document.getElementById("micButton"),
  stopButton: document.getElementById("stopButton"),
  generateButton: document.getElementById("generateButton"),
  editButton: document.getElementById("editButton"),
  retryButton: document.getElementById("retryButton"),
  undoButton: document.getElementById("undoButton"),
  redoButton: document.getElementById("redoButton"),
  resetButton: document.getElementById("resetButton"),
  exportButton: document.getElementById("exportButton"),
  transcriptBox: document.getElementById("transcriptBox"),
  imageMeta: document.getElementById("imageMeta"),
  historyBadge: document.getElementById("historyBadge"),
  modeBadge: document.getElementById("modeBadge"),
  historyCount: document.getElementById("historyCount"),
  historyList: document.getElementById("historyList"),
  emptyState: document.getElementById("emptyState"),
  imageViewport: document.getElementById("imageViewport"),
  generatedImage: document.getElementById("generatedImage"),
  selectionOverlay: document.getElementById("selectionOverlay"),
  selectionSummary: document.getElementById("selectionSummary"),
  clearSelectionButton: document.getElementById("clearSelectionButton"),
  toggleSelectionButton: document.getElementById("toggleSelectionButton"),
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

async function handleGenerate() {
  const prompt = elements.promptInput.value.trim();
  if (!prompt) return;

  appState.lastPrompt = prompt;
  setStatus("thinking", "处理中", "正在生成新图片...");
  const payload = await postJson("/api/generate", {
    prompt,
    ...getSizePayload(),
  });
  applyResponse(payload);
}

async function handleEdit() {
  const prompt = elements.promptInput.value.trim();
  if (!prompt) return;

  appState.lastPrompt = prompt;
  setStatus("thinking", "处理中", "正在根据当前图片生成修改版本...");
  const payload = await postJson("/api/edit", {
    prompt,
    ...getSizePayload(),
    selection: appState.selection,
  });
  applyResponse(payload);
}

async function handleUndo() {
  setStatus("thinking", "处理中", "正在撤销...");
  applyResponse(await postJson("/api/undo"));
}

async function handleRedo() {
  setStatus("thinking", "处理中", "正在重做...");
  applyResponse(await postJson("/api/redo"));
}

async function handleReset() {
  setStatus("thinking", "处理中", "正在清空会话...");
  applyResponse(await postJson("/api/reset"));
  clearSelection();
}

function applyResponse(payload) {
  appState.snapshot = payload.state || appState.snapshot;
  syncSizeInputs(appState.snapshot?.preferences);
  setStatus(payload.ok ? "idle" : "error", payload.ok ? "空闲" : "失败", payload.message || "请求已完成");
  elements.assistantMessage.textContent = payload.message || "请求已完成";
  speak(payload.message || "");

  if (payload.ok && payload.state?.currentImage) {
    clearSelection();
  }

  render();
}

function setStatus(kind, label, text) {
  elements.statusBadge.className = `badge ${kind}`;
  elements.statusBadge.textContent = label;
  elements.statusText.textContent = text || label;
}

function render() {
  const snapshot = appState.snapshot;
  if (!snapshot) return;

  const current = snapshot.currentImage;
  const length = snapshot.historyLength || 0;
  const currentPosition = current ? snapshot.currentIndex + 1 : 0;

  elements.historyBadge.textContent = `${currentPosition} / ${length}`;
  elements.historyCount.textContent = `${length} 条记录`;
  elements.modeBadge.textContent = current ? (current.mode === "edit" ? "编辑结果" : "新图结果") : "待生成";
  elements.editButton.disabled = !current;
  elements.undoButton.disabled = !current || snapshot.currentIndex <= 0;
  elements.redoButton.disabled = !current || snapshot.currentIndex >= length - 1;
  elements.exportButton.disabled = !current;

  if (!current) {
    elements.imageMeta.textContent = "还没有生成图片";
    elements.emptyState.classList.remove("hidden");
    elements.imageViewport.classList.add("hidden");
  } else {
    elements.imageMeta.textContent = `${current.width} × ${current.height} · ${formatTime(current.createdAt)} · ${
      current.mode === "edit" ? "基于上一张修改" : "直接生成"
    }`;
    elements.generatedImage.src = current.imageUrl;
    elements.generatedImage.alt = current.prompt || "当前生成图片";
    elements.emptyState.classList.add("hidden");
    elements.imageViewport.classList.remove("hidden");
  }

  renderHistory(snapshot.images || []);
  renderSelectionSummary();
}

function renderHistory(items) {
  if (!items.length) {
    elements.historyList.innerHTML = `
      <div class="history-item empty">
        <strong>还没有历史记录</strong>
        <p>生成第一张图片后，这里会显示最近的版本轨迹。</p>
      </div>
    `;
    return;
  }

  elements.historyList.innerHTML = items
    .slice()
    .reverse()
    .map(
      (item) => `
        <article class="history-item ${item.active ? "active" : ""}">
          <strong>${item.mode === "edit" ? "编辑版本" : "生成版本"}</strong>
          <p>${escapeHtml(item.prompt)}</p>
          <p>${item.width} × ${item.height} · ${formatTime(item.createdAt)}</p>
        </article>
      `,
    )
    .join("");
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
  const current = appState.snapshot?.currentImage;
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
    scaleX,
    scaleY,
  };
}

function beginSelection(event) {
  if (!appState.selectionEnabled || !appState.snapshot?.currentImage) return;
  const point = pointerToImagePoint(event);
  if (!point) return;

  appState.dragStart = point;
  clearSelection();
}

function moveSelection(event) {
  if (!appState.dragStart || !appState.snapshot?.currentImage) return;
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

function speak(message) {
  if (!("speechSynthesis" in window) || !message) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = "zh-CN";
  utterance.rate = 1;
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
      if (elements.statusBadge.textContent === "监听中") {
        setStatus("idle", "空闲", "语音监听已结束");
      }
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
  const current = appState.snapshot?.currentImage;
  if (!current?.imageUrl) return;
  window.open(current.imageUrl, "_blank", "noopener,noreferrer");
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

elements.generateButton.addEventListener("click", handleGenerate);
elements.editButton.addEventListener("click", handleEdit);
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
    if (appState.snapshot?.currentImage) {
      handleEdit();
    } else {
      handleGenerate();
    }
  }
});

document.querySelectorAll(".chip").forEach((chip) => {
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
  elements.assistantMessage.textContent = "无法连接本地服务，请确认后端已启动。";
});
