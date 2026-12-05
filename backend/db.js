const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'smarthome.db');

// Đảm bảo thư mục chứa file SQLite tồn tại
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

// Khởi tạo bảng lưu lịch sử cảm biến và nhật ký sai lệch phần cứng
db.exec(`
  CREATE TABLE IF NOT EXISTS telemetry_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    temperature REAL NOT NULL,
    humidity REAL NOT NULL,
    light_level INTEGER NOT NULL,
    rssi INTEGER NOT NULL,
    light_living INTEGER NOT NULL DEFAULT 0,
    light_bed INTEGER NOT NULL DEFAULT 0,
    light_kitchen INTEGER NOT NULL DEFAULT 0,
    light_balcony INTEGER NOT NULL DEFAULT 0,
    fan_kitchen INTEGER NOT NULL DEFAULT 0,
    fan_speed INTEGER NOT NULL DEFAULT 0,
    fire_alarm INTEGER NOT NULL DEFAULT 0,
    health_score INTEGER NOT NULL DEFAULT 100,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_telemetry_created_at
    ON telemetry_logs(created_at);

  CREATE TABLE IF NOT EXISTS mismatch_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    zone TEXT NOT NULL,
    desired_value INTEGER NOT NULL,
    reported_value INTEGER NOT NULL,
    health_score INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_mismatch_created_at
    ON mismatch_logs(created_at);

  CREATE TABLE IF NOT EXISTS automation_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    mode TEXT NOT NULL DEFAULT 'MANUAL',
    fan_temp_threshold REAL NOT NULL DEFAULT 32,
    auto_fan_level INTEGER NOT NULL DEFAULT 2,
    fire_temp_threshold REAL NOT NULL DEFAULT 45,
    light_threshold INTEGER NOT NULL DEFAULT 20,
    enable_fan_rule INTEGER NOT NULL DEFAULT 1,
    enable_fire_rule INTEGER NOT NULL DEFAULT 1,
    enable_light_rule INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS automation_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rule_name TEXT NOT NULL,
    action_summary TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_automation_created_at
    ON automation_logs(created_at);

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'viewer',
    created_at INTEGER NOT NULL
  );
`);

db.prepare(`
  INSERT OR IGNORE INTO automation_settings (
    id, mode, fan_temp_threshold, auto_fan_level, fire_temp_threshold,
    light_threshold, enable_fan_rule, enable_fire_rule, enable_light_rule, updated_at
  ) VALUES (1, 'MANUAL', 32, 2, 45, 20, 1, 1, 1, ?)
`).run(Date.now());

// Khởi tạo 2 tài khoản mặc định để phân quyền Admin / Viewer khi demo
const stmtSeedUser = db.prepare(`
  INSERT OR IGNORE INTO users (username, password_hash, display_name, role, created_at)
  VALUES (?, ?, ?, ?, ?)
`);
const nowTs = Date.now();
stmtSeedUser.run('admin', bcrypt.hashSync('admin123', 10), 'Chủ nhà (Quản trị)', 'admin', nowTs);
stmtSeedUser.run('viewer', bcrypt.hashSync('viewer123', 10), 'Khách (Chỉ xem)', 'viewer', nowTs);

const stmtInsertTelemetry = db.prepare(`
  INSERT INTO telemetry_logs (
    temperature, humidity, light_level, rssi,
    light_living, light_bed, light_kitchen, light_balcony,
    fan_kitchen, fan_speed, fire_alarm, health_score, created_at
  ) VALUES (
    @temperature, @humidity, @light_level, @rssi,
    @light_living, @light_bed, @light_kitchen, @light_balcony,
    @fan_kitchen, @fan_speed, @fire_alarm, @health_score, @created_at
  )
`);

const stmtInsertMismatch = db.prepare(`
  INSERT INTO mismatch_logs (
    zone, desired_value, reported_value, health_score,
    event_type, message, created_at
  ) VALUES (
    @zone, @desired_value, @reported_value, @health_score,
    @event_type, @message, @created_at
  )
`);

const stmtGetTelemetry = db.prepare(`
  SELECT
    id, temperature, humidity, light_level, rssi,
    light_living, light_bed, light_kitchen, light_balcony,
    fan_kitchen, fan_speed, fire_alarm, health_score, created_at
  FROM telemetry_logs
  WHERE created_at >= ?
  ORDER BY created_at DESC
  LIMIT ?
`);

const stmtGetSummary = db.prepare(`
  SELECT
    COUNT(*) AS totalSamples,
    ROUND(AVG(temperature), 1) AS avgTemp,
    ROUND(MIN(temperature), 1) AS minTemp,
    ROUND(MAX(temperature), 1) AS maxTemp,
    ROUND(AVG(humidity), 1) AS avgHum,
    ROUND(AVG(light_level), 0) AS avgLight
  FROM telemetry_logs
  WHERE created_at >= ?
`);

const stmtGetMismatches = db.prepare(`
  SELECT
    id, zone, desired_value, reported_value, health_score,
    event_type, message, created_at
  FROM mismatch_logs
  ORDER BY created_at DESC
  LIMIT ?
`);

const stmtGetMismatchStats = db.prepare(`
  SELECT
    SUM(CASE WHEN event_type = 'DETECTED' THEN 1 ELSE 0 END) AS totalDetected,
    SUM(CASE WHEN event_type = 'RESOLVED' THEN 1 ELSE 0 END) AS totalResolved
  FROM mismatch_logs
`);

const stmtPruneTelemetry = db.prepare(`
  DELETE FROM telemetry_logs WHERE created_at < ?
`);

const stmtGetAutomationSettings = db.prepare(`
  SELECT
    mode, fan_temp_threshold, auto_fan_level, fire_temp_threshold,
    light_threshold, enable_fan_rule, enable_fire_rule, enable_light_rule, updated_at
  FROM automation_settings
  WHERE id = 1
`);

const stmtSaveAutomationSettings = db.prepare(`
  UPDATE automation_settings SET
    mode = @mode,
    fan_temp_threshold = @fan_temp_threshold,
    auto_fan_level = @auto_fan_level,
    fire_temp_threshold = @fire_temp_threshold,
    light_threshold = @light_threshold,
    enable_fan_rule = @enable_fan_rule,
    enable_fire_rule = @enable_fire_rule,
    enable_light_rule = @enable_light_rule,
    updated_at = @updated_at
  WHERE id = 1
`);

const stmtInsertAutomationLog = db.prepare(`
  INSERT INTO automation_logs (rule_name, action_summary, created_at)
  VALUES (@rule_name, @action_summary, @created_at)
`);

const stmtGetAutomationLogs = db.prepare(`
  SELECT id, rule_name, action_summary, created_at
  FROM automation_logs
  ORDER BY created_at DESC
  LIMIT ?
`);

const stmtFindUserByUsername = db.prepare(`
  SELECT id, username, password_hash, display_name, role, created_at
  FROM users
  WHERE username = ?
`);

const stmtFindUserById = db.prepare(`
  SELECT id, username, display_name, role, created_at
  FROM users
  WHERE id = ?
`);

function insertTelemetry(reported, healthScore) {
  stmtInsertTelemetry.run({
    temperature: Number(reported.temperature ?? 0),
    humidity: Number(reported.humidity ?? 0),
    light_level: Number(reported.light_level ?? 0),
    rssi: Number(reported.rssi ?? -100),
    light_living: Number(reported.light_living ?? 0),
    light_bed: Number(reported.light_bed ?? 0),
    light_kitchen: Number(reported.light_kitchen ?? 0),
    light_balcony: Number(reported.light_balcony ?? 0),
    fan_kitchen: Number(reported.fan_kitchen ?? 0),
    fan_speed: Number(reported.fan_speed ?? 0),
    fire_alarm: Number(reported.fire_alarm ?? 0),
    health_score: Number(healthScore ?? 100),
    created_at: Date.now()
  });
}

function insertMismatchEvent({
  zone,
  desiredValue,
  reportedValue,
  healthScore,
  eventType,
  message
}) {
  stmtInsertMismatch.run({
    zone,
    desired_value: Number(desiredValue ?? 0),
    reported_value: Number(reportedValue ?? 0),
    health_score: Number(healthScore ?? 100),
    event_type: eventType,
    message,
    created_at: Date.now()
  });
}

function getTelemetryHistory(sinceMs, limit = 120) {
  const rows = stmtGetTelemetry.all(sinceMs, limit);
  return rows.reverse();
}

function getTelemetrySummary(sinceMs) {
  const row = stmtGetSummary.get(sinceMs);
  return {
    totalSamples: row?.totalSamples || 0,
    avgTemp: row?.avgTemp ?? null,
    minTemp: row?.minTemp ?? null,
    maxTemp: row?.maxTemp ?? null,
    avgHum: row?.avgHum ?? null,
    avgLight: row?.avgLight ?? null
  };
}

function getMismatchLogs(limit = 50) {
  const items = stmtGetMismatches.all(limit);
  const stats = stmtGetMismatchStats.get();
  return {
    items,
    stats: {
      totalDetected: stats?.totalDetected || 0,
      totalResolved: stats?.totalResolved || 0
    }
  };
}

function pruneOldTelemetry(retentionDays = 7) {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const result = stmtPruneTelemetry.run(cutoff);
  return result.changes;
}

function clearAllHistory() {
  db.exec('DELETE FROM telemetry_logs; DELETE FROM mismatch_logs; DELETE FROM automation_logs;');
}

function getAutomationSettings() {
  const row = stmtGetAutomationSettings.get();
  return {
    mode: row.mode === 'AUTO' ? 'AUTO' : 'MANUAL',
    fan_temp_threshold: Number(row.fan_temp_threshold),
    auto_fan_level: Number(row.auto_fan_level),
    fire_temp_threshold: Number(row.fire_temp_threshold),
    light_threshold: Number(row.light_threshold),
    enable_fan_rule: Boolean(row.enable_fan_rule),
    enable_fire_rule: Boolean(row.enable_fire_rule),
    enable_light_rule: Boolean(row.enable_light_rule),
    updated_at: row.updated_at
  };
}

function saveAutomationSettings(settings) {
  stmtSaveAutomationSettings.run({
    mode: settings.mode === 'AUTO' ? 'AUTO' : 'MANUAL',
    fan_temp_threshold: Number(settings.fan_temp_threshold),
    auto_fan_level: Math.min(3, Math.max(1, Number(settings.auto_fan_level || 2))),
    fire_temp_threshold: Number(settings.fire_temp_threshold),
    light_threshold: Math.min(100, Math.max(0, Number(settings.light_threshold))),
    enable_fan_rule: settings.enable_fan_rule ? 1 : 0,
    enable_fire_rule: settings.enable_fire_rule ? 1 : 0,
    enable_light_rule: settings.enable_light_rule ? 1 : 0,
    updated_at: Date.now()
  });
  return getAutomationSettings();
}

function insertAutomationLog(ruleName, actionSummary) {
  stmtInsertAutomationLog.run({
    rule_name: ruleName,
    action_summary: actionSummary,
    created_at: Date.now()
  });
}

function getAutomationLogs(limit = 20) {
  return stmtGetAutomationLogs.all(limit);
}

function findUserByUsername(username) {
  return stmtFindUserByUsername.get(username);
}

function findUserById(id) {
  return stmtFindUserById.get(id);
}

console.log(`[SQLite] Đã kết nối Database tại: ${DB_PATH}`);

module.exports = {
  db,
  insertTelemetry,
  insertMismatchEvent,
  getTelemetryHistory,
  getTelemetrySummary,
  getMismatchLogs,
  pruneOldTelemetry,
  clearAllHistory,
  getAutomationSettings,
  saveAutomationSettings,
  insertAutomationLog,
  getAutomationLogs,
  findUserByUsername,
  findUserById
};
