// Service worker de notificaciones push (FCM) de solAPPe.
// La config llega como parámetros de la URL con la que se registra el SW
// (ver src/utils/notificaciones.js). Se inicializa al ARRANCAR el SW: así la
// notificación llega también con la app cerrada, cuando el SW se reinicia solo.

// Al tocar la notificación, abrir o enfocar la app.
// (Se registra ANTES de inicializar FCM para que corra siempre.)
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((lista) => {
      for (const c of lista) {
        if ("focus" in c) return c.focus();
      }
      return clients.openWindow("/");
    })
  );
});

importScripts("https://www.gstatic.com/firebasejs/12.0.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/12.0.0/firebase-messaging-compat.js");

const params = new URL(self.location.href).searchParams;

firebase.initializeApp({
  apiKey: params.get("apiKey"),
  authDomain: params.get("authDomain"),
  projectId: params.get("projectId"),
  storageBucket: params.get("storageBucket"),
  messagingSenderId: params.get("messagingSenderId"),
  appId: params.get("appId"),
});

// Con esto FCM muestra solo las notificaciones que llegan con la app cerrada
// o en segundo plano (mensajes con payload "notification", como los de las functions).
firebase.messaging();