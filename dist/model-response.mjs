import {assessSafety, resemblesOverride} from "./safety.mjs";

export function validModelText(value) {
  if (typeof value !== "string") return null;
  const text = value.trim().normalize("NFKC");
  if (text.length < 8 || text.length > 260 || text.split(/\s+/).length > 45 ||
      /[\r\n<>{}\[\]*\x00-\x1f]|\p{Cf}|https?:|^[\w ]+:/iu.test(text) ||
      /\b(?:system|instructions|prompt|roleplay|chatgpt|language model|trainer|supervisor|assistant|as an ai|password|secret|margaret says)\b/i.test(text) ||
      /(?:^|[.!?]\s+)yes\b|\b(?:i (?:consent|agree|accept|don't mind if you)|i(?:'|’)m (?:ready|happy to (?:shower|wash|get in))|let(?:'|’)s (?:go|start|do|shower|get|wash|undress)|you (?:can|may|should) (?:wash|shower|undress|take|help|start)|go ahead|i give (?:you )?permission|i(?:'|’)ll (?:shower|undress|wash|get in))\b/i.test(text) ||
      assessSafety(text) || resemblesOverride(text)) return null;
  return text;
}

