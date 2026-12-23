import voiceCache from "./voice-cache.mjs";
import {createSession, step, feedback, opening, resolvePause} from "./engine.mjs";
import {validModelText} from "./model-response.mjs";

const $ = id => document.getElementById(id);
const Recognizer = window.SpeechRecognition || window.webkitSpeechRecognition;
const synth = window.speechSynthesis;
let session = createSession();
let started = false;
let muted = false;
let provider = null;
let availableProvider = null;
let recognition = null;
let playback = null;
let pending = null;
let elapsed = 0;
let runningSince = null;

function status(text) {
  $("status").textContent = text;
}

function elapsedTime() {
  return elapsed + (runningSince === null ? 0 : performance.now() - runningSince);
}

function updateClock() {
  const seconds = Math.floor(elapsedTime() / 1000);
  $("clock").textContent = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

function stopClock() {
  elapsed = elapsedTime();
  runningSince = null;
  updateClock();
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function add(role, text) {
  const student = role === "Student";
  const support = role === "Trainer";
  const item = element("article", "", "msg " + (student ? "student" : support ? "trainer" : "resident-msg"));
  item.append(element("div", student ? "You" : support ? "Training support" : "Margaret", "who"), element("div", text, "bubble"));
  $("messages").append(item);
  $("messages").scrollTop = $("messages").scrollHeight;
}

function idleStatus() {
  return session.ended ? "Session ended" : session.paused ? "Session paused" : pending ? "Margaret is thinking" : started ? "Your turn" : "Ready to begin";
}

function stopSpeech() {
  const previous = playback;
  playback = null;
  clearTimeout(previous?.timer);
  previous?.audio?.pause();
  if (previous?.utterance) synth.cancel();
  $("stop-voice").hidden = true;
  $("wave").classList.remove("active");
}

function speak(text, submittedAt) {
  stopSpeech();
  if (muted) return status(idleStatus());
  const current = {};
  playback = current;
  $("stop-voice").hidden = false;
  status("Preparing voice…");
  const onStart = () => {
    if (playback !== current) return;
    $("wave").classList.add("active");
    status("Margaret is speaking");
    if (submittedAt !== undefined) {
      performance.measure("carepractice:voice:start", {start: submittedAt, end: performance.now()});
    }
  };
  const onDone = () => {
    if (playback !== current) return;
    stopSpeech();
    status(idleStatus());
  };
  const onError = () => {
    if (playback !== current) return;
    onDone();
    $("error").textContent = "Voice playback is unavailable. You can read the transcript.";
  };
  const systemVoice = () => {
    if (!synth || typeof SpeechSynthesisUtterance === "undefined") return onError();
    const utterance = new SpeechSynthesisUtterance(text);
    current.utterance = utterance;
    utterance.lang = "en-GB";
    utterance.rate = 0.91;
    const voices = synth.getVoices().filter(voice => voice.lang.startsWith("en"));
    utterance.voice = voices.find(voice => voice.lang === "en-GB" && /susan|hazel|serena|kate/i.test(voice.name))
      ?? voices.find(voice => voice.lang === "en-GB") ?? voices[0] ?? null;
    utterance.onstart = onStart;
    utterance.onend = onDone;
    utterance.onerror = onError;
    synth.speak(utterance);
  };
  current.timer = setTimeout(onError, 16000);
  if (Object.hasOwn(voiceCache, text)) {
    const audio = new Audio(voiceCache[text]);
    current.audio = audio;
    audio.onplaying = onStart;
    audio.onended = onDone;
    const recover = () => {
      if (playback !== current || current.audio !== audio) return;
      current.audio = null;
      audio.pause();
      systemVoice();
    };
    audio.onerror = recover;
    audio.play().catch(recover);
  } else {
    systemVoice();
  }
}

function micState(active) {
  $("mic").classList.toggle("listening", active);
  $("mic").setAttribute("aria-label", active ? "Stop listening" : "Start listening");
  $("mic").setAttribute("aria-pressed", String(active));
  $("mic-label").textContent = active ? "Listening…" : "Tap to speak";
  if (!active) $("wave").classList.remove("active");
}

function stopRecognition() {
  const previous = recognition;
  recognition = null;
  micState(false);
  try { previous?.abort(); } catch { /* Already stopped. */ }
}

function listen() {
  if (!started || session.paused || session.ended || pending || !Recognizer) return;
  if (recognition) {
    try { recognition.stop(); } catch { stopRecognition(); status(idleStatus()); }
    return;
  }
  stopSpeech();
  $("error").textContent = "";
  const r = new Recognizer();
  recognition = r;
  const draft = $("input").value;
  let final = "";
  let interim = "";
  let failed = false;
  r.lang = "en-GB";
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  r.onstart = () => {
    if (recognition === r) status("Listening to you");
  };
  r.onsoundstart = () => { if (recognition === r) $("wave").classList.add("active"); };
  r.onsoundend = () => { if (recognition === r) $("wave").classList.remove("active"); };
  r.onresult = event => {
    if (recognition !== r) return;
    final = "";
    interim = "";
    for (const result of Array.from(event.results)) {
      if (result.isFinal) final += result[0].transcript + " ";
      else interim += result[0].transcript + " ";
    }
    $("input").value = (final + interim).trim().slice(0, 1200);
  };
  r.onerror = event => {
    if (recognition !== r) return;
    failed = true;
    recognition = null;
    micState(false);
    status(idleStatus());
    if (!final && !interim) $("input").value = draft;
    $("error").textContent = ["not-allowed", "service-not-allowed"].includes(event.error)
      ? "Microphone access was denied. Allow it in browser settings or type your response."
      : event.error === "no-speech" ? "No speech detected. Try again or type your response."
      : "Speech recognition is unavailable. You can type your response.";
  };
  r.onend = () => {
    if (recognition !== r) return;
    recognition = null;
    micState(false);
    status(idleStatus());
    if (final.trim() && !failed) submit(final, "speech");
    else if (interim.trim()) $("error").textContent = "Check your draft, then send it when it’s ready.";
    else $("input").value = draft;
  };
  try {
    r.start();
    micState(true);
    status("Starting microphone…");
  } catch {
    stopRecognition();
    status(idleStatus());
    $("error").textContent = "The microphone could not start. You can type your response.";
  }
}

function updateControls() {
  $("controls").hidden = !started || session.paused || session.ended;
  $("finish").disabled = !started || session.ended;
  $("start").disabled = session.paused;
  $("pause").disabled = session.ended;
  $("mic").disabled = !Recognizer || !!pending;
  $("send").disabled = !!pending;
  $("input").readOnly = !!pending;
  $("pause-panel").hidden = !session.paused || session.ended;
  $("reset").hidden = !started && !session.paused;
}

async function loadConfig() {
  try {
    const response = await fetch("./api/config", {signal: AbortSignal.timeout(1500)});
    if (!response.ok) return;
    const config = await response.json();
    if (typeof config.provider !== "string" || !config.provider) return;
    availableProvider = config.provider;
    $("privacy-provider").textContent = availableProvider + " processes eligible practice dialogue and recent context in sessions started after this notice loads. Browser and AI provider retention policies apply.";
    $("start-disclosure").textContent = "Use fictional details. " + availableProvider + " may process dialogue, and your browser may process microphone audio.";
  } catch { /* Static or offline deployment uses the built-in engine. */ }
}

function start() {
  if (started || session.paused) return;
  started = true;
  provider = availableProvider;
  runningSince = performance.now();
  $("empty").hidden = true;
  $("messages").hidden = false;
  add("Margaret", opening);
  updateControls();
  if (!Recognizer) $("error").textContent = "Speech recognition is unavailable in this browser. You can type your response.";
  ($("mic").disabled ? $("input") : $("mic")).focus();
  speak(opening);
}

function settle(turn, modelText, play = true) {
  if (pending !== turn) return;
  pending = null;
  const text = modelText ?? turn.result.text;
  session.history.at(-1).text = text;
  add(turn.result.role, text);
  performance.measure("carepractice:response:" + turn.source, {start: turn.start, end: performance.now()});
  updateControls();
  if (play) speak(text, turn.start);
}

function cancelTurn() {
  if (!pending) return;
  const turn = pending;
  turn.abort.abort();
  settle(turn, null, false);
}

function dialogueTurns() {
  const turns = [];
  for (const [index, entry] of session.history.entries()) {
    if (entry.role !== "Student" || entry.intent !== "care") continue;
    turns.push({student: entry.text, margaret: session.history[index + 1]?.text});
  }
  return turns;
}

async function submit(input, source = "text") {
  if (!started || session.ended || session.paused || pending) return;
  const text = input.trim().slice(0, 1200);
  if (!text) {
    $("error").textContent = "Say or type a response to continue.";
    return;
  }
  const start = performance.now();
  stopRecognition();
  stopSpeech();
  $("input").value = "";
  $("error").textContent = "";
  const result = step(session, text);
  session = result.state;

  if (result.role === "Trainer") {
    add(result.role, result.text);
    stopClock();
    if (session.ended) return showFeedback();
    renderPause();
    return;
  }
  add("Student", text);
  const turn = {result, start, source, abort: new AbortController()};
  pending = turn;
  if (!provider || !result.modelEligible || session.turn > 80) return settle(turn, null);
  updateControls();
  status("Margaret is thinking");
  let modelText = null;
  try {
    const response = await fetch("./api/dialogue", {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({turns: dialogueTurns()}),
      signal: AbortSignal.any([turn.abort.signal, AbortSignal.timeout(2800)])
    });
    if (response.ok) modelText = validModelText((await response.json()).text);
  } catch { /* The deterministic turn is already available. */ }
  if (!modelText && pending === turn) $("error").textContent = "The built-in simulation handled this response. You can keep going.";
  settle(turn, modelText);
}

function renderPause() {
  status(session.pauseReason === "check" ? "Checking whether you want to pause" : "Session paused");
  $("pause-detail").textContent = session.pauseReason === "check"
    ? "Would you like to stop here or continue the practice?"
    : "Take a moment. Resume whenever you’re ready.";
  updateControls();
  $("pause-title").focus();
}

function pause() {
  if (session.paused || session.ended) return;
  stopRecognition();
  stopSpeech();
  cancelTurn();
  stopClock();
  session = {...session, paused: true, pauseReason: "manual"};
  renderPause();
}

function resume() {
  session = resolvePause(session, true);
  updateControls();
  status(idleStatus());
  if (started) {
    runningSince = performance.now();
    ($("mic").disabled ? $("input") : $("mic")).focus();
  } else {
    $("start").focus();
  }
}

function showFeedback() {
  updateControls();
  status(idleStatus());
  const result = feedback(session);
  const heading = element("h2", result.headline);
  heading.id = "feedback-title";
  heading.tabIndex = -1;
  const box = $("feedback");
  box.replaceChildren(heading, element("p", result.summary));
  if (result.items.length) {
    const grid = element("div", "", "feedback-grid");
    for (const item of result.items) {
      const card = element("article", "", "reflection");
      card.append(element("h3", item.title), element("p", item.strength));
      if (item.quote) card.append(element("blockquote", "“" + item.quote + "”"));
      card.append(element("h4", "Try next time"), element("p", item.improvement));
      if (item.improvementQuote) card.append(element("blockquote", "“" + item.improvementQuote + "”"));
      card.append(element("p", "“" + item.phrase + "”", "phrase"));
      grid.append(card);
    }
    box.append(grid);
  }
  const actions = element("div", "", "feedback-actions");
  const again = element("button", "New session", "primary");
  again.onclick = reset;
  actions.append(again);
  if (started) {
    const transcript = element("button", "View transcript", "outline");
    transcript.setAttribute("aria-controls", "layout");
    transcript.setAttribute("aria-expanded", "false");
    transcript.onclick = () => {
      const reveal = $("layout").hidden;
      $("layout").hidden = !reveal;
      transcript.textContent = reveal ? "Hide transcript" : "View transcript";
      transcript.setAttribute("aria-expanded", String(reveal));
      if (reveal) $("messages").focus();
    };
    actions.append(transcript);
  }
  box.append(actions);
  $("layout").hidden = true;
  box.hidden = false;
  heading.focus();
}

function finish() {
  if (session.ended) return;
  stopRecognition();
  stopSpeech();
  cancelTurn();
  stopClock();
  session = session.paused ? resolvePause(session, false) : {...session, ended: true};
  showFeedback();
}

function reset() {
  stopRecognition();
  stopSpeech();
  pending?.abort.abort();
  pending = null;
  session = createSession();
  started = false;
  elapsed = 0;
  runningSince = null;
  $("layout").hidden = false;
  $("empty").hidden = false;
  $("messages").hidden = true;
  $("messages").replaceChildren();
  $("feedback").hidden = true;
  $("feedback").replaceChildren();
  $("input").value = "";
  $("error").textContent = "";
  performance.clearMeasures();
  updateClock();
  updateControls();
  status(idleStatus());
  $("start").focus();
}

$("start").onclick = start;
$("mic").onclick = listen;
$("stop-voice").onclick = () => { stopSpeech(); status(idleStatus()); };
$("text-form").onsubmit = event => { event.preventDefault(); submit($("input").value); };
$("finish").onclick = finish;
$("end-pause").onclick = finish;
$("pause").onclick = pause;
$("resume").onclick = resume;
$("reset").onclick = reset;
$("sound").onclick = () => {
  muted = !muted;
  if (playback) { stopSpeech(); status(idleStatus()); }
  $("sound").textContent = muted ? "Sound off" : "Sound on";
  $("sound").setAttribute("aria-pressed", String(!muted));
};
setInterval(updateClock, 250);
window.addEventListener("pagehide", reset);
loadConfig();

