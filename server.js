require('dotenv').config();
const express = require('express');
const cors = require('cors');
const twilio = require('twilio');
const db = require('./db');

const app = express();
app.use(cors());
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// ─── Constantes de horario ─────────────────────────────────────
// 0=Dom, 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb
const NORMAL_HOURS = { 0: 0, 1: 9, 2: 9, 3: 9, 4: 9, 5: 9, 6: 5 };
const WEEK_NORMAL = 50;
const OVERTIME_MULTIPLIER = 2;

// ─── Helpers de cálculo ────────────────────────────────────────

function calcWeeklyReport(emp) {
  const records = db.getWeekRecords(emp.id);

  // Agrupar por día
  const byDay = {};
  records.forEach(r => {
    const d = new Date(r.timestamp);
    const key = d.toDateString();
    if (!byDay[key]) byDay[key] = { date: d, dayOfWeek: d.getDay(), ins: [], outs: [] };
    if (r.type === 'in') byDay[key].ins.push(d);
    else byDay[key].outs.push(d);
  });

  let totalHours = 0;
  let overtimeHours = 0;
  const days = [];

  Object.values(byDay).forEach(({ date, dayOfWeek, ins, outs }) => {
    if (!ins.length) return;
    const inTime = ins[0];
    const outTime = outs[0] || null;
    if (!outTime) {
      days.push({ date: date.toISOString(), inTime: inTime.toISOString(), outTime: null, worked: null, normal: NORMAL_HOURS[dayOfWeek], overtime: 0 });
      return;
    }
    const worked = (outTime - inTime) / 3600000;
    const normal = NORMAL_HOURS[dayOfWeek] || 0;
    const overtime = Math.max(0, worked - normal);
    totalHours += worked;
    overtimeHours += overtime;
    days.push({ date: date.toISOString(), inTime: inTime.toISOString(), outTime: outTime.toISOString(), worked, normal, overtime });
  });

  const hourlyRate = emp.weeklySalary / WEEK_NORMAL;
  const overtimePay = overtimeHours * hourlyRate * OVERTIME_MULTIPLIER;
  const totalPay = emp.weeklySalary + overtimePay;

  return { totalHours, overtimeHours, hourlyRate, overtimePay, totalPay, days };
}

function calcDayWorked(inTimestamp) {
  const worked = (Date.now() - new Date(inTimestamp)) / 3600000;
  const dayOfWeek = new Date(inTimestamp).getDay();
  const normal = NORMAL_HOURS[dayOfWeek] || 0;
  const overtime = Math.max(0, worked - normal);
  return { worked, overtime };
}

// ─── Formatters ────────────────────────────────────────────────

function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', timeZone: process.env.TIMEZONE || 'America/Cancun' });
}

function fmtHours(h) {
  if (h === null || h === undefined) return '-';
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return mm > 0 ? `${hh}h ${mm}m` : `${hh}h`;
}

function fmtPeso(n) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);
}

// ─── WhatsApp Webhook ──────────────────────────────────────────

app.post('/webhook', (req, res) => {
  const fromRaw = req.body.From || '';
  const body = (req.body.Body || '').trim().toLowerCase();

  const twiml = new twilio.twiml.MessagingResponse();

  const phone = fromRaw.replace(/^whatsapp:/i, '').trim();
  const emp = db.getEmployeeByPhone(phone);

  if (!emp) {
    twiml.message(
      '❌ Tu número no está registrado en el sistema.\n\n' +
      'Pide a tu administrador que te registre con tu número de WhatsApp.'
    );
    return res.type('text/xml').send(twiml.toString());
  }

  const last = db.getLastRecord(emp.id);
  const currentStatus = last?.type === 'in' ? 'in' : 'out';

  // ── Entrada ──
  if (body === 'entrada' || body === 'e') {
    if (currentStatus === 'in') {
      twiml.message(
        `⚠️ *Ya tienes una entrada activa*\n` +
        `Entraste a las ${fmtTime(last.timestamp)}\n\n` +
        `Envía *salida* cuando termines tu turno.`
      );
    } else {
      const rec = db.addRecord(emp.id, 'in');
      twiml.message(
        `✅ *Entrada registrada*\n` +
        `Hola, ${emp.name}! 👋\n` +
        `Hora de entrada: *${fmtTime(rec.timestamp)}*\n\n` +
        `Envía *salida* cuando termines tu turno.\n` +
        `Envía *reporte* para ver tu semana.`
      );
    }
  }

  // ── Salida ──
  else if (body === 'salida' || body === 's') {
    if (currentStatus === 'out') {
      twiml.message(
        `⚠️ *No tienes una entrada activa*\n\n` +
        `Envía *entrada* cuando llegues a trabajar.`
      );
    } else {
      const rec = db.addRecord(emp.id, 'out');
      const { worked, overtime } = calcDayWorked(last.timestamp);
      const hourlyRate = emp.weeklySalary / WEEK_NORMAL;
      const extraPay = overtime * hourlyRate * OVERTIME_MULTIPLIER;

      let msg = `🏁 *Salida registrada*\n`;
      msg += `Hora de salida: *${fmtTime(rec.timestamp)}*\n`;
      msg += `Horas hoy: *${fmtHours(worked)}*\n`;
      if (overtime > 0) {
        msg += `⚡ Extras hoy: *${fmtHours(overtime)}* (${fmtPeso(extraPay)})\n`;
      }
      msg += `\nEnvía *reporte* para ver tu resumen semanal.`;
      twiml.message(msg);
    }
  }

  // ── Reporte semanal ──
  else if (body === 'reporte' || body === 'r') {
    const report = calcWeeklyReport(emp);
    const ws = db.getWeekStart();
    const we = new Date(ws); we.setDate(we.getDate() + 5);

    let msg = `📊 *Reporte Semanal*\n`;
    msg += `${ws.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })} – ${we.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}\n\n`;
    msg += `👤 ${emp.name}\n`;
    msg += `─────────────────\n`;
    msg += `🕐 Horas trabajadas: *${fmtHours(report.totalHours)}*\n`;
    msg += `⚡ Horas extra: *${fmtHours(report.overtimeHours)}*\n`;
    msg += `💸 Pago extras: *${fmtPeso(report.overtimePay)}*\n`;
    msg += `─────────────────\n`;
    msg += `💰 Total a cobrar: *${fmtPeso(report.totalPay)}*`;
    twiml.message(msg);
  }

  // ── Ayuda / Comando no reconocido ──
  else {
    twiml.message(
      `Hola, ${emp.name}! 👋\n\n` +
      `*Comandos disponibles:*\n` +
      `• *entrada* — Registrar llegada\n` +
      `• *salida* — Registrar salida\n` +
      `• *reporte* — Ver resumen semanal\n\n` +
      `_(También puedes usar solo la inicial: e, s, r)_`
    );
  }

  res.type('text/xml').send(twiml.toString());
});

// ─── API REST para el dashboard ────────────────────────────────

// Listar empleados
app.get('/api/employees', (req, res) => {
  res.json(db.getAllEmployees());
});

// Agregar empleado
app.post('/api/employees', (req, res) => {
  const { name, weeklySalary, phone, colorIndex } = req.body;
  if (!name || !weeklySalary) return res.status(400).json({ error: 'name y weeklySalary son requeridos' });
  const emp = db.addEmployee(name, parseFloat(weeklySalary), phone, colorIndex || 0);
  res.status(201).json(emp);
});

// Actualizar empleado (para asignar número de WhatsApp)
app.put('/api/employees/:id', (req, res) => {
  const emp = db.updateEmployee(req.params.id, req.body);
  if (!emp) return res.status(404).json({ error: 'Empleado no encontrado' });
  res.json(emp);
});

// Eliminar empleado
app.delete('/api/employees/:id', (req, res) => {
  db.deleteEmployee(req.params.id);
  res.json({ ok: true });
});

// Todos los registros
app.get('/api/records', (req, res) => {
  const { employeeId } = req.query;
  res.json(db.getAllRecords(employeeId || null));
});

// Registro manual (para el dashboard web)
app.post('/api/records', (req, res) => {
  const { employeeId, type } = req.body;
  if (!employeeId || !type) return res.status(400).json({ error: 'employeeId y type son requeridos' });
  if (!['in', 'out'].includes(type)) return res.status(400).json({ error: 'type debe ser in o out' });
  const rec = db.addRecord(employeeId, type);
  res.status(201).json(rec);
});

// Reporte semanal de todos los empleados
app.get('/api/report/weekly', (req, res) => {
  const employees = db.getAllEmployees();
  const reports = employees.map(emp => ({
    ...emp,
    ...calcWeeklyReport(emp),
  }));
  res.json(reports);
});

// Reporte semanal de un empleado
app.get('/api/report/weekly/:employeeId', (req, res) => {
  const emp = db.getEmployeeById(req.params.employeeId);
  if (!emp) return res.status(404).json({ error: 'Empleado no encontrado' });
  res.json({ ...emp, ...calcWeeklyReport(emp) });
});

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

// ─── Arrancar servidor ─────────────────────────────────────────

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Servidor corriendo en puerto ${PORT}`);
  console.log(`📱 Webhook de WhatsApp: POST /webhook`);
  console.log(`🔧 API REST: GET /api/employees`);
});
