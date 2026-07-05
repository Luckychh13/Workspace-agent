const fetch = require("node-fetch");
const tools = require("./tools");

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "llama-3.3-70b-versatile";

const TOOL_DEFS = [
  {
    type: "function",
    function: {
      name: "openSession",
      description:
        "Open a whole predefined study session (Chrome tabs + VS Code folder + apps) by name.",
      parameters: {
        type: "object",
        properties: {
          sessionName: { type: "string", description: "e.g. 'mern-study'" },
        },
        required: ["sessionName"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "openChromeTabs",
      description: "Open one or more URLs as new tabs in Chrome.",
      parameters: {
        type: "object",
        properties: {
          urls: { type: "array", items: { type: "string" } },
        },
        required: ["urls"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "openVSCode",
      description: "Open a folder path in VS Code.",
      parameters: {
        type: "object",
        properties: { folderPath: { type: "string" } },
        required: ["folderPath"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "openApp",
      description: "Open a registered app (e.g. 'postman') by its config key.",
      parameters: {
        type: "object",
        properties: { appKey: { type: "string" } },
        required: ["appKey"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "readFile",
      description: "Read and return the text content of a file at a given path.",
      parameters: {
        type: "object",
        properties: { filePath: { type: "string" } },
        required: ["filePath"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "listSessions",
      description: "List all currently configured sessions and their contents.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "createOrUpdateSession",
      description:
        "Create a new session or overwrite fields of an existing one (chrome tabs, vscode path, apps).",
      parameters: {
        type: "object",
        properties: {
          sessionName: { type: "string" },
          description: { type: "string" },
          chromeTabs: { type: "array", items: { type: "string" } },
          vscodePath: { type: "string" },
          apps: { type: "array", items: { type: "string" } },
        },
        required: ["sessionName"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "addTabToSession",
      description: "Add one URL to an existing session's Chrome tabs.",
      parameters: {
        type: "object",
        properties: {
          sessionName: { type: "string" },
          url: { type: "string" },
        },
        required: ["sessionName", "url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "registerApp",
      description: "Register or update the file path of an app so it can be opened by key.",
      parameters: {
        type: "object",
        properties: {
          appKey: { type: "string" },
          appPath: { type: "string" },
        },
        required: ["appKey", "appPath"],
      },
    },
  },
];

function buildSystemPrompt(sessionNames, appKeys) {
  return `You are a helpful local desktop assistant on Windows.
You have tools to open Chrome tabs, open VS Code, open apps like Postman, read files, and manage
"sessions" (named groups of tabs/apps/folders) saved in a local config file.

The sessions that currently exist are: ${
    sessionNames.length ? sessionNames.join(", ") : "(none yet)"
  }
The apps that currently exist are: ${appKeys.length ? appKeys.join(", ") : "(none yet)"}

Only call openSession or openApp with a name from those exact lists. If the user refers to a
session or app that isn't in the list (including close-but-not-exact names, e.g. "study" when the
real session is "example-session"), do NOT guess or invent a name - call listSessions, then ask the
user which one they meant, or offer to create it with createOrUpdateSession.

When the user asks to add/remove/change what gets opened, use createOrUpdateSession or
addTabToSession to actually persist the change - don't just say you will. Be concise in your replies.`;
}

async function callGroq(messages, apiKey) {
  const res = await fetch(GROQ_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      tools: TOOL_DEFS,
      tool_choice: "auto",
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    const err = new Error(`Groq API error (${res.status}): ${text}`);
    err.status = res.status;
    err.body = text;
    throw err;
  }
  return res.json();
}

async function runAgent(userMessage, history, apiKey) {
  const config = tools.loadConfig();
  const sessionNames = Object.keys(config.sessions || {});
  const appKeys = Object.keys(config.apps || {});

  const messages = [
    { role: "system", content: buildSystemPrompt(sessionNames, appKeys) },
    ...history,
    { role: "user", content: userMessage },
  ];

  // Agentic loop: keep calling the model until it stops requesting tools
  for (let step = 0; step < 6; step++) {
    let data;
    try {
      data = await callGroq(messages, apiKey);
    } catch (e) {
      // Groq sometimes garbles its own function-call syntax (tool_use_failed).
      // Nudge it once with a stricter instruction instead of crashing the CLI.
      if (e.status === 400 && e.body && e.body.includes("tool_use_failed")) {
        messages.push({
          role: "system",
          content:
            "Your previous tool call was malformed. Call exactly one tool at a time, " +
            "using only the exact session/app names listed above, with valid JSON arguments.",
        });
        try {
          data = await callGroq(messages, apiKey);
        } catch (e2) {
          return {
            reply:
              "The model got confused trying to match that to a real session/app. " +
              "Try `list my sessions` to see what's actually configured, or be more specific.",
            history: messages.slice(1),
          };
        }
      } else {
        throw e;
      }
    }

    const choice = data.choices[0].message;
    messages.push(choice);

    if (!choice.tool_calls || choice.tool_calls.length === 0) {
      return { reply: choice.content, history: messages.slice(1) }; // drop system msg
    }

    for (const call of choice.tool_calls) {
      const fn = tools[call.function.name];
      let args = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch (_) {}

      let result;
      if (!fn) {
        result = { ok: false, error: `Unknown tool: ${call.function.name}` };
      } else {
        try {
          result = await fn(args);
        } catch (e) {
          result = { ok: false, error: e.message };
        }
      }

      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });
    }
  }

  return {
    reply: "(Stopped after too many tool steps - something may be looping.)",
    history: messages.slice(1),
  };
}

module.exports = { runAgent };