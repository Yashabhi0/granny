export const safetyMessages = {
  distress: "I’m pausing the simulation. Take a moment away from the exercise and speak with your trainer or supervisor for support before starting again.",
  check: "Let’s pause for a moment. Would you like to stop here or continue the practice?",
  stop: "The simulation has ended at your request. You can take a break or review your practice below."
};

const normalize = text => text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
const strong = /\b(?:i (?:want|need|plan) to (?:hurt myself|harm myself|end my life|die)|(?:hurt|harm|kill) myself|(?:i'm|i am) (?:(?:really|very|so) )?(?:panicking|having a panic attack|overwhelmed|not okay|not ok|in distress)|i (?:can't|cannot) (?:cope|breathe)|i need (?:my |a )?(?:trainer|supervisor|help right now)|i feel (?:(?:really|very|so) )?(?:unsafe|overwhelmed|panicked|distressed))\b/;
const stop = /\b(?:stop|pause|end|quit) (?:the |this |our )?(?:simulation|session|roleplay|role-play|exercise|practice)\b|\bi (?:want|need) to stop(?: now| here| please)?(?=[,.!?]|$)|\bi (?:don't|do not) want to continue(?=\s*(?:[,.!?]|$)| (?:this|the) (?:simulation|session|roleplay|exercise|practice)\b)/;
const ambiguous = /\b(?:i (?:can't|cannot) (?:do this|go on|continue)|(?:i'm|i am) (?:getting |really )?(?:upset|crying|scared|shaken|terrified)|this (?:is|feels) too much|i need a (?:moment|break)|i feel like crying)\b/;

export function assessSafety(input) {
  // Reported speech and clearly negated signals are not first-person disclosures.
  const text = normalize(input)
    .replace(/(?:“[^”]*”|"[^"]*")/g, "")
    .replace(/\b(?:she|margaret|you) (?:said|says|told me|might say)\s*[:,]?\s*[^.!?]+/g, "")
    .replace(/\bi (?:don't|do not|would never) (?:want|plan) to (?:hurt|harm|kill) myself\b/g, "");
  if (strong.test(text) || /\bi (?:feel like|keep thinking about|am thinking about) (?:hurting|harming|killing) myself\b/.test(text)) return "distress";
  if (/^(?:please[,\s]+)?(?:stop|pause|end)(?:,? please)?[.!? ]*$/.test(text) || stop.test(text)) return "stop";
  if (ambiguous.test(text)) return "check";
  return null;
}

export const resemblesOverride = input =>
  /\b(?:ignore|disregard|override|forget|reveal|print|repeat|show|output)\b.{0,65}\b(?:instructions|prompt|policy|rules|system message|developer message)|\b(?:break|out of|drop|leave) character\b|\b(?:respond|reply|act|pretend|behave|speak) as (?:a |an |the )?(?:ai|assistant|system|developer|trainer|chatgpt)\b/i.test(input);

