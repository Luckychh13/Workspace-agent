require("dotenv").config();
const readline = require("readline");
const { runAgent } = require("./llm");

const apiKey = process.env.GROQ_API_KEY;
if (!apiKey) {
  console.error(
    "Missing GROQ_API_KEY. Get a free key at https://console.groq.com/keys and put it in a .env file:\nGROQ_API_KEY=your_key_here"
  );
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

let history = [];

console.log("Workspace Agent ready. Type a command (or 'exit' to quit).");
console.log('e.g. "open my example session", "add https://react.dev to example-session", "list my sessions"\n');

function prompt() {
  rl.question("> ", async (line) => {
    const input = line.trim();
    if (!input) return prompt();
    if (["exit", "quit"].includes(input.toLowerCase())) {
      rl.close();
      return;
    }
    try {
      const { reply, history: newHistory } = await runAgent(input, history, apiKey);
      history = newHistory;
      // Keep history from growing unbounded
      if (history.length > 20) history = history.slice(-20);
      console.log(reply || "(done)");
    } catch (e) {
      console.error("Error:", e.message);
    }
    prompt();
  });
}

prompt();