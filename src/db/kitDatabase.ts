import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
export const MEDIA_ROOT = path.join(DATA_DIR, 'media');
const DB_FILE = path.join(DATA_DIR, 'kit.db');

fs.mkdirSync(MEDIA_ROOT, { recursive: true });

export type UserPaymentStatus = 'pendente' | 'pago';
export type MediaKind = 'photo' | 'video';

export interface DbUserRow {
  id: number;
  name: string;
  email: string;
  phone: string;
  access_code: string;
  status: UserPaymentStatus;
  created_at: string;
  expires_at: string;
  updated_at: string;
}

export interface AdminUserSummary {
  id: number;
  name: string;
  email: string;
  phone: string;
  accessCode: string;
  status: UserPaymentStatus;
  createdAt: string;
  expiresAt: string;
  updatedAt: string;
  mediaCount: number;
}

export interface DbMediaRow {
  id: string;
  user_id: number;
  media_type: MediaKind;
  mime_type: string;
  file_path: string;
  formatted_date_time: string;
  camera_label: string;
  duration_sec: number | null;
  file_size_bytes: number;
  created_at: string;
}

export interface DbSessionRow {
  token_hash: string;
  role: 'user' | 'admin';
  subject_id: number;
  expires_at: string;
}

export interface DbVoiceSettingsRow {
  user_id: number;
  selected_profile_id: string;
  custom_fish_reference_id: string;
  fish_audio_model: string;
  selected_system_voice_name: string | null;
  is_muted: number;
  echo_level: number;
}

const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    phone TEXT NOT NULL,
    access_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pendente' CHECK(status IN ('pendente', 'pago')),
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_media (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    media_type TEXT NOT NULL CHECK(media_type IN ('photo', 'video')),
    mime_type TEXT NOT NULL,
    file_path TEXT NOT NULL,
    formatted_date_time TEXT NOT NULL,
    camera_label TEXT NOT NULL,
    duration_sec INTEGER,
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_user_media_user_created
    ON user_media(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS user_voice_settings (
    user_id INTEGER PRIMARY KEY,
    selected_profile_id TEXT NOT NULL DEFAULT 'fish_kitt_default',
    custom_fish_reference_id TEXT NOT NULL DEFAULT '',
    fish_audio_model TEXT NOT NULL DEFAULT 's3-pro',
    selected_system_voice_name TEXT,
    is_muted INTEGER NOT NULL DEFAULT 0,
    echo_level REAL NOT NULL DEFAULT 0.25,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    role TEXT NOT NULL CHECK(role IN ('user', 'admin')),
    subject_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function addTwelveMonthsIso(fromDate = new Date()): string {
  const next = new Date(fromDate.getTime());
  next.setMonth(next.getMonth() + 12);
  return next.toISOString();
}

export function generateUniqueAccessCode(): string {
  const checkStmt = db.prepare('SELECT 1 FROM users WHERE access_code = ?');
  for (let i = 0; i < 40; i++) {
    const code = String(crypto.randomInt(100000, 1000000));
    const exists = checkStmt.get(code);
    if (!exists) return code;
  }
  throw new Error('Falha ao gerar código de acesso único de 6 dígitos.');
}

export function createUserRecord(input: {
  name: string;
  email: string;
  phone: string;
  status?: UserPaymentStatus;
  accessCode?: string;
  expiresAt?: string;
}): DbUserRow {
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresAt = input.expiresAt ?? addTwelveMonthsIso(now);
  const accessCode = input.accessCode ?? generateUniqueAccessCode();
  const status: UserPaymentStatus = input.status === 'pago' ? 'pago' : 'pendente';

  const insertStmt = db.prepare(`
    INSERT INTO users (name, email, phone, access_code, status, created_at, expires_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const res = insertStmt.run(
    input.name.trim(),
    input.email.trim().toLowerCase(),
    input.phone.trim(),
    accessCode,
    status,
    createdAt,
    expiresAt,
    createdAt
  );

  const row = getUserById(Number(res.lastInsertRowid));
  if (!row) throw new Error('Falha ao recuperar usuário cadastrado.');
  return row;
}

export function getUserById(id: number): DbUserRow | null {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
    | DbUserRow
    | undefined;
  return row ?? null;
}

export function getUserByEmail(email: string): DbUserRow | null {
  const row = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.trim().toLowerCase()) as DbUserRow | undefined;
  return row ?? null;
}

export function getUserByPhone(phone: string): DbUserRow | null {
  const normalizedInput = phone.replace(/\D/g, '');
  if (!normalizedInput) return null;
  const rows = db.prepare('SELECT * FROM users').all() as unknown as DbUserRow[];
  return (
    rows.find((u) => u.phone.replace(/\D/g, '') === normalizedInput) ?? null
  );
}

export function getUserByAccessCode(code: string): DbUserRow | null {
  const row = db
    .prepare('SELECT * FROM users WHERE access_code = ?')
    .get(code.trim()) as DbUserRow | undefined;
  return row ?? null;
}

export function listAllUsersWithCounts(): AdminUserSummary[] {
  const rows = db
    .prepare(`
      SELECT
        u.*,
        COALESCE(m.media_count, 0) AS media_count
      FROM users u
      LEFT JOIN (
        SELECT user_id, COUNT(*) AS media_count
        FROM user_media
        GROUP BY user_id
      ) m ON m.user_id = u.id
      ORDER BY u.created_at DESC
    `)
    .all() as unknown as Array<DbUserRow & { media_count: number }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    phone: r.phone,
    accessCode: r.access_code,
    status: r.status,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    updatedAt: r.updated_at,
    mediaCount: Number(r.media_count ?? 0),
  }));
}

export function updateUserRecord(
  id: number,
  updates: {
    name?: string;
    email?: string;
    phone?: string;
    status?: UserPaymentStatus;
    accessCode?: string;
    expiresAt?: string;
  }
): DbUserRow | null {
  const existing = getUserById(id);
  if (!existing) return null;

  const nextName = updates.name !== undefined ? updates.name.trim() : existing.name;
  const nextEmail =
    updates.email !== undefined
      ? updates.email.trim().toLowerCase()
      : existing.email;
  const nextPhone =
    updates.phone !== undefined ? updates.phone.trim() : existing.phone;
  const nextStatus: UserPaymentStatus =
    updates.status === 'pago' || updates.status === 'pendente'
      ? updates.status
      : existing.status;
  const nextCode =
    updates.accessCode !== undefined
      ? updates.accessCode.trim()
      : existing.access_code;
  const nextExpiresAt =
    updates.expiresAt !== undefined ? updates.expiresAt : existing.expires_at;
  const nowIso = new Date().toISOString();

  db.prepare(`
    UPDATE users
    SET name = ?, email = ?, phone = ?, status = ?, access_code = ?, expires_at = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextName,
    nextEmail,
    nextPhone,
    nextStatus,
    nextCode,
    nextExpiresAt,
    nowIso,
    id
  );

  return getUserById(id);
}

export function deleteUserRecord(id: number): boolean {
  const mediaRows = listUserMediaRows(id);
  const res = db.prepare('DELETE FROM users WHERE id = ?').run(id);
  if (Number(res.changes) > 0) {
    for (const m of mediaRows) {
      safeDeleteMediaFile(m.file_path);
    }
    const userDir = path.resolve(MEDIA_ROOT, String(id));
    if (userDir.startsWith(MEDIA_ROOT + path.sep) && fs.existsSync(userDir)) {
      try {
        fs.rmSync(userDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failure
      }
    }
    return true;
  }
  return false;
}

// --- Admin Management ---

export function countAdmins(): number {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM admins').get() as {
    cnt: number;
  };
  return Number(row?.cnt ?? 0);
}

export function createInitialAdmin(
  username: string,
  displayName: string,
  password: string
): { id: number; username: string; displayName: string } {
  const existingCount = countAdmins();
  if (existingCount > 0) {
    throw new Error('O acesso de administrador já foi configurado.');
  }
  const now = new Date().toISOString();
  const hash = hashPassword(password);
  const res = db
    .prepare(
      `INSERT INTO admins (username, display_name, password_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(username.trim().toLowerCase(), displayName.trim(), hash, now, now);

  return {
    id: Number(res.lastInsertRowid),
    username: username.trim().toLowerCase(),
    displayName: displayName.trim(),
  };
}

export function verifyDbAdminCredentials(
  username: string,
  password: string
): { id: number; username: string; displayName: string } | null {
  const row = db
    .prepare('SELECT * FROM admins WHERE username = ?')
    .get(username.trim().toLowerCase()) as
    | {
        id: number;
        username: string;
        display_name: string;
        password_hash: string;
      }
    | undefined;
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
  };
}

// --- Sessions ---

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createSession(
  role: 'user' | 'admin',
  subjectId: number,
  ttlHours = 24
): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();

  // Opportunistic cleanup of expired sessions
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());

  db.prepare(
    `INSERT INTO sessions (token_hash, role, subject_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(tokenHash, role, subjectId, expiresAt, now.toISOString());

  return rawToken;
}

export function getValidSession(rawToken: string): DbSessionRow | null {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare('SELECT * FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as DbSessionRow | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return row;
}

export function deleteSession(rawToken: string): void {
  if (!rawToken) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(
    hashToken(rawToken)
  );
}

// --- Media File Confinement & SQL Operations ---

export function resolveSafeMediaPath(relativeFilePath: string): string {
  const resolved = path.resolve(MEDIA_ROOT, relativeFilePath);
  if (!resolved.startsWith(MEDIA_ROOT + path.sep)) {
    throw new Error('Caminho de mídia inválido.');
  }
  return resolved;
}

export function safeDeleteMediaFile(relativeFilePath: string): void {
  try {
    const resolved = resolveSafeMediaPath(relativeFilePath);
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // ignore cleanup failures
  }
}

export function saveUserMediaRecord(params: {
  id: string;
  userId: number;
  mediaType: MediaKind;
  mimeType: string;
  buffer: Buffer;
  formattedDateTime: string;
  cameraLabel: string;
  durationSec?: number | null;
}): DbMediaRow {
  const ext =
    params.mediaType === 'photo'
      ? 'jpg'
      : params.mimeType.includes('mp4')
        ? 'mp4'
        : 'webm';
  const safeId = params.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const relativePath = path.join(String(params.userId), `${safeId}.${ext}`);
  const fullPath = resolveSafeMediaPath(relativePath);

  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, params.buffer);

  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO user_media (
      id, user_id, media_type, mime_type, file_path,
      formatted_date_time, camera_label, duration_sec, file_size_bytes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    safeId,
    params.userId,
    params.mediaType,
    params.mimeType,
    relativePath,
    params.formattedDateTime,
    params.cameraLabel,
    params.durationSec ?? null,
    params.buffer.length,
    createdAt
  );

  const saved = getMediaById(safeId);
  if (!saved) throw new Error('Falha ao salvar registro de mídia.');
  return saved;
}

export function listUserMediaRows(userId: number): DbMediaRow[] {
  return db
    .prepare(
      'SELECT * FROM user_media WHERE user_id = ? ORDER BY created_at DESC'
    )
    .all(userId) as unknown as DbMediaRow[];
}

export function getMediaById(mediaId: string): DbMediaRow | null {
  const row = db
    .prepare('SELECT * FROM user_media WHERE id = ?')
    .get(mediaId) as DbMediaRow | undefined;
  return row ?? null;
}

export function deleteUserMediaRecord(mediaId: string, userId: number): boolean {
  const existing = getMediaById(mediaId);
  if (!existing || existing.user_id !== userId) return false;
  const res = db
    .prepare('DELETE FROM user_media WHERE id = ? AND user_id = ?')
    .run(mediaId, userId);
  if (Number(res.changes) > 0) {
    safeDeleteMediaFile(existing.file_path);
    return true;
  }
  return false;
}

export function clearUserMediaRecords(userId: number): void {
  const rows = listUserMediaRows(userId);
  db.prepare('DELETE FROM user_media WHERE user_id = ?').run(userId);
  for (const r of rows) {
    safeDeleteMediaFile(r.file_path);
  }
}

// --- Voice Settings per User ---

export function getUserVoiceSettings(
  userId: number
): DbVoiceSettingsRow | null {
  const row = db
    .prepare('SELECT * FROM user_voice_settings WHERE user_id = ?')
    .get(userId) as DbVoiceSettingsRow | undefined;
  return row ?? null;
}

export function upsertUserVoiceSettings(
  userId: number,
  settings: {
    selectedProfileId: string;
    customFishReferenceId: string;
    fishAudioModel: string;
    selectedSystemVoiceName: string | null;
    isMuted: boolean;
    echoLevel: number;
  }
): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO user_voice_settings (
      user_id, selected_profile_id, custom_fish_reference_id,
      fish_audio_model, selected_system_voice_name, is_muted, echo_level, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      selected_profile_id = excluded.selected_profile_id,
      custom_fish_reference_id = excluded.custom_fish_reference_id,
      fish_audio_model = excluded.fish_audio_model,
      selected_system_voice_name = excluded.selected_system_voice_name,
      is_muted = excluded.is_muted,
      echo_level = excluded.echo_level,
      updated_at = excluded.updated_at
  `).run(
    userId,
    settings.selectedProfileId,
    settings.customFishReferenceId,
    settings.fishAudioModel,
    settings.selectedSystemVoiceName,
    settings.isMuted ? 1 : 0,
    settings.echoLevel,
    now
  );
}
