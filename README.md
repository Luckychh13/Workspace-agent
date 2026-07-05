# Workspace Agent

A command-line AI agent for Windows that opens your apps and browser tabs on
command, and edits its own config so you can teach it new setups just by
talking to it.

## Why I built this

I was manually opening the same handful of Chrome tabs, a VS Code project,
and Postman every time I sat down to study. Instead of just writing a
one-off script for that, I used it as an excuse to actually build and
understand a **tool-calling AI agent** - the pattern behind most "AI agent"
products - rather than just reading about one. The result is small and
personal, but the underlying loop is the real thing.

## How it works

1. You type a command, e.g. `open my example session`.
2. That text goes to an LLM (Groq's free API, OpenAI-compatible) along with
   a list of **tools** it's allowed to call: `openChromeTabs`, `openVSCode`,
   `openApp`, `readFile`, `createOrUpdateSession`, and a few others.
3. The model decides which tool(s) to call and with what arguments.
4. Node actually executes those tools - real `child_process` calls that open
   apps/tabs on your machine.
5. The tool results go back to the model, which replies to you in plain English.

The model never touches your filesystem or apps directly - it can only
request one of the specific functions defined in `src/tools.js`, so the
"AI" part stays sandboxed to a known, fixed set of actions.

## Setup

1. Install [Node.js](https://nodejs.org) if you don't have it.
2. In this folder, run:
   ```
   npm install
   ```
3. Get a **free** Groq API key at https://console.groq.com/keys
4. Copy `.env.example` to `.env` and paste your key in:
   ```
   copy .env.example .env
   ```
   then edit `.env` so it has `GROQ_API_KEY=gsk_...`
5. Copy the config template and make it your own:
   ```
   copy config.example.json config.json
   ```
   Then edit `config.json`:
   - Rename `example-session` to whatever you like, and swap in your own
     Chrome tabs, VS Code project folder, and app list. The example file
     just shows the shape - it's meant to be replaced with your own workflow
     (study sessions, work setup, a game-dev routine, whatever you open often).
   - Set `apps.postman` (or any app you use) to its real `.exe` path on your
     machine (right-click its shortcut > Properties > "Target" to find it).
   - `apps.vscode` is left as `"code"` - this works once you've enabled the
     VS Code CLI (Command Palette > "Shell Command: Install 'code' command in PATH").
   - `config.json` is gitignored on purpose, since it'll hold your personal
     paths - `config.example.json` is the generic template that's safe to commit.
6. Run it:
   ```
   npm start
   ```

## Example commands once it's running

```
> open my example session
> add https://react.dev to example-session
> create a new session called "leetcode" with tabs https://leetcode.com and https://neetcode.io
> what sessions do I have?
> read the file C:\Users\me\projects\my-app\README.md
> register app called notion at C:\Users\me\AppData\Local\Notion\Notion.exe
> exit
```

## Extending it

- Add a new tool: write a function in `src/tools.js`, export it, then add a
  matching schema block to `TOOL_DEFS` in `src/llm.js` so the model knows it exists.
- Want it to summarize a file instead of dumping raw text? Change `readFile`
  in `tools.js`, or add a `summarizeFile` tool that routes the content back
  through the LLM.
- Want voice input, hotkeys, or a tray icon instead of typing? Natural next
  steps once this core loop feels solid.

## Tech stack

- **Node.js** (CLI, `child_process`, `fs`) - no framework, just plumbing
- **Groq API** (`llama-3.3-70b-versatile`) via an OpenAI-compatible
  `/chat/completions` endpoint with function/tool calling
- **JSON config** as the agent's persistent "memory" of sessions and apps

## Notes on "free"

Groq's free tier is generous for personal use (rate-limited, not unlimited)
and needs no billing info to start. If you ever hit limits, Google's Gemini
free tier is a solid alternative with a very similar tool-calling API shape.