const express = require("express");
const path = require("node:path");
const { getSnapshot, handleCommand } = require("./server/session-store");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_request, response) => {
  response.json({ ok: true, timestamp: Date.now() });
});

app.get("/api/session", (_request, response) => {
  response.json(getSnapshot());
});

app.post("/api/command", (request, response) => {
  const { text } = request.body || {};
  const payload = handleCommand(text);
  response.json(payload);
});

app.listen(port, () => {
  console.log(`AI Voice Painter is running at http://localhost:${port}`);
});
