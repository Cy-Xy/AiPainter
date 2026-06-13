const { createBaseState, applyOperation } = require("./scene-engine");
const { parseCommands } = require("./command-parser");

const state = createBaseState();

function getSnapshot() {
  return JSON.parse(JSON.stringify(state));
}

function handleCommand(text) {
  const parsedList = parseCommands(text);
  if (parsedList.length === 0 || parsedList.every((item) => item.intent === "empty")) {
    return {
      parsed: parsedList,
      result: { changed: false, message: "没有识别到有效指令，请再说一次。" },
      state: getSnapshot(),
    };
  }

  const messages = [];
  let changed = false;

  parsedList.forEach((parsed) => {
    const result = applyOperation(state, parsed);
    if (result && result.message) {
      messages.push(result.message);
    }
    if (result && result.changed !== false) {
      changed = true;
    }
  });

  return {
    parsed: parsedList,
    result: {
      changed,
      message: messages.join(" "),
    },
    state: getSnapshot(),
  };
}

module.exports = {
  getSnapshot,
  handleCommand,
};
