import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import express from 'express';
import { newFall, type HomeFall } from '@kakehashi/shared';
import { fallRouter, pendantKeys } from '../src/fallAlert';

const KEY = 'a-test-key-that-is-long-enough';
let falls: HomeFall[] = [];
let saves = 0;
let clock = Date.parse('2026-12-22T01:42:00Z');
let base = '';
const app = express();
app.use(express.json());
app.use(fallRouter({ all: () => falls, save: () => { saves++; }, keys: pendantKeys(`pendant-001:${KEY}`), simulateFor: 'tanaka', now: () => clock }));
const server = app.listen(0);

const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};
const view = async (role: string, id = 'tanaka') => (await fetch(`${base}/api/home/${id}/fall-alert?role=${role}`)).json();
const pendant = (event: string, more = {}, key = KEY) =>
  post('/api/pendant-events', { device: 'pendant-001', event, battery: -1, uptime_s: 123, ...more }, { 'X-Pendant-Key': key });

before(() => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => { server.close(); });
beforeEach(() => { falls = [newFall('tanaka', ['pendant-001']), newFall('other', ['pendant-002'])]; saves = 0; });

describe('the pendant endpoint', () => {
  it('accepts the plan\'s JSON with the right key', async () => {
    const r = await pendant('possible_fall');
    assert.equal(r.status, 201);
    assert.deepEqual(r.body, { ok: true, told: true });
    assert.equal(saves, 1);
    const v = await view('family');
    assert.equal(v.alert.kind, 'possible_fall');
    assert.equal(v.alert.simulated, false);
  });
  it('refuses a missing key, a wrong key and an unknown pendant', async () => {
    assert.equal((await post('/api/pendant-events', { device: 'pendant-001', event: 'sos' })).status, 401);
    assert.equal((await pendant('sos', {}, 'wrong')).status, 401);
    assert.equal((await pendant('sos', { device: 'pendant-999' })).status, 401);
    assert.equal((await pendant('sos', { device: 'pendant-002' })).status, 401); // known home, but no key was set
    assert.equal((await view('family')).alert, null);
    assert.equal(saves, 0);
  });
  it('refuses unknown events', async () => {
    assert.equal((await pendant('heart_rate')).status, 400);
    assert.equal(saves, 0);
  });
  it('keeps nothing but the event, time, battery and device', async () => {
    await pendant('possible_fall', { battery: 80, lat: 37.9, lng: 139.0, audio: 'x', accel: [1, 2, 3] });
    assert.deepEqual(Object.keys(falls[0].log[0]).sort(), ['at', 'battery', 'device', 'event', 'simulated', 'told']);
    assert.ok(!/37\.9|139|accel|audio|uptime/.test(JSON.stringify(falls)));
  });
  it('forgets the old battery level when the pendant can no longer measure it', async () => {
    await pendant('status', { battery: 80 });
    assert.equal((await view('student')).pendant.battery, 80);
    await pendant('status', { battery: -1 });
    assert.equal((await view('student')).pendant.battery, undefined);
  });

  it('treats battery -1 as not measured', async () => {
    await pendant('status');
    assert.equal((await view('student')).pendant.battery, undefined);
    assert.equal((await view('student')).pendant.low, false);
  });
});

describe('what each person can do', () => {
  it('says who is checking and closes with a result', async () => {
    await pendant('sos');
    assert.equal((await post('/api/home/tanaka/fall-alert/check', { role: 'student' })).status, 200);
    assert.equal((await view('family')).alert.checking.by, 'students');
    assert.equal((await post('/api/home/tanaka/fall-alert/result', { role: 'student', result: 'fine' })).body.alert.stage, 'closed');
  });
  it('never puts a cancelled alarm in a reply', async () => {
    await pendant('cancelled');
    for (const role of ['her', 'family', 'student']) assert.ok(!JSON.stringify(await view(role)).includes('cancel'));
  });
  it('does not tell family or students about her settings', async () => {
    assert.equal('people' in (await view('family')), false);
    assert.equal('on' in (await view('student')), false);
    assert.equal((await view('her')).on, true);
  });
  it('refuses a circle nobody would see, and unknown roles, results and homes', async () => {
    assert.equal((await post('/api/home/tanaka/fall-alert/settings', { people: { family: false, students: false } })).status, 400);
    assert.equal((await view('worker')).error, 'Say who is asking.');
    assert.equal((await post('/api/home/tanaka/fall-alert/result', { role: 'family', result: 'dead' })).status, 400);
    assert.equal((await post('/api/home/nobody/fall-alert/check', { role: 'family' })).status, 404);
    assert.equal((await post('/api/home/tanaka/fall-alert/check', { role: 'family' })).status, 409);
  });
});

describe('the question for the next visit', () => {
  it('is answered once, and never keeps where she fell', async () => {
    await pendant('possible_fall');
    await post('/api/home/tanaka/fall-alert/check', { role: 'family' });
    await post('/api/home/tanaka/fall-alert/result', { role: 'family', result: 'fine' });
    const { alertId } = (await view('student')).review;
    assert.equal((await post('/api/home/tanaka/fall-alert/review', { alertId, answer: 'elsewhere' })).status, 400);
    const r = await post('/api/home/tanaka/fall-alert/review', { alertId, answer: 'talked', roomId: 'kitchen' });
    assert.equal(r.status, 200);
    assert.equal(r.body.review, undefined);
    assert.ok(!JSON.stringify(falls).includes('kitchen'));
    assert.equal((await post('/api/home/tanaka/fall-alert/review', { alertId, answer: 'talked' })).status, 409);
  });
});

describe('simulated events', () => {
  it('are labelled, and only for the example family', async () => {
    assert.equal((await post('/api/home/tanaka/fall-alert/simulate', { action: 'possible_fall' })).body.told, true);
    assert.equal((await view('family')).alert.simulated, true);
    assert.equal((await post('/api/home/other/fall-alert/simulate', { action: 'possible_fall' })).status, 404);
  });
  it('can move on 3 minutes, but never move or clear a real alert', async () => {
    await post('/api/home/tanaka/fall-alert/simulate', { action: 'possible_fall' });
    assert.equal((await post('/api/home/tanaka/fall-alert/simulate', { action: 'later' })).body.stage, 'unanswered');
    await pendant('possible_fall');
    assert.equal((await post('/api/home/tanaka/fall-alert/simulate', { action: 'later' })).status, 409);
    assert.equal((await post('/api/home/tanaka/fall-alert/simulate', { action: 'clear' })).body.stage, 'asked');
    assert.equal((await view('family')).alert.simulated, false);
  });
});

describe('pendant keys', () => {
  it('ignores short or broken entries', () => {
    assert.equal(pendantKeys('').size, 0);
    assert.equal(pendantKeys('pendant-001:short,broken,:x').size, 0);
    assert.equal(pendantKeys(`a:${KEY}, b:${KEY}`).size, 2);
  });
});
