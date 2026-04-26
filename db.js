const Database = require('better-sqlite3');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'asistencia.db');
const db = new Database(DB_PATH);

// Activar WAL para mejor rendimiento
db.pragma('journal_mode = WAL');

// Crear tablas
db.exec(`
  CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    weekly_salary REAL NOT NULL,
    phone TEXT UNIQUE,
    color_index INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS records (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('in', 'out')),
    timestamp TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
  );
`);

// ─── Empleados ────────────────────────────────────────────────

function addEmployee(name, weeklySalary, phone = null, colorIndex = 0) {
  const id = uuidv4();
  const stmt = db.prepare(`
    INSERT INTO employees (id, name, weekly_salary, phone, color_index)
    VALUES (?, ?, ?, ?, ?)
  `);
  stmt.run(id, name.trim(), weeklySalary, phone || null, colorIndex);
  return getEmployeeById(id);
}

function getAllEmployees() {
  return db.prepare('SELECT * FROM employees ORDER BY name ASC').all()
    .map(formatEmployee);
}

function getEmployeeById(id) {
  const row = db.prepare('SELECT * FROM employees WHERE id = ?').get(id);
  return row ? formatEmployee(row) : null;
}

function getEmployeeByPhone(phone) {
  // Normalizar número (quitar espacios, asegurar formato +52...)
  const normalized = normalizePhone(phone);
  const row = db.prepare('SELECT * FROM employees WHERE phone = ?').get(normalized);
  return row ? formatEmployee(row) : null;
}

function updateEmployee(id, { name, weeklySalary, phone } = {}) {
  const emp = getEmployeeById(id);
  if (!emp) return null;
  const stmt = db.prepare(`
    UPDATE employees SET
      name = COALESCE(?, name),
      weekly_salary = COALESCE(?, weekly_salary),
      phone = COALESCE(?, phone)
    WHERE id = ?
  `);
  stmt.run(name || null, weeklySalary || null, phone ? normalizePhone(phone) : null, id);
  return getEmployeeById(id);
}

function deleteEmployee(id) {
  db.prepare('DELETE FROM employees WHERE id = ?').run(id);
}

function formatEmployee(row) {
  return {
    id: row.id,
    name: row.name,
    weeklySalary: row.weekly_salary,
    phone: row.phone,
    colorIndex: row.color_index,
    createdAt: row.created_at,
  };
}

// ─── Registros ────────────────────────────────────────────────

function addRecord(employeeId, type) {
  const id = uuidv4();
  const timestamp = new Date().toISOString();
  db.prepare(`
    INSERT INTO records (id, employee_id, type, timestamp)
    VALUES (?, ?, ?, ?)
  `).run(id, employeeId, type, timestamp);
  return { id, employeeId, type, timestamp };
}

function getLastRecord(employeeId) {
  const row = db.prepare(`
    SELECT * FROM records
    WHERE employee_id = ?
    ORDER BY timestamp DESC
    LIMIT 1
  `).get(employeeId);
  return row ? formatRecord(row) : null;
}

function getAllRecords(employeeId = null) {
  if (employeeId) {
    return db.prepare('SELECT * FROM records WHERE employee_id = ? ORDER BY timestamp ASC').all(employeeId)
      .map(formatRecord);
  }
  return db.prepare('SELECT * FROM records ORDER BY timestamp ASC').all().map(formatRecord);
}

function getWeekRecords(employeeId) {
  const ws = getWeekStart();
  const we = new Date(ws); we.setDate(we.getDate() + 7);
  return db.prepare(`
    SELECT * FROM records
    WHERE employee_id = ?
      AND timestamp >= ?
      AND timestamp < ?
    ORDER BY timestamp ASC
  `).all(employeeId, ws.toISOString(), we.toISOString()).map(formatRecord);
}

function formatRecord(row) {
  return {
    id: row.id,
    employeeId: row.employee_id,
    type: row.type,
    timestamp: row.timestamp,
  };
}

// ─── Utilidades ───────────────────────────────────────────────

function getWeekStart(d = new Date()) {
  const date = new Date(d);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function normalizePhone(phone) {
  if (!phone) return null;
  // Quitar "whatsapp:" prefix si viene de Twilio
  let p = phone.replace(/^whatsapp:/i, '').trim();
  // Asegurar que inicie con +
  if (!p.startsWith('+')) p = '+' + p;
  return p;
}

module.exports = {
  addEmployee,
  getAllEmployees,
  getEmployeeById,
  getEmployeeByPhone,
  updateEmployee,
  deleteEmployee,
  addRecord,
  getLastRecord,
  getAllRecords,
  getWeekRecords,
  getWeekStart,
  normalizePhone,
};
