const canvas = document.getElementById("sceneCanvas");
const context = canvas.getContext("2d");

const elements = {
  micButton: document.getElementById("micButton"),
  stopButton: document.getElementById("stopButton"),
  retryButton: document.getElementById("retryButton"),
  undoButton: document.getElementById("undoButton"),
  redoButton: document.getElementById("redoButton"),
  resetButton: document.getElementById("resetButton"),
  exportButton: document.getElementById("exportButton"),
  transcriptBox: document.getElementById("transcriptBox"),
  assistantMessage: document.getElementById("assistantMessage"),
  statusBadge: document.getElementById("statusBadge"),
  sceneTitle: document.getElementById("sceneTitle"),
  sceneMeta: document.getElementById("sceneMeta"),
  historyList: document.getElementById("historyList"),
  historyCount: document.getElementById("historyCount"),
  understandingList: document.getElementById("understandingList"),
};

const appState = {
  snapshot: null,
  transcript: "",
  lastPrompt: "",
  lastParsed: [],
  activityLog: [],
  recognition: null,
};

async function fetchSession() {
  const response = await fetch("/api/session");
  const payload = await response.json();
  appState.snapshot = payload;
  render();
}

async function sendCommand(text, source = "语音") {
  const prompt = String(text || "").trim();
  if (!prompt) return;

  appState.lastPrompt = prompt;
  setStatus("thinking", "处理中");
  elements.transcriptBox.textContent = prompt;

  const response = await fetch("/api/command", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: prompt }),
  });
  const payload = await response.json();

  appState.snapshot = payload.state;
  appState.lastParsed = Array.isArray(payload.parsed) ? payload.parsed : [];
  appState.activityLog.unshift({
    title: `${source}指令`,
    prompt,
    message: payload.result.message,
    time: new Date().toLocaleTimeString("zh-CN", { hour12: false }),
  });
  appState.activityLog = appState.activityLog.slice(0, 8);

  elements.assistantMessage.textContent = payload.result.message;
  speak(payload.result.message);
  setStatus("idle", "已完成");
  render();
}

function setStatus(kind, label) {
  elements.statusBadge.className = `status-badge ${kind}`;
  elements.statusBadge.textContent = label;
}

function render() {
  const snapshot = appState.snapshot;
  if (!snapshot) return;

  const { scene, history } = snapshot;
  elements.sceneTitle.textContent = scene.title || "未命名作品";
  elements.sceneMeta.textContent = `主题 ${scene.theme} · 风格 ${scene.style} · 时间 ${scene.timeOfDay} · 天气 ${scene.weather}`;
  elements.historyCount.textContent = `${history.length} 次修改`;
  renderHistory();
  renderUnderstanding();
  drawScene(scene);
}

function renderHistory() {
  if (appState.activityLog.length === 0) {
    elements.historyList.innerHTML =
      '<div class="history-item"><strong>等待第一条指令</strong><p>可以直接点击“开始语音创作”，或者先试试左侧的快速指令。</p></div>';
    return;
  }

  elements.historyList.innerHTML = appState.activityLog
    .map(
      (item) => `
        <div class="history-item">
          <strong>${escapeHtml(item.title)} · ${escapeHtml(item.time)}</strong>
          <p>你说：${escapeHtml(item.prompt)}</p>
          <p>系统：${escapeHtml(item.message)}</p>
        </div>
      `,
    )
    .join("");
}

function renderUnderstanding() {
  if (!appState.lastParsed.length) {
    elements.understandingList.innerHTML =
      '<div class="understanding-card"><strong>Ready</strong><p>系统还没有收到新指令。可以先点击快捷指令，或者直接说出你的创作要求。</p></div>';
    return;
  }

  elements.understandingList.innerHTML = appState.lastParsed
    .map(
      (item) => `
        <div class="understanding-card">
          <strong>${escapeHtml(intentLabel(item.intent))}</strong>
          <p>${escapeHtml(intentSummary(item))}</p>
          <p><code>${escapeHtml(compactIntent(item))}</code></p>
        </div>
      `,
    )
    .join("");
}

function intentLabel(intent) {
  const labels = {
    generate: "Generate",
    add: "Add",
    remove: "Remove",
    "adjust-color": "Adjust Color",
    "scale-object": "Scale Object",
    "move-object": "Move Object",
    undo: "Undo",
    redo: "Redo",
    reset: "Reset",
    help: "Help",
    empty: "Empty",
  };
  return labels[intent] || "Command";
}

function intentSummary(item) {
  if (item.intent === "generate") return "系统将当前输入理解为生成新场景的请求。";
  if (item.intent === "add") return `识别为添加元素，目标对象为 ${item.objectType || "unknown"}。`;
  if (item.intent === "remove") return `识别为删除操作，目标对象为 ${item.objectType || "auto"}。`;
  if (item.intent === "adjust-color") return `识别为颜色调整，作用区域为 ${item.target || "all"}，颜色信号为 ${item.color || "auto"}。`;
  if (item.intent === "scale-object") return `识别为大小调整，目标对象为 ${item.objectType || "auto"}。`;
  if (item.intent === "move-object") return `识别为移动操作，方向为 ${item.direction || "unknown"}。`;
  if (item.intent === "undo") return "识别为撤销上一步操作。";
  if (item.intent === "redo") return "识别为重做操作。";
  if (item.intent === "reset") return "识别为清空当前作品并重新开始。";
  if (item.intent === "help") return "识别为查看帮助指令。";
  return "系统已收到指令，但暂时没有更详细的理解说明。";
}

function compactIntent(item) {
  const compact = {};
  ["intent", "objectType", "target", "direction", "color"].forEach((key) => {
    if (item[key]) compact[key] = item[key];
  });
  if (typeof item.amount === "number") compact.amount = item.amount;
  return JSON.stringify(compact);
}

function drawScene(scene) {
  const background = scene.background;
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, background.skyTop);
  gradient.addColorStop(0.6, background.skyBottom);
  gradient.addColorStop(1, background.ground);
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);

  drawAtmosphere(scene);
  scene.objects.forEach((object) => drawObject(object, scene));
  drawOverlay(scene);
}

function drawAtmosphere(scene) {
  if (scene.weather === "foggy") {
    context.fillStyle = "rgba(255,255,255,0.12)";
    context.fillRect(0, 260, canvas.width, 200);
  }

  if (scene.weather === "rainy") {
    context.strokeStyle = "rgba(202, 225, 255, 0.5)";
    context.lineWidth = 1.2;
    for (let x = 20; x < canvas.width; x += 26) {
      context.beginPath();
      context.moveTo(x, 110);
      context.lineTo(x - 18, 170);
      context.stroke();
      context.beginPath();
      context.moveTo(x + 100, 180);
      context.lineTo(x + 82, 240);
      context.stroke();
    }
  }
}

function drawObject(object, scene) {
  context.save();
  context.translate(object.x, object.y);
  context.scale(object.scale, object.scale);

  if (scene.style === "poster") {
    context.shadowBlur = 18;
    context.shadowColor = "rgba(255,255,255,0.12)";
  }

  switch (object.type) {
    case "tree":
      drawTree(object);
      break;
    case "house":
      drawHouse(object);
      break;
    case "mountain":
      drawMountain(object);
      break;
    case "cloud":
      drawCloud(object);
      break;
    case "sun":
      drawSun(object);
      break;
    case "moon":
      drawMoon(object);
      break;
    case "bird":
      drawBird(object);
      break;
    case "river":
      drawRiver(object);
      break;
    case "person":
      drawPerson(object);
      break;
    case "cat":
      drawCat(object);
      break;
    case "car":
      drawCar(object);
      break;
    case "building":
      drawBuilding(object);
      break;
    case "star":
      drawStar(object);
      break;
    default:
      drawDefaultObject(object);
  }

  context.restore();
}

function drawTree(object) {
  context.fillStyle = "#6b4f33";
  context.fillRect(-7, -18, 14, 38);
  context.fillStyle = object.color;
  context.beginPath();
  context.moveTo(0, -70);
  context.lineTo(-34, -10);
  context.lineTo(34, -10);
  context.closePath();
  context.fill();
  context.beginPath();
  context.moveTo(0, -48);
  context.lineTo(-28, 6);
  context.lineTo(28, 6);
  context.closePath();
  context.fill();
}

function drawHouse(object) {
  context.fillStyle = object.color;
  context.fillRect(-46, -44, 92, 64);
  context.fillStyle = "#7c3e2d";
  context.beginPath();
  context.moveTo(-56, -44);
  context.lineTo(0, -88);
  context.lineTo(56, -44);
  context.closePath();
  context.fill();
  context.fillStyle = "#ffe7b2";
  context.fillRect(-12, -4, 24, 24);
}

function drawMountain(object) {
  context.fillStyle = object.color;
  context.beginPath();
  context.moveTo(-88, 28);
  context.lineTo(0, -102);
  context.lineTo(88, 28);
  context.closePath();
  context.fill();
  context.fillStyle = "rgba(255,255,255,0.35)";
  context.beginPath();
  context.moveTo(-20, -38);
  context.lineTo(0, -102);
  context.lineTo(20, -38);
  context.closePath();
  context.fill();
}

function drawCloud(object) {
  context.fillStyle = object.color;
  context.beginPath();
  context.arc(-20, 0, 20, Math.PI * 0.5, Math.PI * 1.5);
  context.arc(0, -10, 24, Math.PI, 0);
  context.arc(24, 0, 20, Math.PI * 1.5, Math.PI * 0.5);
  context.closePath();
  context.fill();
}

function drawSun(object) {
  context.fillStyle = object.color;
  context.beginPath();
  context.arc(0, 0, 28, 0, Math.PI * 2);
  context.fill();
}

function drawMoon(object) {
  context.fillStyle = object.color;
  context.beginPath();
  context.arc(0, 0, 28, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "rgba(10,16,31,0.55)";
  context.beginPath();
  context.arc(10, -4, 24, 0, Math.PI * 2);
  context.fill();
}

function drawBird(object) {
  context.strokeStyle = object.color;
  context.lineWidth = 2.2;
  context.beginPath();
  context.moveTo(-12, 0);
  context.quadraticCurveTo(-5, -8, 0, 0);
  context.quadraticCurveTo(5, -8, 12, 0);
  context.stroke();
}

function drawRiver(object) {
  context.fillStyle = object.color;
  context.beginPath();
  context.moveTo(-120, -8);
  context.bezierCurveTo(-60, -32, 20, 14, 120, 0);
  context.bezierCurveTo(20, 42, -70, 18, -120, 14);
  context.closePath();
  context.fill();
}

function drawPerson(object) {
  context.fillStyle = object.color;
  context.beginPath();
  context.arc(0, -34, 14, 0, Math.PI * 2);
  context.fill();
  context.fillRect(-10, -18, 20, 52);
  context.fillRect(-18, 30, 10, 34);
  context.fillRect(8, 30, 10, 34);
  context.fillRect(-30, -10, 20, 9);
  context.fillRect(10, -10, 20, 9);
}

function drawCat(object) {
  context.fillStyle = object.color;
  context.beginPath();
  context.ellipse(0, 12, 22, 18, 0, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.moveTo(-18, -2);
  context.lineTo(-9, -20);
  context.lineTo(0, -4);
  context.closePath();
  context.fill();
  context.beginPath();
  context.moveTo(18, -2);
  context.lineTo(9, -20);
  context.lineTo(0, -4);
  context.closePath();
  context.fill();
}

function drawCar(object) {
  context.fillStyle = object.color;
  context.fillRect(-40, -16, 80, 24);
  context.beginPath();
  context.moveTo(-18, -16);
  context.lineTo(10, -34);
  context.lineTo(32, -34);
  context.lineTo(40, -16);
  context.closePath();
  context.fill();
  context.fillStyle = "#111827";
  context.beginPath();
  context.arc(-22, 10, 10, 0, Math.PI * 2);
  context.arc(22, 10, 10, 0, Math.PI * 2);
  context.fill();
}

function drawBuilding(object) {
  context.fillStyle = object.color;
  context.fillRect(-40, -120, 80, 140);
  context.fillStyle = "rgba(255, 232, 163, 0.72)";
  for (let row = 0; row < 5; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      context.fillRect(-28 + column * 22, -102 + row * 24, 10, 14);
    }
  }
}

function drawStar(object) {
  context.fillStyle = object.color;
  context.beginPath();
  context.arc(0, 0, 4.2, 0, Math.PI * 2);
  context.fill();
}

function drawDefaultObject(object) {
  context.fillStyle = object.color;
  context.fillRect(-20, -20, 40, 40);
}

function drawOverlay(scene) {
  context.save();
  context.fillStyle = "rgba(255,255,255,0.08)";
  context.fillRect(18, 18, 250, 54);
  context.fillStyle = "#f8fbff";
  context.font = '600 18px "Segoe UI Variable Display", sans-serif';
  context.fillText(scene.title || "未命名作品", 32, 46);
  context.fillStyle = "rgba(248,251,255,0.78)";
  context.font = '13px "Segoe UI Variable Display", sans-serif';
  context.fillText(`风格 ${scene.style} · 主题 ${scene.theme}`, 32, 64);
  context.restore();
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
    setStatus("error", "不支持");
    elements.assistantMessage.textContent = "当前浏览器不支持语音识别。你仍然可以点击左侧快捷指令体验原型。";
    return;
  }

  if (!appState.recognition) {
    const recognition = new SpeechRecognition();
    recognition.lang = "zh-CN";
    recognition.continuous = false;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setStatus("listening", "监听中");
      elements.assistantMessage.textContent = "正在听你说话，请直接描述画面或修改要求。";
    };

    recognition.onresult = async (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0].transcript)
        .join("");
      appState.transcript = transcript;
      elements.transcriptBox.textContent = transcript;

      const lastResult = event.results[event.results.length - 1];
      if (lastResult.isFinal) {
        await sendCommand(transcript);
      }
    };

    recognition.onerror = (event) => {
      setStatus("error", "识别失败");
      elements.assistantMessage.textContent = `语音识别失败：${event.error || "未知错误"}。你可以重试一次。`;
    };

    recognition.onend = () => {
      if (elements.statusBadge.textContent === "监听中") {
        setStatus("idle", "空闲");
      }
    };

    appState.recognition = recognition;
  }

  appState.recognition.start();
}

function stopRecognition() {
  if (appState.recognition) {
    appState.recognition.stop();
    setStatus("idle", "空闲");
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

elements.micButton.addEventListener("click", startRecognition);
elements.stopButton.addEventListener("click", stopRecognition);
elements.retryButton.addEventListener("click", () => sendCommand(appState.lastPrompt, "重新发送"));
elements.undoButton.addEventListener("click", () => sendCommand("撤销上一步", "按钮"));
elements.redoButton.addEventListener("click", () => sendCommand("重做", "按钮"));
elements.resetButton.addEventListener("click", () => sendCommand("重新开始", "按钮"));
elements.exportButton.addEventListener("click", () => {
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `voice-paint-${Date.now()}.png`;
  link.click();
  elements.assistantMessage.textContent = "PNG 已准备好导出。";
  speak("图片已经导出。");
});

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => sendCommand(chip.dataset.prompt, "快捷指令"));
});

fetchSession().catch((error) => {
  console.error(error);
  setStatus("error", "服务异常");
  elements.assistantMessage.textContent = "无法连接本地服务，请确认后端已经启动。";
});
