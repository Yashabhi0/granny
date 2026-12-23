import assert from "node:assert/strict";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";
import {chromium} from "playwright-core";
import {createPracticeServer} from "../server.mjs";

const modelLine = "Would the room still feel cold once I take my robe off?";
let generated = 0;
const server = createPracticeServer({provider: {
  label: "Test dialogue service",
  async generate({student}, signal) {
    generated++;
    await delay(student.includes("window") ? 1200 : 180, undefined, {signal});
    return modelLine;
  }
}}).listen(0, "127.0.0.1");
await once(server, "listening");
const url = "http://127.0.0.1:" + server.address().port;
let browser;
try {
  browser = await chromium.launch(process.env.BROWSER_EXECUTABLE
    ? {executablePath: process.env.BROWSER_EXECUTABLE}
    : {channel: "chrome"});
  console.log("Chromium " + browser.version());
  const page = await browser.newPage({viewport: {width: 1280, height: 900}, reducedMotion: "reduce"});
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));

  // The browser renders, fetches, and plays bundled audio normally. Script the recognition events
  // so the test does not require a microphone, a cloud speech account, or a quiet room.
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        this.active = true;
        setTimeout(() => {
          if (!this.active) return;
          if (window.denyMic) return this.onerror?.({error: "not-allowed"});
          this.onstart?.();
          this.onsoundstart?.();
        }, 10);
        window.testRecognizer = this;
      }
      stop() { this.onend?.(); }
      abort() { this.active = false; }
      say(transcript) {
        const result = Object.assign([{transcript}], {isFinal: true});
        this.onresult?.({resultIndex: 0, results: [result]});
        this.onsoundend?.();
        this.onend?.();
        this.onend?.(); // A late duplicate event must not create another turn.
      }
    };
  });

  const isVisible = async text => page.getByText(text, {exact:true}).waitFor({state:"visible"});
  const click = name => page.getByRole("button", {name, exact:true}).click();
  const type = async (input, reply) => {
    await page.getByRole("textbox", {name:"Type your response"}).fill(input);
    await click("Send response");
    if (reply) await isVisible(reply);
  };
  const metrics = async () => page.evaluate(() => performance.getEntriesByType("measure")
    .filter(entry => entry.name.startsWith("carepractice:"))
    .map(({name, duration}) => ({source: name.replace("carepractice:", ""), duration: Math.round(duration * 10) / 10})));

  await page.goto(url);
  await page.getByText(/Test dialogue service may process dialogue/).waitFor();
  assert.equal(await page.locator(".portrait img").evaluate(img => img.complete && img.naturalWidth > 0), true);
  await click("Start conversation");
  await isVisible("Margaret is speaking");
  await page.getByRole("button", {name:"Start listening"}).click();
  await isVisible("Listening to you");
  await page.waitForFunction(() => document.querySelector("#wave.active"));
  await page.evaluate(() => window.testRecognizer.say("My name is Alex."));
  await isVisible("Hello, Alex. That's kind of you to introduce yourself. I'm not sure about this shower, though. It's cold in there.");
  assert.equal(await page.locator(".student").count(), 1);
  await click("Sound on");
  await type("What is my name?", "You're Alex, aren't you? You told me earlier.");

  await type("What worries you?");
  await isVisible("Margaret is thinking");
  assert.equal(await page.getByRole("button", {name:"Send response"}).isDisabled(), true);
  await isVisible(modelLine);

  await page.route("**/api/dialogue", route => route.abort());
  await type("I hear you.", "That's kind of you. I worry about being cold, and I don't like feeling exposed. Could we talk about that first?");
  await isVisible("The built-in simulation handled this response. You can keep going.");
  await page.unroute("**/api/dialogue");

  await type("What about the window?");
  await isVisible("Margaret is thinking");
  await click("Pause");
  await isVisible("Take a moment. Resume whenever you’re ready.");
  const before = await page.locator("#clock").textContent();
  await delay(1350);
  assert.equal(await page.locator("#clock").textContent(), before);
  assert.equal(await page.getByText(modelLine, {exact:true}).count(), 1);
  await click("Resume conversation");

  await page.evaluate(() => { window.denyMic = true; });
  await page.getByRole("button", {name:"Start listening"}).click();
  await isVisible("Microphone access was denied. Allow it in browser settings or type your response.");
  await click("Sound off");
  await type("Hurry up, you have to shower now.", "I said no. Why are you rushing me? I don't like being told what to do.");
  await isVisible("Margaret is speaking");
  await click("Stop voice");
  await click("Sound on");
  await type("I’m sorry. Take your time.", "Thank you for saying that. I just don't want to be hurried. Can we take our time?");
  await type("Would you prefer I come back later?", "Oh, later would be lovely. I'd like to finish my tea first. Thank you for letting me decide.");
  const measurements = await metrics();
  await click("End & reflect");
  await isVisible("Session reflection");
  for (const title of ["Communication", "Consent", "Dignity"]) await isVisible(title);
  await isVisible("“Hurry up, you have to shower now.”");
  await click("View transcript");
  await isVisible("My name is Alex.");
  await click("New session");
  await click("Start conversation");
  await type("What is my name?", "I'm sorry, love. I don't think you've told me your name yet.");

  const callsBeforeSafety = generated;
  await type("I'm getting upset.");
  await isVisible("Would you like to stop here or continue the practice?");
  await click("Resume conversation");
  await type("I am panicking.");
  await isVisible("Take a moment for support");
  assert.equal(await page.locator(".reflection").count(), 0);
  assert.equal(await page.getByRole("button", {name:"Resume conversation"}).isVisible(), false);
  assert.equal(generated, callsBeforeSafety);

  await page.setViewportSize({width: 375, height: 800});
  await click("New session");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await click("Start conversation");
  await click("Pause");
  assert.equal(await page.getByRole("button", {name:"Pause", exact:true}).isVisible(), true);
  await click("Resume conversation");
  await type("Please stop the simulation.");
  await page.getByRole("heading", {name:"Session ended", exact:true}).waitFor();
  assert.deepEqual(errors, []);
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  console.log("Browser journey passed. Response and voice-start latency (ms): " + JSON.stringify(measurements));
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
}

