const express = require("express");
const path = require("node:path");
const {
  getSnapshot,
  generateImage,
  editImage,
  undo,
  redo,
  resetSession,
} = require("./server/session-store");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_request, response) => {
  response.json({ ok: true, timestamp: Date.now() });
});

app.get("/api/session", (_request, response) => {
  response.json(getSnapshot());
});

app.post("/api/generate", async (request, response) => {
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

app.post("/api/edit", async (request, response) => {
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

app.post("/api/undo", (_request, response) => {
  const result = undo();
  response.status(result.ok ? 200 : 400).json(result);
});

app.post("/api/redo", (_request, response) => {
  const result = redo();
  response.status(result.ok ? 200 : 400).json(result);
});

app.post("/api/reset", (_request, response) => {
  const result = resetSession();
  response.json(result);
});

app.listen(port, () => {
  console.log(`AI Painter is running at http://localhost:${port}`);
});
