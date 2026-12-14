#!/usr/bin/env node
import readline from "node:readline";

const BASE_URL = (process.env.LMSTUDIO_BASE_URL || "http://127.0.0.1:1234/v1").replace(/\/+$/, "");
const DEFAULT_MODEL = process.env.LMSTUDIO_MODEL || "";

const TOOLS = [
  {
    name: "lmstudio_list_models",
    description: "List models currently available/loaded in the local LM Studio server.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "lmstudio_chat",
    description:
      "Send a prompt to the local LM Studio model (e.g. Gemma 4 12B QAT) and return its response.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description: "The prompt or question to send to the local model.",
        },
        system: {
          type: "string",
          description: "Optional system prompt to guide the model's behavior.",
        },
        model: {
          type: "string",
          description: "Optional LM Studio model ID. Defaults to the first loaded model.",
        },
        temperature: {
          type: "number",
          description: "Sampling temperature (default: 0.7).",
        },
        max_tokens: {
          type: "integer",
          description: "Maximum tokens to generate (default: 2048).",
        },
      },
      required: ["prompt"],
    },
  },
];

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function sendResult(id, result) {
  send({ jsonrpc: "2.0", id, result });
}

function sendError(id, code, message) {
  send({ jsonrpc: "2.0", id, error: { code, message } });
}

async function fetchModels() {
  const res = await fetch(`${BASE_URL}/models`);
  if (!res.ok) {
    throw new Error(`LM Studio /models returned HTTP ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  return Array.isArray(data?.data) ? data.data : [];
}

async function resolveModel(explicitModel) {
  if (explicitModel) return explicitModel;
  if (DEFAULT_MODEL) return DEFAULT_MODEL;
  const models = await fetchModels();
  if (models.length > 0 && models[0].id) {
    return models[0].id;
  }
  throw new Error("No model is loaded in LM Studio. Load Gemma 4 12B QAT and start the local server.");
}

async function handleToolCall(name, args = {}) {
  if (name === "lmstudio_list_models") {
    const models = await fetchModels();
    const ids = models.map((m) => m.id).filter(Boolean);
    const text =
      ids.length > 0
        ? `Loaded/available LM Studio models:\n${ids.map((id) => `- ${id}`).join("\n")}`
        : "LM Studio is reachable, but no models were returned by /v1/models.";
    return { content: [{ type: "text", text }] };
  }

  if (name === "lmstudio_chat") {
    const prompt = typeof args.prompt === "string" ? args.prompt : "";
    if (!prompt.trim()) {
      return {
        isError: true,
        content: [{ type: "text", text: "Missing required 'prompt' string." }],
      };
    }

    const model = await resolveModel(args.model);
    const messages = [];
    if (typeof args.system === "string" && args.system.trim()) {
      messages.push({ role: "system", content: args.system });
    }
    messages.push({ role: "user", content: prompt });

    const body = {
      model,
      messages,
      temperature: typeof args.temperature === "number" ? args.temperature : 0.7,
      max_tokens: typeof args.max_tokens === "number" ? args.max_tokens : 2048,
      stream: false,
    };

    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      throw new Error(`LM Studio /chat/completions returned HTTP ${res.status}: ${await res.text()}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      throw new Error(`Unexpected response format from LM Studio: ${JSON.stringify(data)}`);
    }

    return {
      content: [{ type: "text", text: `[Model: ${model}]\n\n${content}` }],
    };
  }

  return {
    isError: true,
    content: [{ type: "text", text: `Unknown tool: ${name}` }],
  };
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== "object") return;
  const { id, method, params } = msg;

  // Notifications have no id and expect no response.
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === "initialize") {
      const protocolVersion = params?.protocolVersion || "2024-11-05";
      sendResult(id, {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "lmstudio-mcp", version: "1.0.0" },
      });
      return;
    }

    if (method === "ping") {
      sendResult(id, {});
      return;
    }

    if (method === "tools/list") {
      sendResult(id, { tools: TOOLS });
      return;
    }

    if (method === "tools/call") {
      const result = await handleToolCall(params?.name, params?.arguments);
      sendResult(id, result);
      return;
    }

    sendError(id, -32601, `Method not found: ${method}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (method === "tools/call") {
      sendResult(id, {
        isError: true,
        content: [
          {
            type: "text",
            text: `LM Studio error (${BASE_URL}): ${message}. Make sure LM Studio Local Server is running on port 1234.`,
          },
        ],
      });
    } else {
      sendError(id, -32603, message);
    }
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const parsed = JSON.parse(trimmed);
    handleMessage(parsed);
  } catch (err) {
    process.stderr.write(`Invalid JSON-RPC input: ${err}\n`);
  }
});
