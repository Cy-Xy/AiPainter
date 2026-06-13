function parseCommands(text) {
  const prompt = String(text || "").trim();
  const segments = splitCommandText(prompt);
  const parsed = mergeFollowupSegments(segments.map((segment) => parseSingleCommand(segment)));
  const actionable = parsed.filter((item) => item.intent !== "empty");

  if (actionable.length > 1 && actionable.every((item) => item.intent === "generate")) {
    return [{ intent: "generate", prompt }];
  }

  return parsed;
}

function parseSingleCommand(text) {
  const prompt = String(text || "").trim();
  const normalized = prompt.replace(/\s+/g, "");

  if (!normalized) {
    return { intent: "empty", prompt };
  }

  if (/你能做什么|帮助|怎么用|能做什么/.test(normalized)) {
    return { intent: "help", prompt };
  }

  if (/撤销|回退|上一步/.test(normalized)) {
    return { intent: "undo", prompt };
  }

  if (/重做|恢复|恢复刚才/.test(normalized)) {
    return { intent: "redo", prompt };
  }

  if (/重新开始|清空|新建作品|开始新的作品/.test(normalized)) {
    return { intent: "reset", prompt };
  }

  if (/重绘|重画|局部重绘|局部重画|补画|细化|优化一下|只改|只重画|只重绘|改一下这部分|改一小部分|补一下/.test(normalized)) {
    return {
      intent: "redraw-part",
      objectType: detectObjectType(normalized),
      target: detectAreaTarget(normalized),
      direction: detectDirection(normalized),
      prompt,
    };
  }

  if (/加|添加|增加|再来/.test(normalized)) {
    const objectType = detectObjectType(normalized);
    if (objectType) {
      return { intent: "add", objectType, prompt };
    }
  }

  if (/删除|去掉|移除/.test(normalized)) {
    return { intent: "remove", objectType: detectObjectType(normalized), prompt };
  }

  if (/亮一点|更亮|更明亮|调亮|更暗|调暗|更深|更蓝|更红|更绿|更黄|改成.*色|变成.*色/.test(normalized)) {
    return {
      intent: "adjust-color",
      target: detectAreaTarget(normalized) || "all",
      amount: /暗|深/.test(normalized) ? -1 : 1,
      color: detectColor(normalized),
      prompt,
    };
  }

  if (/大一点|更大|高一点|更高|小一点|更小/.test(normalized)) {
    return {
      intent: "scale-object",
      objectType: detectObjectType(normalized),
      amount: /小/.test(normalized) ? -0.2 : 0.25,
      prompt,
    };
  }

  const direction = detectDirection(normalized);
  if (direction) {
    return { intent: "move-object", objectType: detectObjectType(normalized), direction, prompt };
  }

  return { intent: "generate", prompt };
}

function splitCommandText(text) {
  return String(text || "")
    .split(/[，。；;、]/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function mergeFollowupSegments(parsed) {
  const merged = [];

  parsed.forEach((item) => {
    const previous = merged[merged.length - 1];
    const shouldAttach =
      previous &&
      previous.intent === "redraw-part" &&
      item.intent === "generate" &&
      !detectObjectType(item.prompt) &&
      !/生成|画一幅|重新生成|做一张/.test(item.prompt);

    if (shouldAttach) {
      previous.prompt = `${previous.prompt}，${item.prompt}`;
      return;
    }

    merged.push(item);
  });

  return merged;
}

function detectObjectType(text) {
  const pairs = [
    ["tree", /树|松树|椰树/],
    ["house", /房子|小屋|屋子/],
    ["mountain", /雪山|山峰|高山|山/],
    ["cloud", /云/],
    ["sun", /太阳/],
    ["moon", /月亮|月球/],
    ["bird", /鸟/],
    ["river", /河|溪流|海浪|水面|湖/],
    ["person", /人物|主角|女孩|男孩|女人|男人|人/],
    ["cat", /猫/],
    ["car", /车|汽车|悬浮车/],
    ["building", /建筑|大楼|楼/],
    ["star", /星|雪花/],
  ];

  const match = pairs.find((entry) => entry[1].test(text));
  return match ? match[0] : null;
}

function detectColor(text) {
  const pairs = [
    ["blue", /蓝/],
    ["red", /红/],
    ["yellow", /黄|金/],
    ["white", /白/],
    ["green", /绿/],
    ["pink", /粉/],
    ["purple", /紫/],
    ["orange", /橙/],
    ["dark", /黑|暗|深/],
  ];

  const match = pairs.find((entry) => entry[1].test(text));
  return match ? match[0] : null;
}

function detectAreaTarget(text) {
  if (/天空|天幕/.test(text)) return "sky";
  if (/地面|草地|地板|海面|水面/.test(text)) return "ground";
  return null;
}

function detectDirection(text) {
  if (/往左|左移|左边|左侧/.test(text)) return "left";
  if (/往右|右移|右边|右侧/.test(text)) return "right";
  if (/往上|上移|上方|上面/.test(text)) return "up";
  if (/往下|下移|下方|下面/.test(text)) return "down";
  return null;
}

module.exports = {
  parseCommands,
};
