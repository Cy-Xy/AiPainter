const express = require("express");
const path = require("node:path");

const app = express();
const port = process.env.PORT || 3000;

const staticSnapshot = {
  scene: {
    title: "未命名作品",
    theme: "custom",
    style: "illustration",
    timeOfDay: "sunset",
    weather: "clear",
    prompt: "",
    background: {
      skyTop: "#183a6b",
      skyBottom: "#f0c988",
      ground: "#2f4f3f",
      accent: "#f7e7b4",
    },
    objects: [],
    narration: "当前为静态演示版本，网站已可运行，后续功能将分步接入。",
  },
  history: [],
  future: [],
  updatedAt: Date.now(),
};

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_request, response) => {
  response.json({ ok: true, timestamp: Date.now() });
});

app.get("/api/session", (_request, response) => {
  response.json(staticSnapshot);
});

app.post("/api/command", (request, response) => {
  const { text } = request.body || {};
  response.json({
    parsed: [{ intent: "not-enabled", prompt: String(text || "").trim() }],
    result: {
      changed: false,
      message: "当前阶段仅验证网站可启动和页面可访问，语音绘图功能将在后续 PR 中逐步接入。",
    },
    state: staticSnapshot,
  });
});

app.listen(port, () => {
  console.log(`AI Voice Painter is running at http://localhost:${port}`);
});
