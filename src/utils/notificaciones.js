import { getMessagingInstance, db } from "../firebase";
import { getToken, onMessage } from "firebase/messaging";
import { doc, setDoc, arrayUnion } from "firebase/firestore";

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY;

let escuchandoForeground = false;

// "default" (sin decidir) | "granted" | "denied" | "no-soportado"
export const estadoNotificaciones = () => {
  if (typeof window === "undefined") return "no-soportado";
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return "no-soportado";
  return Notification.permission;
};

// Registra el service worker pasándole la config de Firebase por la URL
// (el SW arranca solo cuando llega un push, así que no puede esperar mensajes).
const registrarServiceWorker = async () => {
  const params = new URLSearchParams({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "",
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
    appId: import.meta.env.VITE_FIREBASE_APP_ID || "",
  });
  const registration = await navigator.serviceWorker.register(
    `/firebase-messaging-sw.js?${params.toString()}`,
    { scope: "/" }
  );

  // Esperar a que el SW esté activo antes de pedir el token
  const sw = registration.installing || registration.waiting || registration.active;
  if (sw && sw.state !== "activated") {
    await new Promise((resolve) => {
      const onChange = () => {
        if (sw.state === "activated") {
          sw.removeEventListener("statechange", onChange);
          resolve();
        }
      };
      sw.addEventListener("statechange", onChange);
      onChange();
    });
  }
  return registration;
};

// Registra este dispositivo para recibir push y guarda el token en empleados/{uid}.fcmTokens.
// - Sin permiso previo solo pide el permiso si pedirPermiso es true
//   (en el celular tiene que ser desde un botón).
// - Devuelve { ok, estado, error? } para poder mostrar el resultado en pantalla.
export const suscribirNotificaciones = async (uid, { pedirPermiso = false } = {}) => {
  try {
    const estado = estadoNotificaciones();
    if (estado === "no-soportado") {
      return { ok: false, estado, error: "Este navegador no soporta notificaciones push." };
    }

    let permiso = Notification.permission;
    if (permiso === "default" && pedirPermiso) {
      permiso = await Notification.requestPermission();
    }
    if (permiso !== "granted") return { ok: false, estado: permiso };

    const registration = await registrarServiceWorker();
    const messaging = await getMessagingInstance();
    if (!messaging) {
      return { ok: false, estado: "no-soportado", error: "Este navegador no soporta Firebase Messaging." };
    }

    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration,
    });
    if (!token) return { ok: false, estado: permiso, error: "No se pudo obtener el token del dispositivo." };

    await setDoc(doc(db, "empleados", uid), { fcmTokens: arrayUnion(token) }, { merge: true });

    // Con la app abierta FCM no muestra nada solo: la mostramos nosotros.
    // (En Android no se puede usar `new Notification(...)`: hay que usar el service worker.)
    if (!escuchandoForeground) {
      escuchandoForeground = true;
      onMessage(messaging, async (payload) => {
        const { title, body } = payload.notification || {};
        if (!title) return;
        const reg = await navigator.serviceWorker.getRegistration("/");
        if (reg) reg.showNotification(title, { body, icon: "/favicon.svg", badge: "/favicon.svg" });
      });
    }

    return { ok: true, estado: "granted" };
  } catch (error) {
    console.error("Error al suscribir notificaciones:", error);
    return { ok: false, estado: estadoNotificaciones(), error: error?.message || String(error) };
  }
};