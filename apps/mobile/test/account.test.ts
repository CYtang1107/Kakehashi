import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { keepUser, loadUser, roleAt } from '../src/account';

// A browser's storage, and the words it holds.
const browser = (kept: Record<string, string> = {}) => Object.assign(() => ({
  getItem: (key: string) => kept[key] ?? null,
  setItem: (key: string, value: string) => { kept[key] = value; },
  removeItem: (key: string) => { delete kept[key]; },
}), { kept });
const locked = () => { throw new Error('blocked'); };

describe('the account this browser remembers', () => {
  it('is the same person after the page is opened again', () => {
    const box = browser();
    keepUser({ email: 'demo@gmail.com', role: 'family' }, box);
    assert.deepEqual(loadUser(box), { email: 'demo@gmail.com', role: 'family' });
  });
  it('is gone after logging out', () => {
    const box = browser();
    keepUser({ email: 'demo@gmail.com', role: 'family' }, box);
    keepUser(null, box);
    assert.equal(loadUser(box), null);
    assert.deepEqual(box.kept, {});
  });
  it('holds an email address and a role, nothing else such as a password', () => {
    const box = browser();
    keepUser({ email: 'demo@gmail.com', role: 'her', password: '12345' } as never, box);
    assert.deepEqual(Object.values(box.kept).map((v) => Object.keys(JSON.parse(v)).sort()), [['email', 'role']]);
  });
  it('is nobody when what was kept cannot be used', () => {
    const box = browser();
    keepUser({ email: 'x@example.com', role: 'family' }, box);
    const [key] = Object.keys(box.kept);
    for (const bad of ['', 'null', '{', '[]', '{"email":"x@example.com"}', '{"email":"","role":"family"}', '{"email":"x@example.com","role":"boss"}']) {
      assert.equal(loadUser(browser({ [key]: bad })), null, bad);
    }
  });
  it('lasts for this visit only when the browser keeps nothing', () => {
    assert.doesNotThrow(() => keepUser({ email: 'demo@gmail.com', role: 'her' }, locked));
    assert.equal(loadUser(locked), null);
    assert.equal(loadUser(() => undefined), null);
  });
});

describe('whose part of the app a page is', () => {
  it('is in the first word of its address', () => {
    assert.deepEqual(['/her', '/her/my-home', '/family/house', '/student', '/worker'].map(roleAt), ['her', 'her', 'family', 'student', 'worker']);
  });
  it('is nobody\'s for the pages everyone shares', () => {
    assert.deepEqual(['/', '/roles', '/settings', '/item/i1', '/hero', '/familytree'].map(roleAt), Array(6).fill(undefined));
  });
});
