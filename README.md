# 📱 Control de Asistencia por WhatsApp

Sistema de registro de entrada/salida vía WhatsApp con cálculo automático de horas extras.

---

## ⚙️ Horario configurado

| Día | Horas normales |
|-----|---------------|
| Lunes – Viernes | 9h (8am–6pm, 1h comida) |
| Sábado | 5h (8am–1pm) |
| **Semana total** | **50 horas** |

Hora extra = tarifa/hora × 2

---

## 🚀 Instalación local (para probar)

```bash
# 1. Instalar dependencias
npm install

# 2. Copiar variables de entorno
cp .env.example .env

# 3. Iniciar servidor
npm start
```

El servidor corre en `http://localhost:3000`

---

## 📡 Deploy en Railway (gratis)

1. Entra a **railway.app** y crea una cuenta con GitHub
2. Clic en **New Project → Deploy from GitHub repo**
3. Sube este proyecto a un repo de GitHub y conéctalo
4. Railway detecta el `package.json` y hace el deploy automático
5. Ve a **Settings → Domains** y genera una URL pública  
   Ejemplo: `https://asistencia-xxx.railway.app`

> Railway tiene plan gratuito con 500 horas/mes — más que suficiente.

---

## 📲 Configurar Twilio WhatsApp Sandbox

### Paso 1 — Crear cuenta Twilio
1. Entra a **twilio.com** y crea cuenta gratuita
2. Ve a **Messaging → Try it out → Send a WhatsApp message**

### Paso 2 — Activar el Sandbox
1. Twilio te dará un número y una frase de activación, por ejemplo:  
   `join silver-apple`
2. Cada empleado manda ese mensaje al número de Twilio **una sola vez**
3. Ya pueden usar el bot

### Paso 3 — Configurar el Webhook
1. En el panel de Twilio, ve a la sección del **WhatsApp Sandbox**
2. En el campo **"When a message comes in"** pega tu URL:  
   `https://asistencia-xxx.railway.app/webhook`
3. Método: **HTTP POST**
4. Guarda

¡Listo! Ahora los mensajes de WhatsApp llegan a tu servidor.

---

## 👥 Registrar empleados

Usa la API REST o el dashboard web para agregar empleados:

```bash
# Agregar empleado con su número de WhatsApp
curl -X POST https://tu-url.railway.app/api/employees \
  -H "Content-Type: application/json" \
  -d '{"name":"Juan García","weeklySalary":2500,"phone":"+521234567890"}'
```

El número de WhatsApp debe incluir código de país:  
- México: `+52` seguido del número a 10 dígitos  
- Ejemplo: `+5219981234567`

---

## 💬 Comandos WhatsApp para empleados

| Comando | Atajo | Acción |
|---------|-------|--------|
| `entrada` | `e` | Registrar llegada |
| `salida` | `s` | Registrar salida |
| `reporte` | `r` | Ver resumen semanal |

---

## 🔌 API REST (para el dashboard)

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/employees` | Listar empleados |
| POST | `/api/employees` | Agregar empleado |
| PUT | `/api/employees/:id` | Actualizar empleado |
| DELETE | `/api/employees/:id` | Eliminar empleado |
| GET | `/api/records` | Todos los registros |
| POST | `/api/records` | Registro manual |
| GET | `/api/report/weekly` | Reporte semanal de todos |
| GET | `/api/report/weekly/:id` | Reporte semanal de uno |
| GET | `/health` | Estado del servidor |

---

## 📁 Estructura del proyecto

```
whatsapp-asistencia/
├── server.js        # Servidor Express + webhook + API
├── db.js            # Base de datos SQLite
├── package.json     # Dependencias
├── .env.example     # Variables de entorno
└── README.md        # Esta guía
```

---

## ❓ Solución de problemas

**El empleado manda mensaje y no responde nada**  
→ Verificar que el webhook esté bien configurado en Twilio  
→ Ver logs en Railway (pestaña Deployments → View Logs)

**"Tu número no está registrado"**  
→ El número debe estar guardado en la BD con el formato `+521234567890`  
→ Asegúrate de que el empleado activó el Sandbox primero

**Los horarios se ven desfasados**  
→ Verificar `TIMEZONE=America/Cancun` en las variables de entorno de Railway
