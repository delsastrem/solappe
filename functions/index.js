const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
const db = getFirestore();
const messaging = getMessaging();

// ─────────────────────────────────────────────
// HELPER: obtener tokens FCM de un usuario
// ─────────────────────────────────────────────
async function getTokensDeUsuario(uid) {
  const snap = await db.collection("empleados").doc(uid).get();
  if (!snap.exists) return [];
  return snap.data().fcmTokens || [];
}

// ─────────────────────────────────────────────
// HELPER: enviar notificacion a un usuario
// ─────────────────────────────────────────────
// Devuelve "ok" (al menos un dispositivo recibió el envío), "sin-token"
// (la persona no activó notificaciones) o "fallo" (todos los envíos fallaron).
async function notificarUsuario(uid, title, body) {
  const tokens = await getTokensDeUsuario(uid);
  if (!tokens.length) return "sin-token";

  const mensajes = tokens.map((token) => ({
    token,
    notification: { title, body },
    webpush: {
      notification: {
        icon: "https://solappe.vercel.app/icons/icon-192.png",
        badge: "https://solappe.vercel.app/favicon.svg",
      },
    },
  }));

  const resultados = await messaging.sendEach(mensajes);

  // Limpiar tokens inválidos de Firestore (y dejar el motivo en el log)
  const tokensInvalidos = [];
  resultados.responses.forEach((res, i) => {
    if (!res.success) {
      tokensInvalidos.push(tokens[i]);
      console.warn(`Push fallido para ${uid}: ${res.error?.code || "?"} - ${res.error?.message || ""}`);
    }
  });
  if (tokensInvalidos.length) {
    const tokensValidos = tokens.filter((t) => !tokensInvalidos.includes(t));
    await db.collection("empleados").doc(uid).update({ fcmTokens: tokensValidos });
  }

  return resultados.successCount > 0 ? "ok" : "fallo";
}

// ─────────────────────────────────────────────
// FUNCIÓN 1: Notificar cuando se genera distribución
// Se dispara cuando se crea un doc en "asignaciones"
// ─────────────────────────────────────────────
exports.notificarDistribucion = onDocumentCreated(
  "asignaciones/{asigId}",
  async (event) => {
    const data = event.data.data();
    const { empleadoId, mes, anio, quincena } = data;

    const nombreMes = new Date(anio, mes - 1, 1).toLocaleString("es-AR", {
      month: "long",
    });

    await notificarUsuario(
      empleadoId,
      "📅 Distribución publicada",
      `Ya podés ver tu turno de ${nombreMes} (Q${quincena}) en solAPPe`
    );
  }
);

// ─────────────────────────────────────────────
// FUNCIÓN 2: Notificar solicitud de cambio recibida
// Se dispara cuando se crea un doc en "solicitudesCambio"
// ─────────────────────────────────────────────
exports.notificarSolicitudCambio = onDocumentCreated(
  "solicitudesCambio/{solicitudId}",
  async (event) => {
    const data = event.data.data();
    const { receptorId, solicitanteId } = data;

    // Obtener nombre del solicitante
    const snapSol = await db.collection("empleados").doc(solicitanteId).get();
    const solicitante = snapSol.exists
      ? `${snapSol.data().apellido}, ${snapSol.data().nombre}`
      : "Un compañero";

    await notificarUsuario(
      receptorId,
      "🔄 Solicitud de cambio",
      `${solicitante} te pidió un cambio de día`
    );
  }
);

// ─────────────────────────────────────────────
// FUNCIÓN 3: Recordatorio nocturno (corre a las 20hs ARG = 23hs UTC)
// Avisa a empleados y admins sobre solapés del día siguiente
// ─────────────────────────────────────────────
exports.recordatorioSolape = onSchedule("0 23 * * *", async () => {
  const ahora = new Date();
  // Día siguiente en ARG (UTC-3)
  const manana = new Date(ahora.getTime() + 1000 * 60 * 60 * 24);
  const anio = manana.getUTCFullYear();
  const mes = manana.getUTCMonth() + 1;
  const dia = manana.getUTCDate();
  const fechaKey = `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

  // Buscar asignaciones que incluyan el día de mañana
  const snap = await db.collection("asignaciones").get();

  const notificados = new Set();

  for (const docSnap of snap.docs) {
    const data = docSnap.data();
    const { empleadoId, dias } = data;

    if (!dias || notificados.has(empleadoId)) continue;

    const diaEncontrado = dias.find((d) => {
      const fecha = d.fecha?.toDate?.() || new Date(d.fecha);
      const f = fecha.toISOString().split("T")[0];
      return f === fechaKey;
    });

    if (diaEncontrado) {
      notificados.add(empleadoId);
      const turno = diaEncontrado.label || diaEncontrado.turno;
      await notificarUsuario(
     empleadoId,
      "⏰ Recordatorio de solape",
     turno.toLowerCase().includes("noche")
     ? `Hoy estás de solape, entrás 22hs!`
     : `Mañana tenés Solape de ${turno} — no te olvides!!`
      );
    }
  }

  // Notificar a todos los admins sobre los solapés de mañana
  const snapAdmins = await db
    .collection("empleados")
    .where("esAdmin", "==", true)
    .get();

  const empleadosManana = [...notificados];
  if (!empleadosManana.length) return;

  // Armar lista de nombres para el admin
  const nombres = [];
  for (const uid of empleadosManana) {
    const s = await db.collection("empleados").doc(uid).get();
    if (s.exists) {
      nombres.push(`${s.data().apellido}, ${s.data().nombre}`);
    }
  }

  for (const adminDoc of snapAdmins.docs) {
    await notificarUsuario(
      adminDoc.id,
      "✅ Solapés de mañana",
      `${nombres.length} empleado${nombres.length > 1 ? "s" : ""} trabajan mañana: ${nombres.join(" / ")}`
    );
  }
});// ─────────────────────────────────────────────────────────────────────────────
// FUNCIÓN 4: Notificar aviso broadcast a todos los usuarios
// Se dispara cuando se crea un doc en "notificaciones"
// ─────────────────────────────────────────────────────────────────────────────
exports.notificarAvisoBroadcast = onDocumentCreated(
  "notificaciones/{notifId}",
  async (event) => {
    const data = event.data?.data();
    if (!data) return;

    const { mensaje, titulo, destinatarios } = data;
    const aTodos = !Array.isArray(destinatarios) || destinatarios.length === 0;

    // Destinatarios: los elegidos, o todos los empleados
    let uids;
    if (aTodos) {
      const snapEmpleados = await db.collection("empleados").get();
      uids = snapEmpleados.docs.map((d) => d.id);
    } else {
      uids = destinatarios;
    }

    const tituloFinal = titulo || (aTodos ? "📢 Aviso de solAPPe" : "📩 Mensaje de solAPPe");

    // Enviar y guardar el resultado de cada persona (el panel de admin lo muestra como acuse)
    const envio = {};
    await Promise.all(
      uids.map(async (uid) => {
        try {
          envio[uid] = await notificarUsuario(uid, tituloFinal, mensaje);
        } catch (err) {
          console.error(`Error enviando a ${uid}:`, err);
          envio[uid] = "fallo";
        }
      })
    );

    const valores = Object.values(envio);
    const resumen = {
      total: valores.length,
      ok: valores.filter((v) => v === "ok").length,
      sinToken: valores.filter((v) => v === "sin-token").length,
      fallo: valores.filter((v) => v === "fallo").length,
    };

    await event.data.ref.update({ envio, envioResumen: resumen });
    console.log(`Aviso enviado: ${JSON.stringify(resumen)}`);
  }
);
