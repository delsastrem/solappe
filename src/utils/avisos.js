import { db } from "../firebase";
import {
  collection,
  addDoc,
  updateDoc,
  doc,
  arrayUnion,
  query,
  orderBy,
  onSnapshot,
} from "firebase/firestore";

// Envía un aviso.
// - destinatarios: lista de uids. Si viene vacía o no viene, va a TODOS.
// - titulo: opcional (si no viene, el servidor pone uno por defecto).
// El servidor (functions/index.js) manda el push y completa el campo "envio"
// con el resultado de cada persona (ok / sin-token / fallo).
export const enviarAviso = async (mensaje, adminUid, { titulo = "", destinatarios = [] } = {}) => {
  const data = {
    mensaje,
    creadoPor: adminUid,
    creadoEn: new Date().toISOString(),
    leidoPor: [],
  };
  if (titulo && titulo.trim()) data.titulo = titulo.trim();
  if (destinatarios.length > 0) data.destinatarios = destinatarios;
  await addDoc(collection(db, "notificaciones"), data);
};

// ¿Este aviso es para este usuario? (sin destinatarios = para todos)
export const esParaUsuario = (aviso, uid) =>
  !Array.isArray(aviso.destinatarios) ||
  aviso.destinatarios.length === 0 ||
  aviso.destinatarios.includes(uid);

export const marcarLeido = async (notifId, uid) => {
  await updateDoc(doc(db, "notificaciones", notifId), {
    leidoPor: arrayUnion(uid),
  });
};

// Devuelve TODOS los avisos (el panel de admin necesita verlos todos para
// mostrar los acuses). Quien muestre la campanita filtra con esParaUsuario.
export const suscribirAvisos = (uid, callback) => {
  const q = query(collection(db, "notificaciones"), orderBy("creadoEn", "desc"));
  return onSnapshot(q, (snap) => {
    const todas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(todas);
  });
};
