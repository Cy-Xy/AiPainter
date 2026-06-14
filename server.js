const express = require("express");
const path = require("node:path");
const {
  getSnapshot,
  updateMode,
  generateImage,
  editImage,
  executeDrawCommand,
  undo,
  redo,
  resetSession,
} = require("./server/session-store");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json({ limit: "4mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_request, response) => {
  response.json({ ok: true, timestamp: Date.now() });
});

app.get("/api/session", (_request, response) => {
  response.json(getSnapshot());
});

app.post("/api/mode", (request, response) => {
  response.json(updateMode(request.body?.mode));
});

app.post("/api/draw/command", async (request, response) => {
  try {
    const { prompt, width, height } = request.body || {};
    if (!String(prompt || "").trim()) {
      response.status(400).json({
        ok: false,
        message: "请输入绘图指令后再提交。",
        state: getSnapshot(),
      });
      return;
    }

    const result = await executeDrawCommand({ prompt, width, height });
    response.status(result.ok ? 200 : 400).json(result);
  } catch (error) {
    response.status(500).json({
      ok: false,
      message: error.message || "执行绘图指令时出现服务异常。",
      state: getSnapshot(),
    });
  }
});

app.post("/api/image/generate", async (request, response) => {
  try {
    const { prompt, width, height } = request.body || {};
    if (!String(prompt || "").trim()) {
      response.status(400).json({
        ok: false,
        message: "请输入图片描述后再生成。",
        state: getSnapshot(),
      });
      return;
    }

    const result = await generateImage({ prompt, width, height });
    response.status(result.ok ? 200 : 400).json(result);
  } catch (error) {
    response.status(500).json({
      ok: false,
      message: error.message || "生成图片时出现服务异常。",
      state: getSnapshot(),
    });
  }
});

app.post("/api/image/edit", async (request, response) => {
  try {
    const { prompt, width, height, selection } = request.body || {};
    if (!String(prompt || "").trim()) {
      response.status(400).json({
        ok: false,
        message: "请输入修改描述后再提交。",
        state: getSnapshot(),
      });
      return;
    }

    const result = await editImage({ prompt, width, height, selection });
    response.status(result.ok ? 200 : 400).json(result);
  } catch (error) {
    response.status(500).json({
      ok: false,
      message: error.message || "修改图片时出现服务异常。",
      state: getSnapshot(),
    });
  }
});

app.post("/api/undo", (request, response) => {
  const result = undo(request.body?.mode);
  response.status(result.ok ? 200 : 400).json(result);
});

app.post("/api/redo", (request, response) => {
  const result = redo(request.body?.mode);
  response.status(result.ok ? 200 : 400).json(result);
});

app.post("/api/reset", (request, response) => {
  response.json(resetSession(request.body?.mode));
});

app.listen(port, () => {
  console.log(`AI Painter is running at http://localhost:${port}`);
});
