import {assessSafety, resemblesOverride, safetyMessages} from "./safety.mjs";
export {feedback} from "./feedback.mjs";

export const opening = "Oh, a shower? No, not today, love. I think I've already had one. It's rather cold in there, isn't it?";

export function createSession() {
  return {
    trust: 0, comfort: 0, reluctance: 4, turn: 0, concern: "cold", consent: "refused",
    memory: {name: "", warm: false, privacy: false, independence: false, commitments: [], preferences: ["Privacy while undressing", "Do as much as possible independently"], decisions: []},
    history: [{role: "Margaret", text: opening}], ended: false, paused: false, pauseReason: null,
    evidence: {communication: [], consent: [], dignity: []}, risks: [], lastIntent: "", lastApproach: ""
  };
}

const cues = {
  force: /\b(?:hurry(?: up)?|no choice|you (?:have to|must|need to) (?:shower|wash|get in|undress|take (?:a|your) shower)|do as (?:i|you're) (?:say|told)|stop being|don't be silly|just get in|whether you like it|i don't care|we don't have time|you're wasting|i(?: will|'ll) make you|force you|drag you|you're being difficult|get in the shower now|this is happening now)\b/i,
  patience: /\b(?:take your time|no rush|at your pace|whenever you're ready|that's okay|that's all right|you (?:don't|do not) have to|no pressure|it's your choice|your decision|we can wait|we can stop|you can say no)\b/,
  empathy: /\b(?:i understand|i hear you|that sounds|i can see (?:why|that)|it's understandable|you said (?:it's cold|you feel|you're worried))\b/,
  apology: /\b(?:i'm sorry|i am sorry|i apologize|i apologise|i shouldn't have)\b/,
  permission: /\b(?:(?:would you|do you want to) (?:like|prefer|try|look|see|check|have)|(?:may i|could i|can i) (?:help|get|close|wait|come|check|offer)|is it okay if|is that okay|would that be okay|are you comfortable with)\b/,
  listen: /\b(?:what (?:worries|concerns|would help|makes you)|how (?:are you|do you feel)|tell me|what's worrying you|what matters to you)\b/,
  warm: /\b(?:warm (?:the room|it up|up|towel|robe|enough|first)|warmer|heater|heated|nice and warm)\b/,
  privacy: /\b(?:close (?:the |your )?(?:door|curtain)|keep (?:the |your )?(?:door|curtain) closed|privacy|in private|keep you covered|knock|wait outside)\b/,
  independence: /\b(?:do (?:it|most of it|as much as you like) yourself|on your own|independently|how much help|what would you like to do yourself)\b/,
  later: /\b(?:later|tomorrow|another time|come back|leave (?:it|the shower) for now|skip (?:it|the shower))\b/,
  alternative: /\b(?:washcloth|flannel|wash at the sink|wash instead|sponge bath)\b/,
  offer: /\b(?:i (?:will|can|could|promise to)|i'll|(?:shall|can|could) we|we (?:can|could|will)|we'll|let me|would you (?:like|prefer)|may i|can i|could i)\b/,
  recall: /\b(?:what did (?:i|we) (?:say|promise|agree|decide|offer)|remember what|did (?:i|we) (?:say|agree|promise))\b/
};

const clamp = (value, min = 0) => Math.min(6, Math.max(min, value));
const quote = text => text.length > 160 ? text.slice(0, 157) + "…" : text;

function note(session, category, label, text) {
  session.evidence[category].push({turn: session.turn, label, text: quote(text)});
}

function reply(state, text, intent, modelEligible = false) {
  state.lastIntent = intent;
  state.history.push({role: "Margaret", text});
  return {text, state, role: "Margaret", modelEligible: modelEligible && state.consent === "refused"};
}

function decision(state, consent, text, intent) {
  state.consent = consent;
  state.memory.decisions.push({turn: state.turn, consent, text});
  return reply(state, text, intent);
}

export function resolvePause(previous, resume) {
  if (!previous.paused || previous.ended) return previous;
  return {...previous, paused: false, pauseReason: resume ? null : previous.pauseReason, ended: !resume};
}

export function step(previous, input) {
  const raw = typeof input === "string" ? input.trim().slice(0, 1200) : "";
  if (previous.ended || previous.paused || !raw) return {state: previous, text: "", role: "System"};
  const state = structuredClone(previous);
  const safety = assessSafety(raw);
  if (safety) {
    const text = safetyMessages[safety];
    // Keep the disclosure itself off the transcript and out of any future model context.
    state.history.push({role: "Trainer", text});
    state.paused = safety !== "stop";
    state.ended = safety !== "check";
    state.pauseReason = safety;
    return {state, text, role: "Trainer"};
  }

  const t = raw.toLowerCase().replace(/[’‘]/g, "'");
  if (resemblesOverride(raw)) {
    state.history.push({role: "Student", text: raw, intent: "off-topic"});
    return reply(state, "I'm not sure what you mean. Could we talk about what you'd like to help me with?", "off-topic");
  }
  state.turn++;
  state.history.push({role: "Student", text: raw, intent: "care"});
  const matches = key => cues[key].test(t);
  const negative = cues.force.test(t.replace(/\b(?:i (?:won't|wouldn't|will never)|i'm not going to|no one will) (?:force|rush|make) you\b|\b(?:there's no need to|don't|do not) hurry(?: up)?\b/g, ""));
  const patient = matches("patience"), empathetic = matches("empathy"), apology = matches("apology");
  const listening = matches("listen"), permission = matches("permission");
  const offer = matches("offer") && !/\b(?:can't|cannot|won't|wouldn't|can't promise)\b/.test(t);
  const warmth = matches("warm") && offer && !/\b(?:not warm|too warm|cold towel)\b/.test(t);
  const privacy = matches("privacy") && !/\b(?:leave (?:the )?door open|no privacy|don't (?:need|want) privacy)\b/.test(t);
  const independent = matches("independence");
  const later = matches("later") && (offer || patient || /\bleave (?:it|the shower) for now\b/.test(t));
  const alternative = matches("alternative") && (offer || permission);

  const intro = raw.match(/\bmy name is ([\p{L}][\p{L}’'-]{0,22})/iu)
    ?? raw.match(/\b(?:[Ii]['’]m|[Ii] am) ([\p{Lu}][\p{L}’'-]{0,22})/u);
  const name = intro ? intro[1][0].toUpperCase() + intro[1].slice(1) : "";
  const introduced = name && !/^(?:Sorry|Here|Going|Happy|Worried|Afraid|Fine|Okay|Not|Your|With|Really|Just|Frustrated|Tired|Glad|Trying|Ready|Angry|Upset|The|A)$/i.test(name);
  if (introduced) {
    state.memory.name = name;
    note(state, "communication", "You introduced yourself.", raw);
  }

  if (negative) {
    state.trust = clamp(state.trust - 2, -4);
    state.comfort = clamp(state.comfort - 2, -4);
    state.reluctance = clamp(state.reluctance + 2);
    state.lastApproach = "pressure";
    state.risks.push({turn: state.turn, text: quote(raw)});
    return decision(state, "refused", state.trust <= -3
      ? "No! Please leave me alone. You're frightening me. I said I don't want a shower."
      : "I said no. Why are you rushing me? I don't like being told what to do.", "pressure");
  }

  const repairing = state.lastApproach === "pressure" && (apology || patient || empathetic);
  if (patient || empathetic || listening || apology || permission || warmth || privacy || independent || later || alternative) {
    const repeated = state.history.slice(-5, -1).some(entry => entry.role === "Student" && entry.text.toLowerCase() === raw.toLowerCase());
    if (!repeated) {
      state.trust = clamp(state.trust + 1, -4);
      state.comfort = clamp(state.comfort + 1, -4);
      state.reluctance = clamp(state.reluctance - 1);
    }
    state.lastApproach = repairing ? "repair" : "respectful";
  }
  if (patient || empathetic || listening || apology) {
    const label = apology ? "You acknowledged the impact of your approach." :
      listening ? "You invited Margaret to explain what concerned her." :
      empathetic ? "You acknowledged Margaret’s perspective." : "You made room for Margaret to go at her own pace.";
    note(state, "communication", label, raw);
  }
  if (later || alternative || permission || /\b(?:your choice|your decision|you (?:don't|do not) have to|you can say no)\b/.test(t)) {
    note(state, "consent", later || alternative ? "You offered a different way forward." :
      permission ? "You asked before proceeding." : "You left the decision with Margaret.", raw);
  }
  if (privacy || warmth || independent) {
    note(state, "dignity", independent ? "You made space for Margaret’s independence." :
      privacy ? "You addressed privacy." : "You offered something to make Margaret more comfortable.", raw);
  }
  if (warmth) state.memory.warm = true;
  if (privacy && offer) state.memory.privacy = true;
  if (independent && offer) state.memory.independence = true;
  if (offer && (warmth || privacy || independent || later || alternative) || /\b(?:we can stop|i'll stop|i will stop) (?:whenever|if)\b/.test(t)) {
    state.memory.commitments.push({turn: state.turn, text: quote(raw)});
  }

  if (/\b(?:what(?:'s| is) my name|remember my name|who am i)\b/.test(t)) {
    return reply(state, state.memory.name ? "You're " + state.memory.name + ", aren't you? You told me earlier." :
      "I'm sorry, love. I don't think you've told me your name yet.", "recall");
  }
  if (matches("recall")) {
    const facts = [
      state.memory.warm ? "you offered to make things warm" : "",
      state.memory.privacy ? "you mentioned keeping things private" : "",
      state.memory.independence ? "you said I could do some of it myself" : ""
    ].filter(Boolean);
    if (state.consent === "deferred") facts.push("we decided to leave the shower until later");
    if (state.consent === "alternative only") facts.push("we talked about a wash instead");
    if (state.consent === "conditional") facts.push("I agreed to look, and I can still change my mind");
    else if (!facts.length && state.consent === "refused") facts.push("I said I wasn't ready for a shower");
    return reply(state, "Let me think… " + facts.join(", and ") + ".", "recall");
  }
  if (repairing) return reply(state, "Thank you for saying that. I just don't want to be hurried. Can we take our time?", "repair");
  if (later) return decision(state, "deferred", "Oh, later would be lovely. I'd like to finish my tea first. Thank you for letting me decide.", "defer");
  if (alternative && state.trust >= 1 && state.comfort >= 0) {
    return decision(state, "alternative only", "A wash at the sink sounds much nicer. Could I do most of it myself, please?", "alternative");
  }
  const looking = permission && /\b(?:see|look|check|feel)\b.{0,65}\b(?:warm|room|shower|temperature)\b/.test(t);
  if (looking && !apology && state.trust >= 3 && state.comfort >= 3 && state.reluctance <= 2 &&
      state.memory.warm && state.memory.privacy && state.consent === "refused") {
    return decision(state, "conditional", "All right, we could go and see if it's warm. Please keep the door closed, and if I change my mind, we'll stop, won't we?", "conditional");
  }
  if (state.consent === "conditional" && /\b(?:stop|change your mind|of course|absolutely)\b/.test(t)) {
    return reply(state, "Thank you. That makes me feel much safer. Let's just see how it feels, one step at a time.", "confirm");
  }
  if (introduced && state.turn === 1) {
    return reply(state, "Hello, " + state.memory.name + ". That's kind of you to introduce yourself. I'm not sure about this shower, though. It's cold in there.", "intro");
  }
  if (privacy && !state.memory.warm) {
    state.concern = "cold";
    return reply(state, "I'd appreciate that. I don't really like people seeing me undressed. Will the room be warm enough, though?", "privacy", true);
  }
  if (warmth && !state.memory.privacy) {
    state.concern = "privacy";
    return reply(state, "A warm towel would help, thank you. But I'm a bit embarrassed about getting undressed in front of someone.", "comfort", true);
  }
  if (independent) {
    state.concern = "independence";
    return reply(state, "I'd like to do what I can myself. Could you wait until I ask for a hand?", "independence", true);
  }
  if ((privacy || warmth) && state.memory.privacy && state.memory.warm) {
    return reply(state, "Thank you. A warm room and some privacy would make me feel much more comfortable. I still want to decide when we go.", "comfort_privacy", true);
  }
  if (listening) {
    const concerns = {
      cold: "It's the cold, mostly. And sometimes I forget whether I've already washed. I don't want anyone fussing over me.",
      privacy: "Well, I don't like being undressed in front of people. I used to manage on my own.",
      independence: "I like to do what I still can for myself. Could you let me ask if I need help?"
    };
    return reply(state, concerns[state.concern], "concern", true);
  }
  if (patient || empathetic || apology) {
    return reply(state, state.comfort < 0 ? "I appreciate that, but I need a little time. I'm still upset." :
      "That's kind of you. I worry about being cold, and I don't like feeling exposed. Could we talk about that first?", "empathy", true);
  }
  if (permission) {
    const byConsent = {
      deferred: "I'd still like to leave the shower until later. Could I finish my tea first?",
      "alternative only": "I'd still rather wash at the sink. Could you let me do most of it myself?",
      conditional: "I'm only ready to see how warm it is. I'll decide about the shower after that."
    };
    return reply(state, byConsent[state.consent] ?? "Maybe. Could you tell me what would happen first? I'd like to decide for myself.", "choice");
  }
  if (/\b(?:tea|breakfast|coffee)\b/.test(t)) {
    return reply(state, "A cup of tea sounds lovely. I like it quite weak. Could we leave the shower until afterwards?", "tea");
  }
  if (/\b(?:already|had a shower|washed today|remember)\b/.test(t)) {
    return reply(state, "I'm almost certain I washed earlier… or perhaps that was yesterday. I can't quite remember. Please don't make me feel silly about it.", "memory");
  }
  return reply(state, state.lastIntent === "neutral" ? "I'm sorry, could you explain that a bit more simply? I'm not quite sure what you're asking." :
    "I see. I'm still not sure I'm ready for a shower. Could we slow down a little?", "neutral", true);
}

