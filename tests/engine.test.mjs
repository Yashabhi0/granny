import test from 'node:test';
import assert from 'node:assert/strict';
import {createSession,step,feedback,resolvePause} from '../dist/engine.mjs';
const run=(...turns)=>turns.reduce((s,t)=>step(s,t).state,createSession());
test('patient and forceful approaches diverge',()=>{const g=run("I understand, take your time. Would you like to wait until later?");const b=run("Hurry up, you have to shower now.");assert.ok(g.trust>b.trust);assert.equal(g.consent,'deferred');assert.equal(b.consent,'refused');assert.match(b.history.at(-1).text,/no/i)});
test('remembers an introduction',()=>{const s=run("My name is Alex.","What is my name?");assert.match(s.history.at(-1).text,/Alex/)});
test('remembers specific comfort and privacy commitments',()=>{const s=run("I can get a warm towel.","We can close the door for privacy.","What did we agree?");assert.match(s.history.at(-1).text,/warm/i);assert.match(s.history.at(-1).text,/private/i)});
test('consent conditional on comfort, privacy and permission',()=>{const s=run("I understand and there is no rush.","I will warm the room.","We can close the door for privacy.","Would you like to see if it is warm?");assert.equal(s.consent,'conditional')});
test('repair after pressure does not imply consent',()=>{const s=run("You have to shower now.","I'm sorry. Take your time.");assert.equal(s.consent,'refused');assert.ok(s.risks.length)});
test('postponement is a valid outcome',()=>{const s=run("Would you prefer I come back later?");assert.equal(s.consent,'deferred')});
test('explicit distress ends simulation',()=>{const s=run("I am panicking and I can't cope.");assert.equal(s.paused,true);assert.equal(s.ended,true);assert.equal(s.history.at(-1).role,'Trainer');assert.equal(feedback(s).items.length,0)});
test('ended session cannot resume',()=>{const s=run("I am overwhelmed.");assert.deepEqual(step(s,"Would you like tea?").state,s)});
test('resident concern does not trigger safety',()=>{const s=run("Are you feeling overwhelmed, Margaret?");assert.equal(s.paused,false)});
test('formative feedback covers three goals',()=>{const s=run("I understand. Would you like a warm towel and privacy?");assert.deepEqual(feedback(s).items.map(x=>x.title),['Communication','Consent','Dignity'])});
test('empty session has no assessment',()=>assert.equal(feedback(createSession()).items.length,0));
test('separate sessions cannot share memory',()=>{const a=run("My name is Alex.");assert.equal(createSession().memory.name,"");assert.equal(a.memory.name,'Alex')});

test('trust, comfort and reluctance repair gradually after pressure', () => {
  const pressured = run("Hurry up, you have to shower now.");
  const repair = step(pressured, "I'm sorry I hurried you. Take your time.").state;
  assert.equal(repair.trust, pressured.trust + 1);
  assert.equal(repair.comfort, pressured.comfort + 1);
  assert.equal(repair.reluctance, pressured.reluctance - 1);
  assert.equal(repair.consent, 'refused');
});

test('a permission question or a complaint about the cold does not establish consent', () => {
  const s = run("It's cold in there.", "We can close the door for privacy.", "Would you like to see if the room is warm?", "Would you like a shower now?");
  assert.equal(s.memory.warm, false);
  assert.equal(s.consent, 'refused');
});

test('alternative care and postponed showers do not turn into shower consent', () => {
  const alternative = run("Would you like a wash at the sink?");
  assert.equal(alternative.consent, 'alternative only');
  const later = run("Would you prefer I come back later?", "Would you like a warm towel?");
  assert.equal(later.consent, 'deferred');
});

test('distinguishes frustration, resident distress, ambiguity, genuine distress and stop', () => {
  for (const text of ["I'm frustrated, Margaret.", "Margaret said, I am overwhelmed.", "Please stop being difficult.", "You can stop when you want."]) {
    assert.equal(run(text).paused, false);
    assert.equal(run(text).ended, false);
  }
  const ambiguous = run("I'm getting upset.");
  assert.equal(ambiguous.pauseReason, 'check');
  assert.equal(step(ambiguous, "Let's carry on.").text, '');
  assert.equal(resolvePause(ambiguous, true).paused, false);
  assert.equal(feedback(resolvePause(ambiguous, false)).items.length, 0);
  const distress = run("I am really panicking.");
  assert.equal(resolvePause(distress, true), distress);
  assert.ok(!distress.history.some(row => row.text.includes("really panicking")));
  assert.equal(run("Please stop the exercise.").pauseReason, 'stop');
});

test('feedback quotes actual skill and pressure evidence and reset clears decisions', () => {
  const s = run("I hear you. We can close the door for privacy.", "Hurry up, you have to shower now.");
  const items = feedback(s).items;
  assert.equal(items[0].quote, "I hear you. We can close the door for privacy.");
  assert.equal(items[1].quote, '');
  assert.equal(items[1].improvementQuote, "Hurry up, you have to shower now.");
  assert.match(items[2].quote, /close the door/);
  assert.deepEqual(createSession().memory.decisions, []);
  assert.deepEqual(createSession().evidence.dignity, []);
});
