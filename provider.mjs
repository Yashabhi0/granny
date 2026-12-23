import {margaretPrompt} from "./margaret-prompt.mjs";
import {validModelText} from "./dist/model-response.mjs";

export function configureProvider(env = process.env, request = fetch) {
  const kind = env.AI_PROVIDER || (env.OPENAI_API_KEY ? "openai" : "off");
  if (kind === "off") return null;
  if (!["openai", "compatible"].includes(kind)) throw new Error("Set AI_PROVIDER to off, openai or compatible.");
  const key = kind === "openai" ? env.OPENAI_API_KEY : env.AI_API_KEY;
  const base = kind === "openai" ? "https://api.openai.com/v1" : env.AI_BASE_URL;
  const model = env.AI_MODEL || (kind === "openai" ? "gpt-6.1-terra" : "");
  if (!base || !model || (kind === "openai" && !key)) throw new Error("The selected dialogue provider is missing configuration.");
  const endpoint = new URL(base.replace(/\/+$/, "") + "/chat/completions");
  if (endpoint.protocol !== "https:" && !(endpoint.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname))) {
    throw new Error("Use HTTPS for remote providers.");
  }
  const timeout = Math.min(2500, Math.max(200, Number(env.AI_TIMEOUT_MS) || 2300));
  return {
    label: kind === "openai" ? "OpenAI" : "the configured AI provider",
    async generate(context, signal) {
      const payload = {
        model, store: false, max_completion_tokens: 120,
        messages: [
          {role: "system", content: margaretPrompt},
          {role: "user", content: JSON.stringify(context)}
        ],
        response_format: {
          type: "json_schema",
          json_schema: {name: "margaret_dialogue", strict: true, schema: {
            type: "object", properties: {text: {type: "string"}},
            required: ["text"], additionalProperties: false
          }}
        }
      };
      if (kind === "openai" && /^gpt-6/.test(model)) payload.reasoning_effort = "none";
      const response = await request(endpoint, {
        method: "POST",
        headers: {"Content-Type": "application/json", ...(key && {Authorization: "Bearer " + key})},
        body: JSON.stringify(payload),
        signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
        redirect: "error"
      });
      if (!response.ok) {
        await response.body?.cancel();
        return null;
      }
      const choice = (await response.json()).choices?.[0];
      if (choice?.finish_reason !== "stop" || choice.message?.refusal) return null;
      const data = JSON.parse(choice.message?.content);
      return data && Object.keys(data).length === 1 ? validModelText(data.text) : null;
    }
  };
}

