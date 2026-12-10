import crypto from 'node:crypto';
import { getDatabase } from '../client.js';

interface OtpRow {
  id: string;
  email: string;
  code_hash: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
}

function hashCode(email: string, code: string): string {
  return crypto
    .createHash('sha256')
    .update(`${email.toLowerCase()}:${code.trim()}`)
    .digest('hex');
}

export const otpsRepo = {
  async issueCode(email: string, ttlMinutes: number): Promise<string> {
    const db = getDatabase();
    const normalized = email.toLowerCase();
    const code = String(crypto.randomInt(100_000, 1_000_000));
    const id = crypto.randomUUID();
    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000).toISOString();

    // Invalidate any prior unused codes for this email
    await db.execute(
      'UPDATE email_otps SET used_at = ? WHERE email = ? AND used_at IS NULL',
      [createdAt, normalized]
    );

    await db.execute(
      `INSERT INTO email_otps (id, email, code_hash, expires_at, used_at, created_at)
       VALUES (?, ?, ?, ?, NULL, ?)`,
      [id, normalized, hashCode(normalized, code), expiresAt, createdAt]
    );

    return code;
  },

  async verifyAndConsume(email: string, code: string): Promise<boolean> {
    const db = getDatabase();
    const normalized = email.toLowerCase();
    const row = await db.queryOne<OtpRow>(
      `SELECT * FROM email_otps
       WHERE email = ? AND used_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
      [normalized]
    );

    if (!row) return false;
    if (new Date(row.expires_at).getTime() < Date.now()) return false;

    const expectedHash = hashCode(normalized, code);
    const actualBuf = Buffer.from(row.code_hash, 'utf8');
    const expectedBuf = Buffer.from(expectedHash, 'utf8');
    if (
      actualBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(actualBuf, expectedBuf)
    ) {
      return false;
    }

    await db.execute('UPDATE email_otps SET used_at = ? WHERE id = ?', [
      new Date().toISOString(),
      row.id,
    ]);
    return true;
  },
};
