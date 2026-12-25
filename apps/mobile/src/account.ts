// Who is signed in, as this browser remembers it. Sign-in is only a demonstration,
// so this holds an email address and the part of the app that was open last, never a password.
export type Role = 'her' | 'family' | 'student' | 'worker';
export type User = { email: string; role: Role };

const ROLES: Role[] = ['her', 'family', 'student', 'worker'];
const KEY = 'kakehashi-account-v1';
type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const browser = (): Box | undefined => globalThis.localStorage;

export function loadUser(box = browser): User | null {
  try {
    const { email, role } = JSON.parse(box()!.getItem(KEY)!);
    return email && typeof email === 'string' && ROLES.includes(role) ? { email, role } : null;
  } catch { return null; } // nothing kept, or a browser that keeps nothing
}

export function keepUser(user: User | null, box = browser) {
  try {
    if (user) box()?.setItem(KEY, JSON.stringify({ email: user.email, role: user.role }));
    else box()?.removeItem(KEY);
  } catch { /* then it lasts for this visit only */ }
}

// Whose part of the app a page is. Pages such as Settings are shared by everyone.
export const roleAt = (path: string) => ROLES.find((role) => path === `/${role}` || path.startsWith(`/${role}/`));
