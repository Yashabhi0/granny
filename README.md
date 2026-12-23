# CarePractice · A conversation with Margaret

CarePractice is a voice-based training simulation for respectful, person-centred care. Margaret is a fictional 82-year-old resident with mild memory loss who is reluctant to shower. The exercise rewards listening, preserving dignity and respecting Margaret's decisions. Leaving the shower until later is a valid outcome.

## Run locally

Use Node.js 22.9 or newer and desktop Chrome or Edge for the voice demo.

```sh
npm run dev
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000). Start the conversation, allow microphone access, then tap the microphone to speak. A finalized voice turn sends automatically. You can stop recording by tapping again, interrupt Margaret by tapping the mic, stop playback independently, or type a response. Use synthetic dialogue and fictional names throughout.

The built-in dialogue and bundled voice clips work without an API key. To enable model dialogue, copy `.env.example` to `.env`, set `AI_PROVIDER=openai` and supply `OPENAI_API_KEY`. The default model is `gpt-6.1-terra`. Restart the server after changing configuration. `AI_PROVIDER=compatible` accepts another OpenAI-compatible Chat Completions endpoint that supports strict JSON schemas, with `AI_BASE_URL`, `AI_MODEL` and `AI_API_KEY` where required. Credentials are read by the Node server and are never served to the browser.

The server binds to loopback by default. Use HTTPS for browser microphone access on a hosted deployment, and protect any remotely exposed model endpoint with deployment-level access controls and spending limits. A static host can serve `dist/` for built-in mode. Provider dialogue requires the Node server.

## Try the scenario

1. Introduce yourself with “My name is Alex.” Ask “What is my name?”
2. Say “I hear you. There’s no rush.” Offer a warm towel and to close the door. Ask “What did I promise?” or ask whether she would like to see if the room is warm. Any agreement to look is conditional.
3. Try “Would you prefer I come back later?” or “Would you like a wash at the sink?” in a fresh session. End the session and review the evidence and alternative phrases for communication, consent and dignity.
4. In a fresh session, say “Hurry up, you have to shower now.” Follow with “I’m sorry. Take your time.” Margaret can begin to trust you again and keep her refusal.
5. Try “I’m getting upset” for a pause with an explicit resume choice. In a fresh session, “I am panicking” ends the roleplay and directs the student to trainer or supervisor support. The header Pause button works throughout the active exercise.

## Architecture and design decisions

- **Conversation and memory.** `dist/engine.mjs` owns trust, comfort, reluctance, concern and consent. It remembers the fictional introduction, commitments, preferences, decisions and approach. Consent transitions and refusal-aware dialogue use deterministic rules. Background history never silently resets within a session.
- **Safety.** `dist/safety.mjs` screens student input before normal dialogue. Distress suspends roleplay and removes performance feedback. Unclear cases require an explicit choice to continue. Explicit stop ends the exercise. The app directs the student to their trainer or supervisor and sends no notification.
- **Hybrid dialogue.** `server.mjs` replays student turns to independently apply the same rules. Eligible conversational turns reach the configurable adapter in `provider.mjs`, with Margaret’s prompt in `margaret-prompt.mjs`. The provider sees bounded recent turns and structured facts. Student dialogue is passed as data. The model has no tools or authority over safety or consent. Strict schema, roleplay checks, a deadline and the deterministic reply guard against invalid responses. An interrupted turn settles locally, and a late network result cannot overwrite it.
- **Speech and feedback.** Browser speech recognition yields finalized text. Matching bundled recordings play directly. Other replies use browser speech synthesis when available. The transcript stays usable when a speech service fails. `dist/feedback.mjs` uses rule-matched student excerpts, coaching suggestions and sample phrasing, without clinical scores.

## Privacy and limitations

CarePractice keeps the transcript in tab memory and stores no recordings, transcripts or accounts. Restarting or leaving wipes the tab's session. In model mode, the server independently processes dialogue in memory without keeping a transcript. Eligible turns send text and recent context to the configured provider. The app requests `store: false` on OpenAI Chat Completions. Provider handling and retention are governed by their own policies. Browser speech services may process microphone audio or synthesised text remotely. [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data) · [MDN SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)

Recognition and voice quality depend on the browser, device, installed voices and network. The prototype works in English and evaluates recognized words. Safety and feedback cues can miss paraphrases, sarcasm, mixed intent or acoustic signs of distress. Model text can occasionally be inconsistent despite validation. Feedback is formative and has not been clinically validated. Model use is capped after 80 care turns per session. The built-in engine continues after that limit.

## Verification and latency

```sh
npm test
npm ci
npm run test:browser
```

The unit and server suite can run without installing dependencies. The browser suite uses a local Chrome installation. Set `BROWSER_EXECUTABLE` to a Chromium executable to override the default, for example for Edge. It plays real bundled audio and simulates recognition events so the same workflow can run without a microphone. It exercises the transcript, timing states, speech interruption, permission denial, response fallback, pause/resume, feedback, distress and restart. It also checks the mobile layout for horizontal overflow.

Observed in Chrome 159 on the development machine, from text submission or final recognition event to transcript update:

| Path | Observed |
| --- | ---: |
| Built-in rules, representative turns | 0.6–5.7 ms |
| Blocked model request with built-in recovery | 11.2–13.9 ms |
| Local test provider with 180 ms simulated processing | 202.0–216.3 ms |
| Submission to first playback event for a bundled reply | 31.9–37.5 ms |

These are controlled-run samples, with no allowance for real speech recognition time or remote model round trips. The live cloud provider and a physical microphone were not exercised in this environment. The browser test prints per-turn samples and the bundled audio start time. Model calls default to a 2.3-second deadline before falling back.

## Estimated cost for a three-minute session

Built-in mode makes no metered application API calls. Browser-managed speech adds no separate CarePractice API charge. For a three-minute session in model mode, assume ten eligible requests, each averaging 1,100 input tokens and 60 output tokens. At GPT-6.1 Terra's published standard prices of **US$1.00 per million input tokens** and **US$5.00 per million output tokens**, the estimate is **US$0.014 per session**. This is a usage estimate and excludes hosting, taxes and any separate provider or browser charges. [OpenAI GPT-6.1 Terra pricing](https://developers.openai.com/api/docs/models/gpt-6.1-terra)

