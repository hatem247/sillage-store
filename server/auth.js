import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { UserError } from './errors.js';
import { passwordInput } from './validate.js';

const derive = promisify(scrypt);
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MAX_ATTEMPTS = 8;

const sha = value => createHash('sha256').update(value).digest('hex');

async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

async function matches(password, stored) {
  const [salt, key] = stored.split(':').map(part => Buffer.from(part, 'hex'));
  return timingSafeEqual(await derive(password, salt, 64), key);
}

export function createAuth(db) {
  const stored = async () => (await db.query('SELECT password FROM admin WHERE id = 1'))[0]?.password;

  const startSession = async () => {
    const token = randomBytes(32).toString('hex');
    await db.query('DELETE FROM sessions WHERE expires_at < now()');
    await db.query("INSERT INTO sessions VALUES ($1, now() + $2 * interval '1 second')", [sha(token), SESSION_SECONDS]);
    return { token, maxAge: SESSION_SECONDS };
  };

  // Counted before the check runs, so parallel guesses can't slip past the limit.
  // Kept in the database because a hosted store runs on several servers.
  const limited = async (ip, check) => {
    await db.query('DELETE FROM sign_in_attempts WHERE resets_at < now()');
    const [{ count, minutes }] = await db.query(`
      INSERT INTO sign_in_attempts VALUES ($1, 1, now() + interval '15 minutes')
      ON CONFLICT (ip) DO UPDATE SET count = sign_in_attempts.count + 1
      RETURNING count, ceil(extract(epoch FROM resets_at - now()) / 60)::int AS minutes`, [ip]);
    if (count > MAX_ATTEMPTS) throw new UserError(429, `Too many attempts. Try again in ${minutes} minutes.`);
    const ok = await check();
    if (ok) await db.query('DELETE FROM sign_in_attempts WHERE ip = $1', [ip]);
    return ok;
  };
  const verify = (ip, password) => limited(ip, async () => {
    const current = await stored();
    return Boolean(current) && typeof password === 'string' && password.length <= 200 && matches(password, current);
  });

  return {
    needsSetup: async () => !await stored(),

    async isSignedIn(token) {
      if (!token) return false;
      return (await db.query('SELECT 1 FROM sessions WHERE token_hash = $1 AND expires_at > now()', [sha(token)])).length > 0;
    },

    /** Whoever opens the admin first chooses its password, so do that right after publishing. It only works once. */
    async setup(password) {
      const chosen = passwordInput(password);
      const made = await db.query('INSERT INTO admin VALUES (1, $1) ON CONFLICT DO NOTHING RETURNING id', [await hashPassword(chosen)]);
      if (!made.length) throw new UserError(409, 'The admin password is already set. Sign in instead.');
      return startSession();
    },

    async signIn(ip, password) {
      if (!await verify(ip, password)) {
        throw new UserError(401, 'That password is not right.', { password: 'That password is not right.' });
      }
      return startSession();
    },

    async signOut(token) {
      if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha(token)]);
    },

    /** Changes the password and signs out every other device. */
    async changePassword(ip, current, next) {
      const password = passwordInput(next);
      if (!await verify(ip, current)) {
        throw new UserError(422, 'Check the highlighted fields.', { current: 'That is not your current password.' });
      }
      const hash = await hashPassword(password);
      await db.tx(async q => {
        await q('UPDATE admin SET password = $1 WHERE id = 1', [hash]);
        await q('DELETE FROM sessions');
      });
      return startSession();
    },
  };
}
