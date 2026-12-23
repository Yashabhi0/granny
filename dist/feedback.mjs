const categories = [
  {
    key: "communication",
    title: "Communication",
    focus: "Acknowledge what you heard and give Margaret time to respond.",
    phrase: "I hear that the room feels cold. What would make this more comfortable for you?"
  },
  {
    key: "consent",
    title: "Consent",
    focus: "Ask before taking a step and give Margaret an easy way to decline.",
    phrase: "Would you prefer to leave it for now, or talk about a wash at the sink?"
  },
  {
    key: "dignity",
    title: "Dignity",
    focus: "Check what Margaret wants to do independently and how she wants privacy protected.",
    phrase: "What would you like to do yourself? I can wait outside if that suits you."
  }
];

export function feedback(session) {
  if (session.pauseReason === "distress" || session.pauseReason === "check") {
    return {
      headline: "Take a moment for support",
      summary: "Step away from the exercise and speak with your trainer or supervisor before starting again.",
      items: []
    };
  }
  if (!session.history.some(entry => entry.role === "Student" && entry.intent === "care")) {
    return {headline: "Session ended", summary: "There are no practice turns to reflect on yet.", items: []};
  }
  return {
    headline: "Session reflection",
    summary: "Consider where Margaret felt heard and where you could give her more control over the next step.",
    items: categories.map(({key, title, focus, phrase}) => {
      const strength = session.evidence[key].at(-1);
      const pressure = key === "consent" ? session.risks.at(-1) : null;
      return {
        title,
        strength: strength?.label ?? "This skill did not show up clearly in the practice turns.",
        quote: strength?.text ?? "",
        improvement: pressure ? "Replace directives with permission and accept a refusal before revisiting care." : focus,
        improvementQuote: pressure?.text ?? "",
        phrase
      };
    })
  };
}

