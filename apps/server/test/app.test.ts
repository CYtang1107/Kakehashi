import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { Call, FieldNote, JobListing } from '@kakehashi/shared';
import { seedHome, seedItems } from '../src/seed';

// The real server, on a port and a data folder of its own. Its clock starts at 7 in the morning of 25 December in Japan,
// when it is still the 24th in world time.
const TODAY = '2026-12-25';
const CLOCK = `const Real = Date, start = Real.now(), now = () => Real.now() - start + Real.parse('2026-12-24T22:00:00Z');
globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } };`;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kakehashi-'));
let server: ChildProcess, base = '';

const call = async <T>(method: string, url: string, body?: unknown) => {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() as T };
};

before(async () => {
  // A home where one visit, one call and one job were planned for days that have passed.
  const home = seedHome(TODAY), open = home.services.find((s) => s.status === 'open')!;
  home.visits.unshift({ id: 'missed-visit', date: '2026-12-05', roomId: 'living', summary: '', status: 'planned' });
  home.calls.unshift({ id: 'missed-call', date: '2026-12-08', by: 'Yui', status: 'planned' });
  home.services.unshift({ ...open, id: 'missed-job', date: '2026-12-24' });
  fs.writeFileSync(path.join(folder, 'db.json'), JSON.stringify({ day: TODAY, homes: [home], items: seedItems(TODAY), examples: [], removed: [], removedPieces: [], fall: [] }));

  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  server = spawn(process.execPath, ['--import', 'tsx', '--import', `data:text/javascript,${encodeURIComponent(CLOCK)}`, 'src/index.ts'], {
    cwd: path.resolve(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(port), DATA_DIR: folder, ANTHROPIC_API_KEY: '', STRIPE_SECRET_KEY: '', PENDANT_KEYS: '' },
  });
  base = `http://127.0.0.1:${port}`;
  for (let tries = 0; tries < 300 && !(await fetch(`${base}/api/health`).then((r) => r.ok, () => false)); tries++) await new Promise((r) => setTimeout(r, 100));
});
after(async () => {
  if (server.kill()) await once(server, 'exit');
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('a plan whose day has passed', () => {
  it('is not offered on the job board', async () => {
    const { body } = await call<{ open: JobListing[] }>('GET', '/api/jobs?workerId=w-sato');
    assert.deepEqual(body.open.map((j) => j.id), ['s4']);
  });
  it('cannot be taken by a helper who still has yesterday\'s board open', async () => {
    assert.equal((await call('POST', '/api/jobs/tanaka/missed-job/accept', { workerId: 'w-sato' })).status, 409);
  });
  it('is not promised in her letter', async () => {
    const html = await (await fetch(`${base}/letters/l-2026-11`)).text();
    assert.match(html, /次の訪問：2027-01-04　お電話：2026-12-28/);
  });
  it('cannot be chosen for new help', async () => {
    const posted = await call<{ error: string }>('POST', '/api/home/tanaka/services', { kind: 'cleaning' });
    const sid = (posted.body as unknown as { id: string }[])[0].id;
    assert.equal((await call('POST', `/api/home/tanaka/services/${sid}/post`, { agreed: true, priceJpy: 6000, date: '2026-12-24' })).status, 400);
    assert.equal((await call('POST', `/api/home/tanaka/services/${sid}/post`, { agreed: true, priceJpy: 6000, date: '2027-02-30' })).status, 400, 'a day that does not exist');
    assert.equal((await call('POST', `/api/home/tanaka/services/${sid}/book`, { workerId: 'w-kobayashi', hours: 2, date: '2026-12-24' })).status, 400);
    assert.equal((await call('POST', `/api/home/tanaka/services/${sid}/book`, { workerId: 'w-kobayashi', hours: 2, date: TODAY })).status, 200);
  });
});

describe('the day the server writes down', () => {
  it('is the day in Japan', async () => {
    const { body } = await call<FieldNote[]>('POST', '/api/home/tanaka/fieldnotes', { kind: 'tip', text: 'She likes the window open.' });
    assert.equal(body[0].date, TODAY);
  });
  it('is the day of the call, not the day it was planned for', async () => {
    const first = (await call<Call[]>('POST', '/api/home/tanaka/calls', { mood: 'good' })).body;
    assert.deepEqual(first.filter((c) => ['missed-call', 'c3'].includes(c.id)).map((c) => [c.status, c.date]), [['done', TODAY], ['planned', '2026-12-28']]);
    const second = (await call<Call[]>('POST', '/api/home/tanaka/calls', { mood: 'okay' })).body;
    assert.equal(second.find((c) => c.id === 'c3')!.date, TODAY);
    assert.deepEqual(second.filter((c) => c.status === 'planned').map((c) => c.date), ['2027-01-18'], 'two weeks after the next visit, not after the missed one');
  });
});
