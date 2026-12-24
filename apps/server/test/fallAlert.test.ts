import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { answerCheck, fallFixes, fallView, isAfterDark, newFall, pressedOk, receiveEvent, recordResult, reviewFall, setFallSettings, type HomeFall, type PendantEventName, type SafetyFix } from '@kakehashi/shared';

const T0 = Date.parse('2026-12-22T01:42:00Z');
const at = (min: number) => T0 + min * 60_000;
const fall = () => newFall('tanaka', ['pendant-001']);
const send = (f: HomeFall, event: PendantEventName, min = 0, more: { battery?: number; simulated?: boolean } = {}) =>
  receiveEvent(f, { device: 'pendant-001', event, simulated: false, ...more }, at(min));
const stage = (f: HomeFall, min: number) => fallView(f, 'family', at(min)).alert?.stage;

describe('who is asked', () => {
  it('asks the people she ticked', () => {
    const f = fall();
    assert.equal(send(f, 'possible_fall').told, true);
    assert.equal(fallView(f, 'family', at(0)).alert?.kind, 'possible_fall');
    assert.equal(fallView(f, 'student', at(0)).alert?.stage, 'asked');
  });
  it('leaves out someone she unticked', () => {
    const f = fall();
    setFallSettings(f, { people: { family: false } });
    send(f, 'possible_fall');
    assert.equal(fallView(f, 'family', at(0)).alert, null);
    assert.ok(fallView(f, 'student', at(0)).alert);
    assert.equal(fallView(f, 'family', at(0)).tellsYou, false);
  });
  it('asks nobody about a possible fall while switched off', () => {
    const f = fall();
    setFallSettings(f, { on: false });
    assert.equal(send(f, 'possible_fall').told, false);
    assert.equal(fallView(f, 'family', at(0)).alert, null);
    assert.equal(fallView(f, 'family', at(0)).tellsYou, false);
  });
  it('lets SOS through while switched off', () => {
    const f = fall();
    setFallSettings(f, { on: false });
    assert.equal(send(f, 'sos').told, true);
    assert.equal(fallView(f, 'family', at(0)).alert?.kind, 'sos');
  });
  it('refuses a circle that nobody in the app would see', () => {
    const f = fall();
    assert.equal(setFallSettings(f, { people: { family: false, students: false } }), false);
    assert.deepEqual(f.people, { family: true, students: true, neighbour: true });
  });
});

describe('cancelled and status', () => {
  it('logs "I\'m OK" and shows it to nobody', () => {
    const f = fall();
    assert.equal(send(f, 'cancelled').told, false);
    assert.equal(f.log.length, 1);
    for (const role of ['her', 'family', 'student'] as const) {
      const v = fallView(f, role, at(0));
      assert.equal(v.alert, null);
      assert.ok(!JSON.stringify(v).includes('cancelled'));
    }
  });
  it('shows a quiet or low pendant to students only, never as an alert', () => {
    const f = fall();
    send(f, 'status', 0, { battery: 15 });
    assert.equal(fallView(f, 'student', at(1)).pendant?.low, true);
    assert.equal(fallView(f, 'student', at(74)).pendant?.offline, false);
    assert.equal(fallView(f, 'student', at(76)).pendant?.offline, true);
    assert.equal(fallView(f, 'student', at(76)).alert, null);
    assert.equal(fallView(f, 'family', at(76)).pendant, undefined);
    assert.equal(fallView(f, 'her', at(76)).pendant, undefined);
  });
  it('does not call a pendant offline before it was ever used', () => {
    assert.equal(fallView(fall(), 'student', at(0)).pendant?.offline, false);
  });
});

describe('one alert at a time', () => {
  it('joins a retry within a minute without disturbing the person checking', () => {
    const f = fall();
    send(f, 'possible_fall');
    answerCheck(f, 'family', at(0.2));
    send(f, 'possible_fall', 0.5);
    assert.equal(f.alerts.length, 1);
    assert.equal(stage(f, 0.6), 'checking');
  });
  it('asks again when another alert comes later', () => {
    const f = fall();
    send(f, 'possible_fall');
    answerCheck(f, 'family', at(1));
    send(f, 'possible_fall', 5);
    assert.equal(f.alerts.length, 1);
    assert.equal(stage(f, 5), 'asked');
  });
  it('turns a possible fall into an SOS when she holds the button', () => {
    const f = fall();
    send(f, 'possible_fall');
    send(f, 'sos', 0.5);
    assert.equal(fallView(f, 'family', at(1)).alert?.kind, 'sos');
  });
  it('never lets a simulation hide a real alert', () => {
    const f = fall();
    send(f, 'possible_fall', 0, { simulated: true });
    send(f, 'possible_fall', 0.2);
    assert.equal(fallView(f, 'family', at(0.2)).alert?.simulated, false);
    assert.equal(send(f, 'sos', 3, { simulated: true }).told, false);
    assert.equal(fallView(f, 'family', at(3)).alert?.kind, 'possible_fall');
  });
});

describe('checking on her', () => {
  it('speaks up after 3 minutes with no answer', () => {
    const f = fall();
    send(f, 'possible_fall');
    assert.equal(stage(f, 2.9), 'asked');
    assert.equal(stage(f, 3), 'unanswered');
  });
  it('gives it to the first person who taps', () => {
    const f = fall();
    send(f, 'possible_fall');
    answerCheck(f, 'student', at(1));
    answerCheck(f, 'family', at(1.1));
    assert.equal(fallView(f, 'family', at(2)).alert?.checking?.by, 'students');
    assert.equal(stage(f, 5), 'checking');
  });
  it('asks the others again if the person checking goes quiet for 10 minutes', () => {
    const f = fall();
    send(f, 'possible_fall');
    answerCheck(f, 'student', at(1));
    assert.equal(stage(f, 11), 'overdue');
    answerCheck(f, 'family', at(11));
    assert.equal(fallView(f, 'student', at(11)).alert?.checking?.by, 'family');
    assert.equal(stage(f, 11), 'checking');
  });
  it('closes when she is fine, and shows it for half an hour', () => {
    const f = fall();
    send(f, 'possible_fall');
    answerCheck(f, 'family', at(1));
    recordResult(f, 'family', 'fine', at(3));
    assert.equal(stage(f, 4), 'closed');
    assert.equal(stage(f, 34), undefined);
    assert.equal(fallView(f, 'her', at(4)).alert, null);
  });
  it('stays open on "needs help" and "no answer" until someone is with her', () => {
    const f = fall();
    send(f, 'sos');
    answerCheck(f, 'family', at(1));
    recordResult(f, 'family', 'no-answer', at(2));
    assert.equal(stage(f, 60), 'decide');
    recordResult(f, 'student', 'needs-help', at(61));
    assert.equal(stage(f, 61), 'decide');
    recordResult(f, 'student', 'with-her', at(70));
    assert.equal(stage(f, 71), 'closed');
  });
  it('needs someone to be checking before a result', () => {
    const f = fall();
    send(f, 'possible_fall');
    assert.equal(recordResult(f, 'family', 'fine', at(1)), false);
    assert.equal(stage(f, 1), 'asked');
  });
  it('ignores people she did not choose', () => {
    const f = fall();
    setFallSettings(f, { people: { family: false } });
    send(f, 'possible_fall');
    assert.equal(answerCheck(f, 'family', at(1)), false);
    assert.equal(answerCheck(f, 'her', at(1)), false);
  });
  it('passes on "I\'m OK" from her screen without closing the alert', () => {
    const f = fall();
    send(f, 'possible_fall');
    pressedOk(f, at(1));
    const a = fallView(f, 'family', at(10)).alert;
    assert.equal(a?.stage, 'asked');
    assert.ok(a?.okAt);
    assert.equal(a?.closedAt, undefined);
  });
  it('does not carry "I\'m OK" over to a later alert', () => {
    const f = fall();
    send(f, 'possible_fall');
    pressedOk(f, at(1));
    send(f, 'possible_fall', 20);
    assert.equal(fallView(f, 'family', at(20)).alert?.okAt, undefined);
    assert.equal(stage(f, 24), 'unanswered');
  });
});

describe('the question for the next visit', () => {
  const closed = (more: { simulated?: boolean } = {}) => {
    const f = fall();
    send(f, 'possible_fall', 0, more);
    answerCheck(f, 'family', at(1));
    recordResult(f, 'family', 'fine', at(3));
    return f;
  };
  const review = (f: HomeFall, role: 'her' | 'family' | 'student', min = 60 * 24 * 10) => fallView(f, role, at(min)).review;

  it('waits for the students, however long the next visit takes, and shows nobody else', () => {
    const f = closed();
    assert.equal(review(f, 'student')?.kind, 'possible_fall');
    assert.equal(review(f, 'family'), undefined);
    assert.equal(review(f, 'her'), undefined);
  });
  it('comes only after someone has reached her', () => {
    const f = fall();
    send(f, 'possible_fall');
    assert.equal(review(f, 'student', 1), undefined);
  });
  it('is not shown when she did not ask the students', () => {
    const f = fall();
    setFallSettings(f, { people: { students: false } });
    send(f, 'possible_fall');
    answerCheck(f, 'family', at(1));
    recordResult(f, 'family', 'fine', at(2));
    assert.equal(review(f, 'student'), undefined);
  });
  it('never follows a cancelled alarm', () => {
    const f = fall();
    send(f, 'cancelled');
    assert.equal(review(f, 'student'), undefined);
  });
  it('is asked once, whatever she answers', () => {
    for (const answer of ['talked', 'not-a-fall', 'rather-not'] as const) {
      const f = closed();
      const id = review(f, 'student')!.alertId;
      assert.equal(reviewFall(f, 'family', id, answer, at(5)), false);
      assert.equal(reviewFall(f, 'student', 'another', answer, at(5)), false);
      assert.equal(reviewFall(f, 'student', id, answer, at(5)), true);
      assert.equal(review(f, 'student'), undefined);
    }
  });
});

describe('fixes after a fall', () => {
  const fix = (roomId: string, kind: SafetyFix['kind'], status: SafetyFix['status']): SafetyFix => ({ id: `${roomId}-${kind}`, roomId, kind, status, amount: 1, x: 0, y: 0 });
  it('puts work already planned for that room before new ideas', () => {
    const r = fallFixes([fix('bedroom', 'handrail', 'agreed'), fix('bedroom', 'light', 'done'), fix('kitchen', 'nonslip', 'suggested')], 'bedroom', false);
    assert.deepEqual(r.waiting.map((f) => f.id), ['bedroom-handrail']);
    assert.ok(!r.ideas.includes('handrail') && !r.ideas.includes('light'));
  });
  it('starts with a night light after dark, and gives at most three ideas', () => {
    assert.equal(fallFixes([], 'kitchen', false).ideas[0], 'nonslip');
    assert.equal(fallFixes([], 'kitchen', true).ideas[0], 'light');
    assert.equal(fallFixes([], 'kitchen', true).ideas.length, 3);
    assert.equal(new Set(fallFixes([], 'kitchen', true).ideas).size, 3);
    assert.ok(fallFixes([], 'a-room-we-do-not-know', false).ideas.length > 0);
  });
  it('knows evening and early morning in Japan', () => {
    assert.equal(isAfterDark('2026-12-22T11:00:00Z'), true); // 20:00
    assert.equal(isAfterDark('2026-12-22T20:30:00Z'), true); // 05:30
    assert.equal(isAfterDark('2026-12-22T03:00:00Z'), false); // 12:00
  });
});
