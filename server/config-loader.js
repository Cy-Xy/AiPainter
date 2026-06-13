const fs = require("node:fs");
const path = require("node:path");

const CONFIG_DIR = path.join(__dirname, "..", "config");
const CONFIG_FILE = path.join(CONFIG_DIR, "ai-providers.json");
const EXAMPLE_FILE = path.join(CONFIG_DIR, "ai-providers.example.json");

function ensureConfigFiles() {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }

  if (!fs.existsSync(EXAMPLE_FILE)) {
    throw new Error("Missing config/ai-providers.example.json template.");
  }
}

function loadAiConfig() {
  ensureConfigFiles();

  if (!fs.existsSync(CONFIG_FILE)) {
    const example = JSON.parse(fs.readFileSync(EXAMPLE_FILE, "utf8"));
    return {
      source: "example",
      config: example,
      ready: false,
      reason: "missing-user-config",
    };
  }

  const config = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  const provider = config.providers?.[config.activeProvider];
  const hasRealKey = Boolean(provider?.apiKey) && !String(provider.apiKey).includes("REPLACE_WITH");

  return {
    source: "user",
    config,
    ready: hasRealKey,
    reason: hasRealKey ? null : "config-not-ready",
  };
}

module.exports = {
  loadAiConfig,
  CONFIG_FILE,
  EXAMPLE_FILE,
};
