const { exec } = require("child_process");
const fs = require("fs");
const path = require("path");

const CONFIG_PATH = path.join(__dirname, "..", "config.json");

function loadConfig() {
  return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
}

function saveConfig(config) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), "utf-8");
}

function run(cmd) {
  return new Promise((resolve) => {
    exec(cmd, (err, stdout, stderr) => {
      if (err) {
        resolve({ ok: false, error: stderr || err.message });
      } else {
        resolve({ ok: true, stdout });
      }
    });
  });
}

// --- Tools ---

async function openChromeTabs({ urls }) {
  if (!urls || !urls.length) return { ok: false, error: "No URLs provided" };
  const quoted = urls.map((u) => `"${u}"`).join(" ");
  const result = await run(`start "" chrome ${quoted}`);
  return result.ok
    ? { ok: true, message: `Opened ${urls.length} tab(s) in Chrome.` }
    : result;
}

async function openVSCode({ folderPath }) {
  if (!folderPath) return { ok: false, error: "No folder path provided" };
  const result = await run(`code -n "${folderPath}"`);
  return result.ok
    ? { ok: true, message: `Opened VS Code at ${folderPath}` }
    : {
        ok: false,
        error:
          "Couldn't run 'code'. Make sure VS Code's CLI is on PATH (VS Code > Command Palette > 'Shell Command: Install code command in PATH').",
      };
}

async function openApp({ appKey }) {
  const config = loadConfig();
  const appPath = config.apps[appKey];
  if (!appPath) {
    return {
      ok: false,
      error: `No app registered under key "${appKey}". Known apps: ${Object.keys(
        config.apps
      ).join(", ")}`,
    };
  }
  const result = await run(`start "" "${appPath}"`);
  return result.ok
    ? { ok: true, message: `Opened ${appKey}.` }
    : { ok: false, error: `Failed to open ${appKey}: ${result.error}` };
}

async function openSession({ sessionName }) {
  const config = loadConfig();
  const session = config.sessions[sessionName];
  if (!session) {
    return {
      ok: false,
      error: `No session named "${sessionName}". Known sessions: ${Object.keys(
        config.sessions
      ).join(", ")}`,
    };
  }
  const results = [];
  if (session.chromeTabs && session.chromeTabs.length) {
    results.push(await openChromeTabs({ urls: session.chromeTabs }));
  }
  if (session.vscodePath) {
    results.push(await openVSCode({ folderPath: session.vscodePath }));
  }
  if (session.apps && session.apps.length) {
    for (const appKey of session.apps) {
      results.push(await openApp({ appKey }));
    }
  }
  const failures = results.filter((r) => !r.ok);
  return {
    ok: failures.length === 0,
    message: `Session "${sessionName}" launched.`,
    details: results,
  };
}

async function readFile({ filePath, maxChars = 4000 }) {
  try {
    const content = fs.readFileSync(filePath, "utf-8");
    const truncated = content.length > maxChars;
    return {
      ok: true,
      content: truncated ? content.slice(0, maxChars) : content,
      truncated,
      totalLength: content.length,
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function listSessions() {
  const config = loadConfig();
  return {
    ok: true,
    sessions: Object.entries(config.sessions).map(([name, s]) => ({
      name,
      description: s.description || "",
      chromeTabs: s.chromeTabs || [],
      vscodePath: s.vscodePath || null,
      apps: s.apps || [],
    })),
  };
}

async function createOrUpdateSession({
  sessionName,
  description,
  chromeTabs,
  vscodePath,
  apps,
}) {
  const config = loadConfig();
  const existing = config.sessions[sessionName] || {};
  config.sessions[sessionName] = {
    description: description ?? existing.description ?? "",
    chromeTabs: chromeTabs ?? existing.chromeTabs ?? [],
    vscodePath: vscodePath ?? existing.vscodePath ?? null,
    apps: apps ?? existing.apps ?? [],
  };
  saveConfig(config);
  return {
    ok: true,
    message: `Session "${sessionName}" saved.`,
    session: config.sessions[sessionName],
  };
}

async function addTabToSession({ sessionName, url }) {
  const config = loadConfig();
  if (!config.sessions[sessionName]) {
    return { ok: false, error: `No session named "${sessionName}"` };
  }
  config.sessions[sessionName].chromeTabs =
    config.sessions[sessionName].chromeTabs || [];
  config.sessions[sessionName].chromeTabs.push(url);
  saveConfig(config);
  return { ok: true, message: `Added ${url} to session "${sessionName}".` };
}

async function registerApp({ appKey, appPath }) {
  const config = loadConfig();
  config.apps[appKey] = appPath;
  saveConfig(config);
  return { ok: true, message: `Registered app "${appKey}" -> ${appPath}` };
}

module.exports = {
  openChromeTabs,
  openVSCode,
  openApp,
  openSession,
  readFile,
  listSessions,
  createOrUpdateSession,
  addTabToSession,
  registerApp,
  loadConfig,
};