import { useState, useEffect, useRef } from "react";
import { signOut, updatePassword, reauthenticateWithCredential, EmailAuthProvider } from "firebase/auth";
import { auth, db, authSecundaria } from "../firebase";
import {
  collection, getDocs, deleteDoc, doc, setDoc, getDoc, updateDoc
} from "firebase/firestore";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { distribuir, distribuirAmbasQuincenas, getTurnoParaDia } from "../utils/distribucion";
import Calendario from "./Calendario";
import { enviarAviso, marcarLeido, suscribirAvisos, esParaUsuario } from "../utils/avisos";
import { suscribirNotificaciones, estadoNotificaciones } from "../utils/notificaciones";
import { guardarCoordinador, quitarCoordinador, getCoordinadoresMes, getResumenCoordinadores } from "../utils/coordinadores";

const ESPECIALIDADES = ["MONTAJE", "AVIONICA", "MOTORES", "RADIO", "SCO"];

// Fecha local en formato "YYYY-MM-DD" (el que usa <input type="date">)
const fechaAString = (f) =>
  `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
const stringAFecha = (str) => {
  const [a, m, d] = str.split("-").map(Number);
  return new Date(a, m - 1, d);
};

export default function Admin() {
  const [empleados, setEmpleados] = useState([]);
  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [especialidadNuevo, setEspecialidadNuevo] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [loading, setLoading] = useState(false);
  const [inscripcionAbierta, setInscripcionAbierta] = useState(false);
  const [inscripciones, setInscripciones] = useState([]);
  const [empSeleccionado, setEmpSeleccionado] = useState("");
  const [prefSeleccionada, setPrefSeleccionada] = useState("");
  const [mensajeInsc, setMensajeInsc] = useState("");
  const [seccion, setSeccion] = useState("empleados");
  const [distribuyendo, setDistribuyendo] = useState(false);
  const [mensajeDistribucion, setMensajeDistribucion] = useState("");
  // Excepción de distribución: días del mes que no se reparten (ej: "1")
  const [excluirTxt, setExcluirTxt] = useState("");
  const [leyendaExcluir, setLeyendaExcluir] = useState("");
  const [mobile, setMobile] = useState(window.innerWidth < 640);
  const [passActual, setPassActual] = useState("");
  const [passNueva, setPassNueva] = useState("");
  const [passConfirm, setPassConfirm] = useState("");
  const [mensajePass, setMensajePass] = useState("");
  const [loadingPass, setLoadingPass] = useState(false);
  const [empleadoActual, setEmpleadoActual] = useState(null);
  const [resumenMeses, setResumenMeses] = useState([]);
  const [mesResumenSeleccionado, setMesResumenSeleccionado] = useState(null);
  const [solicitudesPendientes, setSolicitudesPendientes] = useState([]);
  // Pendientes de OTROS empleados (el admin puede resolverlas en su nombre)
  const [solicitudesOtros, setSolicitudesOtros] = useState([]);
  const [cesionesOtras, setCesionesOtras] = useState([]); // cesiones pendientes de cualquier empleado
  const [procesandoCesion, setProcesandoCesion] = useState(null);
  // Cambios agrupados por mes
  const [cambiosPorMes, setCambiosPorMes] = useState([]);
  const [mesCambioSeleccionado, setMesCambioSeleccionado] = useState(null);
  const [visiblesPorMes, setVisiblesPorMes] = useState({});
  const [procesando, setProcesando] = useState(null);
  const [asignacionesTodas, setAsignacionesTodas] = useState([]);
  const [asistencias, setAsistencias] = useState({});
  const [reemplazante, setReemplazante] = useState({});
  const [fechaAsistencia, setFechaAsistencia] = useState(""); // "YYYY-MM-DD"
  const [ratios, setRatios] = useState({});
  const [ratioPropio, setRatioPropio] = useState(null);
  const [editandoEsp, setEditandoEsp] = useState(null);

  // Emparejamiento de compañeros preferidos
  const [editandoCompanero, setEditandoCompanero] = useState(null); // inscripcionId que está siendo editado
  const [companeroAdminSel, setCompaneroAdminSel] = useState(""); // uid elegido por el admin
  const [guardandoCompanero, setGuardandoCompanero] = useState(false);

  // Coordinadores
  const [coordMes, setCoordMes] = useState(new Date().getMonth() + 1);
  const [coordAnio, setCoordAnio] = useState(new Date().getFullYear());
  const [coordinadoresMes, setCoordinadoresMes] = useState({});
  const [resumenCoord, setResumenCoord] = useState({});
  const [tipoCoord, setTipoCoord] = useState("admin");
  const [adminCoordSel, setAdminCoordSel] = useState("");
  const [espCoordSel, setEspCoordSel] = useState("MONTAJE");
  const [diaCoordSel, setDiaCoordSel] = useState("");
  const [guardandoCoord, setGuardandoCoord] = useState(false);
  const [mensajeCoord, setMensajeCoord] = useState("");
  const [coordinadoresAsistencia, setCoordinadoresAsistencia] = useState({});

  // Notificaciones
  const [notificaciones, setNotificaciones] = useState([]);
  const [campanaAbierta, setCampanaAbierta] = useState(false);
  const [textoAviso, setTextoAviso] = useState("");
  const [enviandoAviso, setEnviandoAviso] = useState(false);
  const [mensajeAviso, setMensajeAviso] = useState("");
  const [tituloAviso, setTituloAviso] = useState("");
  const [destinoAviso, setDestinoAviso] = useState("todos"); // "todos" | "elegir"
  const [elegidos, setElegidos] = useState([]);
  const [filtroDestino, setFiltroDestino] = useState("");
  const [avisoAbierto, setAvisoAbierto] = useState(null);
  const campanaRef = useRef(null);

  // Notificaciones push de este dispositivo
  const [permisoNotif, setPermisoNotif] = useState(estadoNotificaciones());
  const [activandoNotif, setActivandoNotif] = useState(false);
  const [mensajeNotif, setMensajeNotif] = useState("");

  const user = auth.currentUser;
  const ahora = new Date();
  const mes = ahora.getMonth() + 1;
  const anio = ahora.getFullYear();
  const mesProximo = mes === 12 ? 1 : mes + 1;
  const anioProximo = mes === 12 ? anio + 1 : anio;
  const nombreMes = new Date(anioProximo, mesProximo - 1, 1)
    .toLocaleString("es-AR", { month: "long" });

  // Avisos dirigidos a este admin (la campanita); la lista de "enviados" usa todos
  const misAvisos = notificaciones.filter(n => esParaUsuario(n, user?.uid));
  const noLeidas = misAvisos.filter(n => !n.leidoPor?.includes(user?.uid));

  // Si el permiso ya estaba dado, registrar/renovar el token de este dispositivo en silencio
  useEffect(() => {
    if (user && estadoNotificaciones() === "granted") suscribirNotificaciones(user.uid);
  }, []);

  const activarNotificaciones = async () => {
    if (!user) return;
    setActivandoNotif(true);
    setMensajeNotif("");
    const r = await suscribirNotificaciones(user.uid, { pedirPermiso: true });
    setPermisoNotif(estadoNotificaciones());
    if (r.ok) setMensajeNotif("✓ Notificaciones activadas en este dispositivo");
    else if (r.estado === "denied") setMensajeNotif("Las notificaciones están bloqueadas para esta app.");
    else setMensajeNotif(`No se pudieron activar${r.error ? `: ${r.error}` : "."}`);
    setActivandoNotif(false);
  };

  useEffect(() => {
    const handleResize = () => setMobile(window.innerWidth < 640);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (campanaRef.current && !campanaRef.current.contains(e.target)) {
        setCampanaAbierta(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    cargarEmpleados();
    cargarEstadoInscripcion();
    cargarInscripciones();
    cargarEmpleadoActual();
    cargarSolicitudes();
    if (user) {
      const unsub = suscribirAvisos(user.uid, setNotificaciones);
      return () => unsub();
    }
  }, []);

  useEffect(() => {
    if (seccion === "resumen") cargarResumen();
    if (seccion === "cambios") cargarCambios();
    if (seccion === "asistencia") cargarAsistencia();
    if (seccion === "empleados") cargarRatios();
    if (seccion === "cuenta") cargarRatioPropio();
  }, [seccion, empleados]);

  const cargarEmpleadoActual = async () => {
    if (!user) return;
    const snap = await getDoc(doc(db, "empleados", user.uid));
    if (snap.exists()) setEmpleadoActual(snap.data());
  };

  const cargarEmpleados = async () => {
    const snap = await getDocs(collection(db, "empleados"));
    const lista = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    lista.sort((a, b) => a.apellido.localeCompare(b.apellido));
    setEmpleados(lista);
  };

  const cargarRatios = async () => {
    const snapAsig = await getDocs(collection(db, "asignaciones"));
    const asignados = {};
    snapAsig.docs.forEach(d => {
      const data = d.data();
      if (!asignados[data.empleadoId]) asignados[data.empleadoId] = 0;
      asignados[data.empleadoId] += data.dias.length;
    });
    const snapAsis = await getDocs(collection(db, "asistencias"));
    const confirmados = {};
    snapAsis.docs.forEach(d => {
      const data = d.data();
      if (data.confirmado) {
        if (!confirmados[data.empleadoId]) confirmados[data.empleadoId] = 0;
        confirmados[data.empleadoId]++;
      }
    });
    const mapa = {};
    empleados.forEach(e => {
      mapa[e.id] = {
        asignados: asignados[e.id] || 0,
        confirmados: confirmados[e.id] || 0,
      };
    });
    setRatios(mapa);
  };

  const cargarRatioPropio = async () => {
    if (!user) return;
    const snapAsig = await getDocs(collection(db, "asignaciones"));
    let asignados = 0;
    snapAsig.docs.forEach(d => {
      const data = d.data();
      if (data.empleadoId === user.uid) asignados += data.dias.length;
    });
    const snapAsis = await getDocs(collection(db, "asistencias"));
    let confirmados = 0;
    snapAsis.docs.forEach(d => {
      const data = d.data();
      if (data.empleadoId === user.uid && data.confirmado) confirmados++;
    });
    setRatioPropio({ asignados, confirmados });
  };

  const cargarEstadoInscripcion = async () => {
    const snap = await getDoc(doc(db, "config", "inscripcion"));
    if (snap.exists()) setInscripcionAbierta(snap.data().abierta === true);
  };

  const cargarInscripciones = async () => {
    const snap = await getDocs(collection(db, "inscripciones"));
    const lista = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(i => i.mes === mesProximo && i.anio === anioProximo);
    setInscripciones(lista);
  };

  const cargarSolicitudes = async () => {
    if (!user) return;
    const snap = await getDocs(collection(db, "solicitudesCambio"));
    const todas = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    setSolicitudesPendientes(todas.filter(s => s.receptorId === user.uid && s.estado === "pendiente"));
    setSolicitudesOtros(
      todas
        .filter(s => s.receptorId !== user.uid && s.estado === "pendiente")
        .sort((a, b) => new Date(a.creadoEn) - new Date(b.creadoEn)) // las más viejas primero
    );
    // Cesiones pendientes (el admin puede resolverlas por el receptor)
    const snapCes = await getDocs(collection(db, "cesiones"));
    setCesionesOtras(
      snapCes.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(c => c.estado === "pendiente")
        .sort((x, y) => new Date(x.creadoEn) - new Date(y.creadoEn))
    );
  };

  // Aprobar/rechazar una cesión en nombre del receptor (mismo efecto que si la aceptara él)
  const responderCesionAdmin = async (cesion, aceptar) => {
    const ced = mapaEmpleados[cesion.cedorId];
    const rec = mapaEmpleados[cesion.receptorId];
    const nCed = ced ? `${ced.apellido}, ${ced.nombre}` : "el cedente";
    const nRec = rec ? `${rec.apellido}, ${rec.nombre}` : "el receptor";
    const txt = aceptar
      ? `¿Aprobar por ${nRec} la cesión del día ${cesion.diaLabel} (${cesion.diaTurno}) de ${nCed}?\nEl día pasa a nombre de ${nRec}.`
      : `¿Rechazar por ${nRec} la cesión del día ${cesion.diaLabel} de ${nCed}?`;
    if (!window.confirm(txt)) return;
    setProcesandoCesion(cesion.id);
    try {
      if (aceptar) {
        const cedorSnap = await getDoc(doc(db, "asignaciones", cesion.asigId));
        if (!cedorSnap.exists()) throw new Error("No se encontró la asignación del cedente. No se hizo ningún cambio.");
        const diasCedor = cedorSnap.data().dias;
        const diaATransferir = diasCedor.find(d => d.label === cesion.diaLabel && d.turno === cesion.diaTurno);
        if (!diaATransferir) throw new Error("El cedente ya no tiene ese día asignado. No se hizo ningún cambio.");

        const mesNum = new Date(cesion.diaFecha).getMonth() + 1;
        const anioNum = new Date(cesion.diaFecha).getFullYear();
        const quincenaNum = new Date(cesion.diaFecha).getDate() <= 15 ? 1 : 2;
        const receptorAsigId = `${cesion.receptorId}_${anioNum}-${mesNum}_q${quincenaNum}`;
        const receptorSnap = await getDoc(doc(db, "asignaciones", receptorAsigId));

        // Primero lo del receptor y recién después sacar del cedente (si algo falla no se pierde el día)
        if (receptorSnap.exists()) {
          await updateDoc(doc(db, "asignaciones", receptorAsigId), { dias: [...receptorSnap.data().dias, diaATransferir] });
        } else {
          await setDoc(doc(db, "asignaciones", receptorAsigId), {
            empleadoId: cesion.receptorId, mes: mesNum, anio: anioNum, quincena: quincenaNum,
            dias: [diaATransferir],
          });
        }
        await updateDoc(doc(db, "asignaciones", cesion.asigId), {
          dias: diasCedor.filter(d => !(d.label === cesion.diaLabel && d.turno === cesion.diaTurno)),
        });
      }
      await updateDoc(doc(db, "cesiones", cesion.id), {
        estado: aceptar ? "aceptada" : "rechazada",
        respondidoEn: new Date().toISOString(),
        resueltoPorAdminId: user.uid,
      });
      await cargarSolicitudes();
    } catch (err) {
      alert("Error: " + err.message);
    }
    setProcesandoCesion(null);
  };

  // Cargar historial agrupado por mes
  const cargarCambios = async () => {
    const snap = await getDocs(collection(db, "solicitudesCambio"));
    const todas = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(s => s.estado !== "pendiente")
      .sort((a, b) => new Date(b.respondidoEn) - new Date(a.respondidoEn));

    // Agrupar por mes/año usando respondidoEn
    const porMes = {};
    todas.forEach(s => {
      const a = s.anioOrigen || new Date(s.respondidoEn).getFullYear();
      const m = s.mesOrigen || (new Date(s.respondidoEn).getMonth() + 1);
      const key = `${a}-${m}`;
      if (!porMes[key]) {
        const label = new Date(a, m - 1, 1).toLocaleString("es-AR", { month: "long", year: "numeric" });
        porMes[key] = { key, label, anio: a, mes: m, items: [] };
      }
      porMes[key].items.push(s);
    });

    const meses = Object.values(porMes).sort((a, b) => {
      if (a.anio !== b.anio) return b.anio - a.anio;
      return b.mes - a.mes;
    });

    setCambiosPorMes(meses);

    // Seleccionar el mes más reciente por defecto
    if (meses.length > 0) {
      setMesCambioSeleccionado(prev => prev || meses[0].key);
    }

    // Inicializar visibles en 5 por mes
    const init = {};
    meses.forEach(m => { init[m.key] = 5; });
    setVisiblesPorMes(init);
  };

  const cargarResumen = async () => {
    const snapAsig = await getDocs(collection(db, "asignaciones"));
    const snapAsis = await getDocs(collection(db, "asistencias"));
    const mapaEmp = {};
    empleados.forEach(e => { mapaEmp[e.id] = e; });

    const asistenciasMap = {};
    snapAsis.docs.forEach(d => {
      const data = d.data();
      if (data.confirmado && !data.esReemplazante) {
        if (!asistenciasMap[data.empleadoId]) asistenciasMap[data.empleadoId] = new Set();
        asistenciasMap[data.empleadoId].add(data.diaKey);
      }
    });

    const porMes = {};
    snapAsig.docs.forEach(d => {
      const data = d.data();
      const key = `${data.anio}-${data.mes}`;
      if (!porMes[key]) porMes[key] = { anio: data.anio, mes: data.mes, docs: [] };
      porMes[key].docs.push(data);
    });

    const meses = Object.values(porMes).sort((a, b) => {
      if (a.anio !== b.anio) return b.anio - a.anio;
      return b.mes - a.mes;
    });

    const resultado = meses.map(({ anio: a, mes: m, docs }) => {
      const nombreMesLabel = new Date(a, m - 1, 1)
        .toLocaleString("es-AR", { month: "long", year: "numeric" });

      const mapear = (quincena) => {
        return docs
          .filter(d => d.quincena === quincena)
          .map(d => {
            const emp = mapaEmp[d.empleadoId];
            const diasOriginales = d.dias.length;
            const confirmados = d.dias.filter(dia => {
              const fechaDia = new Date(dia.fecha);
              const diaNum = fechaDia.getDate();
              const mesNum = fechaDia.getMonth() + 1;
              const anioNum = fechaDia.getFullYear();
              const diaKey = `${anioNum}-${mesNum}-${diaNum}`;
              return asistenciasMap[d.empleadoId]?.has(diaKey);
            }).length;
            const mesYaPaso = a < anio || (a === anio && m < mes);
            return {
              nombre: emp ? `${emp.apellido}, ${emp.nombre}` : d.empleadoId,
              dias: diasOriginales,
              confirmados: mesYaPaso ? confirmados : null,
              detalle: d.dias,
              empleadoId: d.empleadoId,
            };
          })
          .sort((a, b) => a.nombre.localeCompare(b.nombre));
      };

      return {
        key: `${a}-${m}`,
        label: nombreMesLabel,
        anio: a,
        mes: m,
        esFuturo: a > anio || (a === anio && m > mes),
        q1: mapear(1),
        q2: mapear(2),
      };
    });

    setResumenMeses(resultado);
    if (resultado.length > 0 && !mesResumenSeleccionado) {
      setMesResumenSeleccionado(resultado[0].key);
    }
  };

  // Lee asignaciones y asistencias UNA sola vez; los días se calculan en memoria
  const cargarAsistencia = async () => {
    const snapAsig = await getDocs(collection(db, "asignaciones"));
    setAsignacionesTodas(snapAsig.docs.map(d => d.data()));
    const snapAsis = await getDocs(collection(db, "asistencias"));
    const mapaAsis = {};
    snapAsis.docs.forEach(d => { mapaAsis[d.id] = d.data(); });
    setAsistencias(mapaAsis);
    setFechaAsistencia(prev => prev || fechaAString(new Date()));
  };

  const moverFechaAsistencia = (delta) => {
    if (!fechaAsistencia) return;
    const f = stringAFecha(fechaAsistencia);
    f.setDate(f.getDate() + delta);
    if (f > new Date()) return; // no se confirma asistencia de días futuros
    setFechaAsistencia(fechaAString(f));
  };

  const toggleConfirmado = async (diaKey, empleadoId) => {
    const docId = `${diaKey}_${empleadoId}`;
    const actual = asistencias[docId];
    if (actual?.confirmado) {
      await deleteDoc(doc(db, "asistencias", docId));
      setAsistencias(prev => { const n = { ...prev }; delete n[docId]; return n; });
    } else {
      const data = { diaKey, empleadoId, confirmado: true, esReemplazante: false, creadoEn: new Date().toISOString() };
      await setDoc(doc(db, "asistencias", docId), data);
      setAsistencias(prev => ({ ...prev, [docId]: data }));
    }
  };

  const agregarReemplazante = async (diaKey, empId, turno) => {
    if (!empId) return;
    const docId = `${diaKey}_${empId}_reemplazo`;
    const data = { diaKey, empleadoId: empId, confirmado: true, esReemplazante: true, turno, creadoEn: new Date().toISOString() };
    await setDoc(doc(db, "asistencias", docId), data);
    setAsistencias(prev => ({ ...prev, [docId]: data }));
    setReemplazante(prev => ({ ...prev, [diaKey]: "" }));
  };

  const borrarReemplazante = async (diaKey, empId) => {
    const docId = `${diaKey}_${empId}_reemplazo`;
    await deleteDoc(doc(db, "asistencias", docId));
    setAsistencias(prev => { const n = { ...prev }; delete n[docId]; return n; });
  };

  const guardarEspecialidad = async (empId, especialidad) => {
    await setDoc(doc(db, "empleados", empId), { especialidad }, { merge: true });
    setEmpleados(prev => prev.map(e => e.id === empId ? { ...e, especialidad } : e));
    setEditandoEsp(null);
  };

  const responderSolicitud = async (solicitud, aceptar) => {
    // Si el admin responde por otra persona, pedir confirmación y dejar registro
    const enNombreDeOtro = solicitud.receptorId !== user?.uid;
    if (enNombreDeOtro) {
      const rec = mapaEmpleados[solicitud.receptorId];
      const nombreRec = rec ? `${rec.apellido}, ${rec.nombre}` : "el receptor";
      if (!confirm(`¿${aceptar ? "APROBAR" : "RECHAZAR"} este cambio en nombre de ${nombreRec}?`)) return;
    }
    setProcesando(solicitud.id);
    try {
      if (aceptar) {
        const snapAsigOrigen = await getDoc(doc(db, "asignaciones", solicitud.asigIdOrigen));
        const snapAsigDestino = await getDoc(doc(db, "asignaciones", solicitud.asigIdDestino));
        if (!snapAsigOrigen.exists() || !snapAsigDestino.exists()) {
          throw new Error("No se encontró la asignación de alguno de los dos (¿se regeneró la distribución?). No se aplicó el cambio.");
        }
        const diasOrigen = snapAsigOrigen.data().dias;
        const diasDestino = snapAsigDestino.data().dias;
        const diaAQuitar = diasOrigen.find(d => d.label === solicitud.labelOrigen && d.turno === solicitud.turnoOrigen);
        const diaADar = diasDestino.find(d => d.label === solicitud.labelDestino && d.turno === solicitud.turnoDestino);
        if (!diaAQuitar || !diaADar) {
          throw new Error("Alguno de los dos días ya no está asignado a esa persona (pudo haber cambiado desde que se pidió). No se aplicó el cambio: rechazá la solicitud y que la pidan de nuevo.");
        }
        const nuevosDiasOrigen = diasOrigen.filter(d => !(d.label === solicitud.labelOrigen && d.turno === solicitud.turnoOrigen));
        nuevosDiasOrigen.push(diaADar);
        const nuevosDiasDestino = diasDestino.filter(d => !(d.label === solicitud.labelDestino && d.turno === solicitud.turnoDestino));
        nuevosDiasDestino.push(diaAQuitar);
        await updateDoc(doc(db, "asignaciones", solicitud.asigIdOrigen), { dias: nuevosDiasOrigen });
        await updateDoc(doc(db, "asignaciones", solicitud.asigIdDestino), { dias: nuevosDiasDestino });
      }
      await updateDoc(doc(db, "solicitudesCambio", solicitud.id), {
        estado: aceptar ? "aceptado" : "rechazado",
        respondidoEn: new Date().toISOString(),
        ...(enNombreDeOtro ? { resueltoPorAdminId: user.uid } : {}),
      });
      cargarSolicitudes();
      cargarCambios();
    } catch (err) {
      alert("Error: " + err.message);
    }
    setProcesando(null);
  };

  const ejecutarDistribucion = async () => {
    // Días a excluir del reparto (opcional). Ej: "1" o "1, 2"
    const diasEnMes = new Date(anioProximo, mesProximo, 0).getDate();
    const diasExcluidos = [...new Set(
      excluirTxt.split(/[^0-9]+/).map(x => parseInt(x, 10)).filter(n => n >= 1 && n <= diasEnMes)
    )].sort((x, y) => x - y);
    if (excluirTxt.trim() && diasExcluidos.length === 0) {
      setMensajeDistribucion(`Error: "${excluirTxt}" no es un día válido de ${nombreMes}. Ej: 1`);
      return;
    }
    const textoExcl = diasExcluidos.length > 0
      ? `\n\nSe EXCLUYE del reparto el día ${diasExcluidos.join(", ")}.`
      : "";
    if (!confirm(`¿Ejecutar la distribución para ${nombreMes} ${anioProximo}?${textoExcl}`)) return;
    setDistribuyendo(true);
    setMensajeDistribucion("");
    try {
      const snapEmps = await getDocs(collection(db, "empleados"));
      const historial = {};
      const mapaEspecialidades = {};
      snapEmps.docs.forEach(d => {
        historial[d.id] = d.data().historialDescartes || 0;
        if (d.data().especialidad) mapaEspecialidades[d.id] = d.data().especialidad;
      });
      const snapInsc = await getDocs(collection(db, "inscripciones"));
      const inscriptos = snapInsc.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(i => i.mes === mesProximo && i.anio === anioProximo);
      const snapAsigTodas = await getDocs(collection(db, "asignaciones"));
      const historialAsignaciones = {};
      snapAsigTodas.docs.forEach(d => {
        const data = d.data();
        if (data.mes === mesProximo && data.anio === anioProximo) return;
        if (!historialAsignaciones[data.empleadoId]) historialAsignaciones[data.empleadoId] = 0;
        historialAsignaciones[data.empleadoId] += data.dias.length;
      });
      const borrar = snapAsigTodas.docs.filter(d => {
        const data = d.data();
        return data.mes === mesProximo && data.anio === anioProximo;
      });
      // Guardar (o limpiar) la excepción del mes para que el calendario muestre la leyenda.
      // Se hace ANTES de borrar la distribución anterior, así si falla no se pierde nada.
      await setDoc(doc(db, "config", "excepciones"), {
        [`${anioProximo}-${mesProximo}`]: diasExcluidos.map(dia => ({
          dia,
          leyenda: leyendaExcluir.trim() || "Día sin reparto de solape",
        })),
      }, { merge: true });
      for (const d of borrar) await deleteDoc(doc(db, "asignaciones", d.id));
      const { q1, q2 } = distribuirAmbasQuincenas(inscriptos, anioProximo, mesProximo, historial, mapaEspecialidades);
      const inscKey = `${anioProximo}-${mesProximo}`;
      const asignacionesQ1 = distribuir(q1.seleccionados, anioProximo, mesProximo, 1, historialAsignaciones, diasExcluidos);
      for (const [empleadoId, dias] of Object.entries(asignacionesQ1)) {
        await setDoc(doc(db, "asignaciones", `${empleadoId}_${inscKey}_q1`), {
          empleadoId, mes: mesProximo, anio: anioProximo, quincena: 1, dias,
        });
      }
      const asignacionesQ2 = distribuir(q2.seleccionados, anioProximo, mesProximo, 2, historialAsignaciones, diasExcluidos);
      for (const [empleadoId, dias] of Object.entries(asignacionesQ2)) {
        await setDoc(doc(db, "asignaciones", `${empleadoId}_${inscKey}_q2`), {
          empleadoId, mes: mesProximo, anio: anioProximo, quincena: 2, dias,
        });
      }
      for (const desc of [...q1.descartados, ...q2.descartados]) {
        const actual = historial[desc.empleadoId] || 0;
        await setDoc(doc(db, "empleados", desc.empleadoId), { historialDescartes: actual + 1 }, { merge: true });
      }
      setMensajeDistribucion("✓ Distribución generada correctamente");
    } catch (err) {
      setMensajeDistribucion("Error: " + err.message);
    }
    setDistribuyendo(false);
  };

  const toggleInscripcion = async () => {
    const nuevo = !inscripcionAbierta;
    await setDoc(doc(db, "config", "inscripcion"), { abierta: nuevo });
    setInscripcionAbierta(nuevo);
  };

  const guardarCompaneroAdmin = async (inscripcion) => {
    setGuardandoCompanero(true);
    try {
      // Guardar en la inscripción del empleado A
      await setDoc(doc(db, "inscripciones", inscripcion.id), { companeroPreferidoId: companeroAdminSel || null }, { merge: true });
      // Si eligió un compañero, también actualizar la inscripción del compañero (B apunta a A)
      if (companeroAdminSel) {
        const snapB = await getDocs(collection(db, "inscripciones"));
        const inscB = snapB.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .find(i => i.empleadoId === companeroAdminSel && i.mes === inscripcion.mes && i.anio === inscripcion.anio);
        if (inscB) {
          await setDoc(doc(db, "inscripciones", inscB.id), { companeroPreferidoId: inscripcion.empleadoId }, { merge: true });
        }
      }
      await cargarInscripciones();
      setEditandoCompanero(null);
      setCompaneroAdminSel("");
    } catch (err) {
      alert("Error al guardar: " + err.message);
    }
    setGuardandoCompanero(false);
  };

  const agregarEmpleado = async () => {
    if (!nombre || !apellido || !email || !password) {
      setMensaje("Completá todos los campos");
      return;
    }
    setLoading(true);
    setMensaje("");
    try {
      const cred = await createUserWithEmailAndPassword(authSecundaria, email, password);
      await setDoc(doc(db, "empleados", cred.user.uid), {
        nombre, apellido, email, esAdmin: false,
        historialDescartes: 0, creadoEn: new Date().toISOString(),
        especialidad: especialidadNuevo || "",
      });
      setMensaje(`✓ Empleado ${apellido}, ${nombre} creado correctamente`);
      setNombre(""); setApellido(""); setEmail(""); setPassword(""); setEspecialidadNuevo("");
      cargarEmpleados();
    } catch (err) {
      if (err.code === "auth/email-already-in-use") {
        setMensaje("Ese email ya está registrado");
      } else {
        setMensaje("Error: " + err.message);
      }
    }
    setLoading(false);
  };

  const eliminarEmpleado = async (id, nombreCompleto) => {
    if (!confirm(`¿Eliminar a ${nombreCompleto}?`)) return;
    await deleteDoc(doc(db, "empleados", id));
    cargarEmpleados();
  };

  const hacerAdmin = async (id, esAdmin) => {
    await setDoc(doc(db, "empleados", id), { esAdmin: !esAdmin }, { merge: true });
    cargarEmpleados();
  };

  const inscribirEmpleado = async () => {
    if (!empSeleccionado || !prefSeleccionada) {
      setMensajeInsc("Seleccioná empleado y preferencia");
      return;
    }
    const emp = empleados.find(e => e.id === empSeleccionado);
    if (!emp) return;
    const inscKey = `${anioProximo}-${mesProximo}`;
    await setDoc(doc(db, "inscripciones", `${emp.id}_${inscKey}`), {
      empleadoId: emp.id, nombre: emp.nombre, apellido: emp.apellido,
      preferencia: prefSeleccionada, mes: mesProximo, anio: anioProximo,
      fechaInscripcion: new Date().toISOString(),
    });
    setMensajeInsc(`✓ ${emp.apellido}, ${emp.nombre} inscripto correctamente`);
    setEmpSeleccionado(""); setPrefSeleccionada("");
    cargarInscripciones();
  };

  const borrarInscripcion = async (inscId, nombreCompleto) => {
    if (!confirm(`¿Borrar inscripción de ${nombreCompleto}?`)) return;
    await deleteDoc(doc(db, "inscripciones", inscId));
    cargarInscripciones();
  };

  const cambiarPassword = async () => {
    if (!passActual || !passNueva || !passConfirm) {
      setMensajePass("Completá todos los campos");
      return;
    }
    if (passNueva !== passConfirm) {
      setMensajePass("Las contraseñas nuevas no coinciden");
      return;
    }
    if (passNueva.length < 6) {
      setMensajePass("La contraseña nueva debe tener al menos 6 caracteres");
      return;
    }
    setLoadingPass(true);
    setMensajePass("");
    try {
      const credential = EmailAuthProvider.credential(user.email, passActual);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, passNueva);
      setMensajePass("✓ Contraseña actualizada correctamente");
      setPassActual(""); setPassNueva(""); setPassConfirm("");
    } catch (err) {
      if (err.code === "auth/wrong-password" || err.code === "auth/invalid-credential") {
        setMensajePass("La contraseña actual es incorrecta");
      } else {
        setMensajePass("Error: " + err.message);
      }
    }
    setLoadingPass(false);
  };

  const cargarCoordinadoresMes = async () => {
    const mapa = await getCoordinadoresMes(coordAnio, coordMes);
    setCoordinadoresMes(mapa);
  };

  const cargarResumenCoord = async () => {
    const conteo = await getResumenCoordinadores();
    setResumenCoord(conteo);
  };

  const cambiarMesCoord = (delta) => {
    let m = coordMes + delta;
    let a = coordAnio;
    if (m > 12) { m = 1; a++; }
    if (m < 1) { m = 12; a--; }
    setCoordMes(m);
    setCoordAnio(a);
  };

  // Recargar cuando cambia el mes del coordinador
  useEffect(() => {
    if (seccion === "coordinadores") cargarCoordinadoresMes();
  }, [coordMes, coordAnio]);
  useEffect(() => {
    if (seccion === "coordinadores") { cargarCoordinadoresMes(); cargarResumenCoord(); }
  }, [seccion]);

  // Coordinador del día: se carga el mes de la fecha elegida en Asistencia
  useEffect(() => {
    if (seccion !== "asistencia" || !fechaAsistencia) return;
    let cancelado = false;
    const [a, m] = fechaAsistencia.split("-").map(Number);
    setCoordinadoresAsistencia({});
    getCoordinadoresMes(a, m).then(mapa => { if (!cancelado) setCoordinadoresAsistencia(mapa); });
    return () => { cancelado = true; };
  }, [seccion, fechaAsistencia.slice(0, 7)]);

  const handleGuardarCoordinador = async () => {
    if (!diaCoordSel) { setMensajeCoord("Seleccioná un día"); return; }
    if (tipoCoord === "admin" && !adminCoordSel) { setMensajeCoord("Seleccioná un admin"); return; }
    // Verificar que no sea día franco
    const fechaVerif = new Date(coordAnio, coordMes - 1, parseInt(diaCoordSel));
    if (getTurnoParaDia(fechaVerif) === "franco") {
      setMensajeCoord("⚠️ Los días franco no requieren coordinador");
      return;
    }
    setGuardandoCoord(true);
    setMensajeCoord("");
    try {
      const datos = tipoCoord === "admin"
        ? { tipo: "admin", adminId: adminCoordSel }
        : { tipo: "interino", especialidad: espCoordSel };
      await guardarCoordinador(coordAnio, coordMes, parseInt(diaCoordSel), datos);
      setMensajeCoord("✓ Coordinador guardado");
      setDiaCoordSel("");
      setAdminCoordSel("");
      cargarCoordinadoresMes();
      cargarResumenCoord();
      setTimeout(() => setMensajeCoord(""), 2500);
    } catch (err) {
      setMensajeCoord("Error: " + err.message);
    }
    setGuardandoCoord(false);
  };

  const handleQuitarCoordinador = async (dia) => {
    await quitarCoordinador(coordAnio, coordMes, dia);
    cargarCoordinadoresMes();
    cargarResumenCoord();
  };

  const handleEnviarAviso = async (soloYo = false) => {
    if (!textoAviso.trim()) return;
    const destinatarios = soloYo
      ? [user.uid]
      : (destinoAviso === "elegir" ? elegidos : []);

    if (!soloYo && destinoAviso === "elegir" && destinatarios.length === 0) {
      setMensajeAviso("Elegí al menos una persona");
      return;
    }
    if (!soloYo && destinatarios.length === 0) {
      if (!window.confirm("¿Enviar este aviso a TODOS los usuarios?")) return;
    }

    setEnviandoAviso(true);
    setMensajeAviso("");
    try {
      await enviarAviso(textoAviso.trim(), user.uid, { titulo: tituloAviso, destinatarios });
      setTextoAviso("");
      setTituloAviso("");
      setMensajeAviso(
        soloYo ? "✓ Prueba enviada (solo a vos)"
          : destinatarios.length === 0 ? "✓ Aviso enviado a todos"
            : `✓ Aviso enviado a ${destinatarios.length} persona${destinatarios.length > 1 ? "s" : ""}`
      );
      setTimeout(() => setMensajeAviso(""), 4000);
    } catch (err) {
      setMensajeAviso("Error al enviar: " + err.message);
    }
    setEnviandoAviso(false);
  };

  const toggleElegido = (id) => {
    setElegidos(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  // Acuses de recibo: estado de cada destinatario de un aviso
  const destinatariosDe = (n) =>
    Array.isArray(n.destinatarios) && n.destinatarios.length > 0
      ? n.destinatarios
      : (n.envio ? Object.keys(n.envio) : empleados.map(e => e.id));

  const estadoDestinatario = (n, id) => {
    if (n.leidoPor?.includes(id)) return "leido";
    return n.envio?.[id] || "pendiente";
  };

  const TICKS = {
    leido: { t: "✓✓", c: "#34b7f1", l: "Leído" },
    ok: { t: "✓", c: "#999", l: "Push enviado, todavía sin leer" },
    "sin-token": { t: "📵", c: "#e67e22", l: "Sin push activado (lo ve al abrir la app)" },
    fallo: { t: "⚠️", c: "#e74c3c", l: "Falló el envío del push" },
    pendiente: { t: "🕓", c: "#bbb", l: "Enviando..." },
  };

  const handleAbrirCampana = async () => {
    setCampanaAbierta(prev => !prev);
    if (!campanaAbierta && user) {
      const sinLeer = misAvisos.filter(n => !n.leidoPor?.includes(user.uid));
      for (const n of sinLeer) {
        await marcarLeido(n.id, user.uid);
      }
    }
  };

  const formatFecha = (iso) => {
    const d = new Date(iso);
    return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit" }) +
      " " + d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
  };

  const labelPreferencia = (p) => {
    if (p === "q1") return "1ra quincena";
    if (p === "q2") return "2da quincena";
    if (p === "ambas") return "Ambas";
    return p;
  };

  const totalPendientesCambios = solicitudesPendientes.length + solicitudesOtros.length + cesionesOtras.length;

  const labelTab = (s) => {
    if (s === "empleados") return "👥 Empleados";
    if (s === "inscripciones") return "📋 Inscripciones";
    if (s === "calendario") return "📅 Calendario";
    if (s === "resumen") return "📊 Resumen";
    if (s === "asistencia") return "✅ Asistencia";
    if (s === "cambios") return totalPendientesCambios > 0
      ? `🔄 Cambios (${totalPendientesCambios})`
      : "🔄 Cambios";
    if (s === "coordinadores") return "⭐ Coordinadores";
    return "🔑 Mi cuenta";
  };

  const COLORES_TURNO = {
    mañana: { bg: "#fff8e1", text: "#856404" },
    tarde: { bg: "#e8f5e9", text: "#1e8449" },
    noche: { bg: "#e8eaf6", text: "#283593" },
  };

  const COLORES_ESP = {
    MONTAJE: { bg: "#fce4ec", text: "#880e4f" },
    AVIONICA: { bg: "#e8eaf6", text: "#283593" },
    MOTORES: { bg: "#fff3e0", text: "#e65100" },
    RADIO: { bg: "#e0f2f1", text: "#004d40" },
    SCO: { bg: "#f3e5f5", text: "#4a148c" },
  };

  const renderColumnaResumen = (lista, titulo, mesYaPaso) => (
    <div style={styles.resumenCol}>
      <div style={styles.resumenHeader}>
        <h3 style={styles.resumenTitulo}>{titulo}</h3>
        <span style={styles.resumenCount}>{lista.length} personas</span>
      </div>
      {lista.length === 0 ? (
        <p style={{ color: "#999", fontSize: 13, padding: 12 }}>Sin distribución generada</p>
      ) : (
        lista.map((emp, i) => (
          <div key={i} style={styles.resumenFila}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <div style={styles.resumenNombre}>{emp.nombre}</div>
              {mesYaPaso && emp.confirmados !== null && (
                <span style={{
                  fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 6,
                  background: emp.confirmados === emp.dias ? "#eafaf1"
                    : emp.confirmados === 0 ? "#fdf2f2" : "#fef9e7",
                  color: emp.confirmados === emp.dias ? "#27ae60"
                    : emp.confirmados === 0 ? "#e74c3c" : "#856404",
                }}>
                  {emp.confirmados}/{emp.dias} confirmados
                </span>
              )}
            </div>
            <div style={styles.resumenDias}>
              {emp.detalle.map((d, j) => {
                const color = COLORES_TURNO[d.turno] || { bg: "#f5f5f5", text: "#333" };
                const fechaDia = new Date(d.fecha);
                const yaOcurrio = fechaDia < ahora;
                return (
                  <span key={j} style={{
                    ...styles.resumenChip,
                    background: yaOcurrio ? "#f0f2f5" : color.bg,
                    color: yaOcurrio ? "#aaa" : color.text,
                    textDecoration: yaOcurrio ? "line-through" : "none",
                  }}>
                    {d.label} {d.turno === "mañana" ? "☀️" : d.turno === "tarde" ? "🌅" : "🌙"}
                  </span>
                );
              })}
            </div>
          </div>
        ))
      )}
    </div>
  );

  const mapaEmpleados = {};
  empleados.forEach(e => { mapaEmpleados[e.id] = e; });

  const renderSolicitudCard = (s, conBotones = false, comoAdmin = false) => {
    const solicitante = mapaEmpleados[s.solicitanteId];
    const receptor = mapaEmpleados[s.receptorId];
    return (
      <div key={s.id} style={{
        ...styles.solicitudCard,
        borderLeft: `4px solid ${s.estado === "aceptado" ? "#27ae60" : s.estado === "rechazado" ? "#e74c3c" : "#3f51b5"}`,
      }}>
        <div style={styles.solicitudInfo}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
            <p style={styles.solicitudTitulo}>
              <strong>{solicitante ? `${solicitante.apellido}, ${solicitante.nombre}` : "..."}</strong>
              {" → "}
              <strong>{receptor ? `${receptor.apellido}, ${receptor.nombre}` : "..."}</strong>
            </p>
            {comoAdmin && (
              <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: "#fef3cd", color: "#856404" }}>
                ⏳ Pendiente
              </span>
            )}
            {!conBotones && (
              <span style={{
                fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6,
                background: s.estado === "aceptado" ? "#eafaf1" : "#fdf2f2",
                color: s.estado === "aceptado" ? "#27ae60" : "#e74c3c",
              }}>
                {s.estado === "aceptado" ? "✓" : "✕"}
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: "#666" }}>
            {s.labelOrigen} ({s.turnoOrigen}) ⇄ {s.labelDestino} ({s.turnoDestino})
          </div>
          {!conBotones && s.respondidoEn && (
            <p style={{ fontSize: 11, color: "#aaa", marginTop: 4 }}>
              {new Date(s.respondidoEn).toLocaleDateString("es-AR")}
              {s.resueltoPorAdminId && (() => {
                const adm = mapaEmpleados[s.resueltoPorAdminId];
                return ` · resuelto por admin${adm ? ` (${adm.apellido})` : ""}`;
              })()}
            </p>
          )}
          {comoAdmin && s.creadoEn && (
            <p style={{ fontSize: 11, color: "#aaa", marginTop: 4 }}>
              Enviada el {new Date(s.creadoEn).toLocaleDateString("es-AR")}
            </p>
          )}
        </div>
        {conBotones && (
          <div style={styles.solicitudBotones}>
            <button style={styles.botonAceptar} onClick={() => responderSolicitud(s, true)} disabled={procesando === s.id}>
              {procesando === s.id ? "..." : "✓ Aceptar"}
            </button>
            <button style={styles.botonRechazar} onClick={() => responderSolicitud(s, false)} disabled={procesando === s.id}>
              ✕ Rechazar
            </button>
          </div>
        )}
      </div>
    );
  };

  // Día de asistencia seleccionado (calculado en memoria a partir de las asignaciones)
  let diaActual = null;
  if (fechaAsistencia) {
    const fecha = stringAFecha(fechaAsistencia);
    const diaNum = fecha.getDate();
    const mesNum = fecha.getMonth() + 1;
    const anioNum = fecha.getFullYear();
    const asignados = [];
    asignacionesTodas.forEach(data => {
      (data.dias || []).forEach(dia => {
        const fd = new Date(dia.fecha);
        if (fd.getDate() === diaNum && fd.getMonth() + 1 === mesNum && fd.getFullYear() === anioNum) {
          asignados.push({ empleadoId: data.empleadoId, turno: dia.turno, label: dia.label });
        }
      });
    });
    diaActual = {
      fecha, diaNum, mesNum, anioNum, asignados,
      label: `${diaNum}/${mesNum}`,
      key: `${anioNum}-${mesNum}-${diaNum}`,
    };
  }
  const reemplazantesDelDia = diaActual
    ? Object.entries(asistencias)
      .filter(([, v]) => v.diaKey === diaActual.key && v.esReemplazante)
      .map(([k, v]) => ({ docId: k, ...v }))
    : [];

  const renderRatio = (empId) => {
    const r = ratios[empId];
    if (!r) return null;
    const color = r.asignados === 0 ? "#999"
      : r.confirmados === r.asignados ? "#27ae60"
        : r.confirmados === 0 ? "#e74c3c"
          : "#f39c12";
    return (
      <span style={{ fontSize: 12, color, fontWeight: 600, marginLeft: 8 }}>
        {r.confirmados}/{r.asignados} asistencias
      </span>
    );
  };

  const renderEspecialidad = (e) => {
    const esp = e.especialidad;
    const color = esp ? (COLORES_ESP[esp] || { bg: "#f0f2f5", text: "#666" }) : null;
    if (editandoEsp === e.id) {
      return (
        <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
          {ESPECIALIDADES.map(op => (
            <button
              key={op}
              style={{
                padding: "3px 10px", borderRadius: 6, fontSize: 11, cursor: "pointer",
                background: op === esp ? "#1a1a2e" : (COLORES_ESP[op]?.bg || "#f0f2f5"),
                color: op === esp ? "white" : (COLORES_ESP[op]?.text || "#666"),
                border: `1px solid ${op === esp ? "#1a1a2e" : "#ddd"}`,
                fontWeight: op === esp ? 700 : 400,
              }}
              onClick={() => guardarEspecialidad(e.id, op)}
            >
              {op}
            </button>
          ))}
          <button
            style={{ padding: "3px 8px", borderRadius: 6, fontSize: 11, background: "white", border: "1px solid #ddd", color: "#999", cursor: "pointer" }}
            onClick={() => setEditandoEsp(null)}
          >
            ✕
          </button>
        </div>
      );
    }
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
        {esp ? (
          <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: color.bg, color: color.text }}>
            {esp}
          </span>
        ) : (
          <span style={{ fontSize: 11, color: "#bbb" }}>Sin especialidad</span>
        )}
        <button
          style={{ fontSize: 11, color: "#3f51b5", background: "none", border: "none", cursor: "pointer", textDecoration: "underline", padding: 0 }}
          onClick={() => setEditandoEsp(e.id)}
        >
          {esp ? "Cambiar" : "Asignar"}
        </button>
      </div>
    );
  };

  const mesSeleccionado = resumenMeses.find(m => m.key === mesResumenSeleccionado);
  const mesCambioActual = cambiosPorMes.find(m => m.key === mesCambioSeleccionado);
  const totalCambios = cambiosPorMes.reduce((acc, m) => acc + m.items.length, 0);

  return (
    <div style={styles.container}>
      {permisoNotif === "default" && (
        <div
          style={{ background: "#fff3cd", border: "1px solid #f39c12", color: "#856404", padding: "12px 16px", textAlign: "center", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
          onClick={activarNotificaciones}
        >
          {activandoNotif ? "Activando..." : "🔔 Activá las notificaciones para enterarte de cambios y distribuciones. Tocá acá."}
        </div>
      )}
      {solicitudesPendientes.length > 0 && seccion !== "cambios" && (
        <div style={styles.banner} onClick={() => setSeccion("cambios")}>
          🔔 Tenés {solicitudesPendientes.length} solicitud{solicitudesPendientes.length > 1 ? "es" : ""} de cambio pendiente{solicitudesPendientes.length > 1 ? "s" : ""}. Tocá para ver.
        </div>
      )}

      <div style={styles.header}>
        <h1 style={styles.title}>solAPPe {mobile ? "" : "— Admin"}</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div ref={campanaRef} style={{ position: "relative" }}>
            <button style={styles.campanaBtn} onClick={handleAbrirCampana} title="Avisos">
              🔔
              {noLeidas.length > 0 && (
                <span style={styles.campanaBadge}>{noLeidas.length}</span>
              )}
            </button>
            {campanaAbierta && (
              <div style={styles.campanaPanel}>
                <div style={styles.campanaPanelHeader}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>🔔 Avisos</span>
                  <span style={{ fontSize: 12, color: "#999" }}>{misAvisos.length} total</span>
                </div>
                {misAvisos.length === 0 ? (
                  <div style={styles.campanaSinAvisos}>Sin avisos por el momento</div>
                ) : (
                  <div style={styles.campanaLista}>
                    {misAvisos.map(n => {
                      const leido = n.leidoPor?.includes(user?.uid);
                      return (
                        <div key={n.id} style={{
                          ...styles.campanaItem,
                          background: leido ? "white" : "#f0f4ff",
                          borderLeft: leido ? "3px solid #eee" : "3px solid #3f51b5",
                        }}>
                          {n.titulo && <p style={{ fontSize: 13, fontWeight: 700, color: "#1a1a2e", margin: "0 0 2px" }}>{n.titulo}</p>}
                          <p style={{ fontSize: 13, color: "#1a1a2e", margin: 0, lineHeight: 1.4 }}>{n.mensaje}</p>
                          <span style={{ fontSize: 11, color: "#aaa", marginTop: 4, display: "block" }}>{formatFecha(n.creadoEn)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
          <button style={styles.logout} onClick={() => signOut(auth)}>
            {mobile ? "Salir" : "Cerrar sesión"}
          </button>
        </div>
      </div>

      <div style={styles.tabs}>
        {["empleados", "inscripciones", "resumen", "calendario", "asistencia", "coordinadores", "cambios", "cuenta"].map(s => (
          <button
            key={s}
            style={{
              ...styles.tab,
              ...(seccion === s ? styles.tabActivo : {}),
              ...(s === "cambios" && totalPendientesCambios > 0 ? styles.tabAlerta : {}),
            }}
            onClick={() => setSeccion(s)}
          >
            {labelTab(s)}
          </button>
        ))}
      </div>

      <div style={styles.content}>

        {seccion === "empleados" && (
          <>
            <div style={styles.card}>
              <h2 style={styles.cardTitle}>Agregar empleado</h2>
              <div style={{ ...styles.grid, gridTemplateColumns: mobile ? "1fr" : "1fr 1fr" }}>
                <input style={styles.input} placeholder="Nombre" value={nombre} onChange={e => setNombre(e.target.value)} />
                <input style={styles.input} placeholder="Apellido" value={apellido} onChange={e => setApellido(e.target.value)} />
                <input style={styles.input} placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
                <input style={styles.input} placeholder="Contraseña inicial" type="password" value={password} onChange={e => setPassword(e.target.value)} />
                <select style={styles.input} value={especialidadNuevo} onChange={e => setEspecialidadNuevo(e.target.value)}>
                  <option value="">Especialidad (opcional)</option>
                  {ESPECIALIDADES.map(op => <option key={op} value={op}>{op}</option>)}
                </select>
              </div>
              {mensaje && <p style={styles.mensajeOk}>{mensaje}</p>}
              <button style={{ ...styles.boton, width: mobile ? "100%" : "auto" }} onClick={agregarEmpleado} disabled={loading}>
                {loading ? "Creando..." : "Crear empleado"}
              </button>
            </div>

            <div style={styles.card}>
              <h2 style={styles.cardTitle}>Empleados ({empleados.length})</h2>
              {empleados.length === 0 && <p style={{ color: "#999" }}>No hay empleados cargados</p>}
              {empleados.map(e => (
                <div key={e.id} style={{
                  ...styles.empleadoRow,
                  flexDirection: mobile ? "column" : "row",
                  alignItems: mobile ? "flex-start" : "center",
                  gap: mobile ? 8 : 0,
                }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4 }}>
                      <span style={styles.empleadoNombre}>{e.apellido}, {e.nombre}</span>
                      {e.esAdmin && <span style={styles.badgeAdmin}>ADMIN</span>}
                      {renderRatio(e.id)}
                    </div>
                    <div style={styles.empleadoEmail}>{e.email}</div>
                    {renderEspecialidad(e)}
                  </div>
                  <div style={styles.rowBotones}>
                    <button style={styles.botonSecundario} onClick={() => hacerAdmin(e.id, e.esAdmin)}>
                      {e.esAdmin ? "Quitar admin" : "Hacer admin"}
                    </button>
                    <button style={styles.botonEliminar} onClick={() => eliminarEmpleado(e.id, `${e.apellido}, ${e.nombre}`)}>
                      Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* ── SECCIÓN AVISOS ── */}
            <div style={styles.card}>
              <h2 style={styles.cardTitle}>📢 Enviar aviso</h2>
              <p style={{ fontSize: 13, color: "#666", marginBottom: 12 }}>
                Le llega como notificación push (si activó las notificaciones) y queda en la campanita de la app.
              </p>

              <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
                {[["todos", "👥 A todos"], ["elegir", "🎯 Elegir personas"]].map(([v, label]) => (
                  <button
                    key={v}
                    style={{
                      padding: "8px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer",
                      border: `1px solid ${destinoAviso === v ? "#3f51b5" : "#ddd"}`,
                      background: destinoAviso === v ? "#3f51b5" : "white",
                      color: destinoAviso === v ? "white" : "#555",
                    }}
                    onClick={() => setDestinoAviso(v)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {destinoAviso === "elegir" && (
                <div style={{ border: "1px solid #e8eaf6", borderRadius: 8, padding: 10, marginBottom: 12, background: "#f8f9ff" }}>
                  <input
                    style={{ ...styles.input, marginBottom: 8 }}
                    placeholder="Buscar por apellido o nombre..."
                    value={filtroDestino}
                    onChange={e => setFiltroDestino(e.target.value)}
                  />
                  <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <button
                      style={{ padding: "4px 10px", borderRadius: 6, fontSize: 12, cursor: "pointer", border: "1px solid #ddd", background: "white" }}
                      onClick={() => setElegidos(empleados.filter(e => e.fcmTokens?.length > 0).map(e => e.id))}
                    >
                      Solo con push activo
                    </button>
                    <button
                      style={{ padding: "4px 10px", borderRadius: 6, fontSize: 12, cursor: "pointer", border: "1px solid #ddd", background: "white" }}
                      onClick={() => setElegidos(empleados.map(e => e.id))}
                    >
                      Todos
                    </button>
                    <button
                      style={{ padding: "4px 10px", borderRadius: 6, fontSize: 12, cursor: "pointer", border: "1px solid #ddd", background: "white" }}
                      onClick={() => setElegidos([])}
                    >
                      Ninguno
                    </button>
                    <span style={{ fontSize: 12, color: "#666", marginLeft: "auto" }}>
                      {elegidos.length} elegido{elegidos.length !== 1 ? "s" : ""}
                    </span>
                  </div>
                  <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
                    {empleados
                      .filter(e => `${e.apellido} ${e.nombre}`.toLowerCase().includes(filtroDestino.toLowerCase()))
                      .map(e => (
                        <label
                          key={e.id}
                          style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 4px", fontSize: 13, cursor: "pointer", borderRadius: 6, background: elegidos.includes(e.id) ? "#e8eaf6" : "transparent" }}
                        >
                          <input
                            type="checkbox"
                            checked={elegidos.includes(e.id)}
                            onChange={() => toggleElegido(e.id)}
                          />
                          <span style={{ flex: 1 }}>{e.apellido}, {e.nombre}</span>
                          {!(e.fcmTokens?.length > 0) && (
                            <span style={{ fontSize: 11, color: "#e67e22" }} title="No activó las notificaciones push">📵 sin push</span>
                          )}
                        </label>
                      ))}
                  </div>
                </div>
              )}

              <input
                style={{ ...styles.input, marginBottom: 8 }}
                placeholder="Título (opcional)"
                value={tituloAviso}
                onChange={e => setTituloAviso(e.target.value)}
                maxLength={60}
              />
              <textarea
                style={{ ...styles.input, minHeight: 80, resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 }}
                placeholder="Escribí el aviso acá..."
                value={textoAviso}
                onChange={e => setTextoAviso(e.target.value)}
                maxLength={500}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
                <span style={{ fontSize: 12, color: "#aaa" }}>{textoAviso.length}/500 caracteres</span>
                {mensajeAviso && (
                  <span style={{ fontSize: 13, color: mensajeAviso.startsWith("✓") ? "#27ae60" : "#e74c3c", fontWeight: 600 }}>
                    {mensajeAviso}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                <button
                  style={{ ...styles.boton, background: "#3f51b5", width: mobile ? "100%" : "auto" }}
                  onClick={() => handleEnviarAviso(false)}
                  disabled={enviandoAviso || !textoAviso.trim()}
                >
                  {enviandoAviso ? "Enviando..." : destinoAviso === "todos" ? "📢 Enviar a todos" : `📩 Enviar a ${elegidos.length}`}
                </button>
                <button
                  style={{ ...styles.boton, background: "#7f8c8d", width: mobile ? "100%" : "auto" }}
                  onClick={() => handleEnviarAviso(true)}
                  disabled={enviandoAviso || !textoAviso.trim()}
                  title="Manda el aviso solo a tu usuario para probar"
                >
                  🧪 Probar solo conmigo
                </button>
              </div>

              {notificaciones.length > 0 && (
                <div style={{ marginTop: 20 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: "#1a1a2e", marginBottom: 4 }}>
                    Avisos enviados ({notificaciones.length})
                  </h3>
                  <p style={{ fontSize: 11, color: "#999", marginBottom: 10 }}>
                    ✓ push enviado · <span style={{ color: "#34b7f1", fontWeight: 700 }}>✓✓</span> leído en la app · 📵 sin push activado · ⚠️ falló. Tocá un aviso para ver el detalle por persona.
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {notificaciones.map(n => {
                      const admin = mapaEmpleados[n.creadoPor];
                      const dests = destinatariosDe(n);
                      const estados = dests.map(id => estadoDestinatario(n, id));
                      const cuenta = (k) => estados.filter(e => e === k).length;
                      const leidos = cuenta("leido");
                      const abierto = avisoAbierto === n.id;
                      const aTodos = !(Array.isArray(n.destinatarios) && n.destinatarios.length > 0);
                      return (
                        <div
                          key={n.id}
                          style={{ ...styles.avisoItem, cursor: "pointer" }}
                          onClick={() => setAvisoAbierto(abierto ? null : n.id)}
                        >
                          {n.titulo && <div style={{ fontSize: 13, fontWeight: 700, color: "#1a1a2e", marginBottom: 2 }}>{n.titulo}</div>}
                          <p style={{ fontSize: 13, color: "#1a1a2e", margin: 0, lineHeight: 1.5 }}>{n.mensaje}</p>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
                            <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: "#e8f6fd", color: "#34b7f1" }}>
                              ✓✓ {leidos}/{dests.length} leído{leidos !== 1 ? "s" : ""}
                            </span>
                            {cuenta("ok") > 0 && (
                              <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, background: "#f0f0f0", color: "#777" }}>
                                ✓ {cuenta("ok")} sin leer
                              </span>
                            )}
                            {cuenta("sin-token") > 0 && (
                              <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, background: "#fef5e7", color: "#e67e22" }}>
                                📵 {cuenta("sin-token")} sin push
                              </span>
                            )}
                            {cuenta("fallo") > 0 && (
                              <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, background: "#fdf2f2", color: "#e74c3c" }}>
                                ⚠️ {cuenta("fallo")} falló
                              </span>
                            )}
                            {cuenta("pendiente") > 0 && (
                              <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, background: "#f5f5f5", color: "#aaa" }}>
                                🕓 {cuenta("pendiente")} enviando
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: "#aaa", marginTop: 6 }}>
                            {admin ? `${admin.apellido}, ${admin.nombre}` : "Admin"} · {formatFecha(n.creadoEn)} · {aTodos ? "a todos" : `a ${dests.length} persona${dests.length > 1 ? "s" : ""}`}
                          </div>
                          {abierto && (
                            <div style={{ marginTop: 10, borderTop: "1px solid #e8eaf6", paddingTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
                              {dests
                                .map(id => ({ id, e: mapaEmpleados[id], est: estadoDestinatario(n, id) }))
                                .sort((x, y) => (x.e?.apellido || "").localeCompare(y.e?.apellido || ""))
                                .map(({ id, e, est }) => (
                                  <div key={id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, gap: 8 }}>
                                    <span style={{ color: "#1a1a2e" }}>{e ? `${e.apellido}, ${e.nombre}` : id}</span>
                                    <span style={{ color: TICKS[est]?.c, fontWeight: 600, textAlign: "right" }}>
                                      {TICKS[est]?.t} {TICKS[est]?.l}
                                    </span>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {seccion === "inscripciones" && (
          <>
            <div style={styles.card}>
              <h2 style={styles.cardTitle}>Estado de la inscripción</h2>
              <div style={{ ...styles.estadoRow, flexDirection: mobile ? "column" : "row", alignItems: mobile ? "stretch" : "center" }}>
                <div style={{
                  ...styles.estadoBadge,
                  background: inscripcionAbierta ? "#eafaf1" : "#fdf2f2",
                  border: `1px solid ${inscripcionAbierta ? "#27ae60" : "#e74c3c"}`,
                  color: inscripcionAbierta ? "#1e8449" : "#c0392b",
                }}>
                  {inscripcionAbierta ? "🟢 Inscripción ABIERTA" : "🔴 Inscripción CERRADA"}
                </div>
                <button
                  style={{ ...styles.boton, background: inscripcionAbierta ? "#c0392b" : "#27ae60", width: mobile ? "100%" : "auto" }}
                  onClick={toggleInscripcion}
                >
                  {inscripcionAbierta ? "Cerrar inscripción" : "Abrir inscripción"}
                </button>
              </div>
              {!inscripcionAbierta && (
                <div style={{ marginTop: 16 }}>
                  {mensajeDistribucion && <p style={styles.mensajeOk}>{mensajeDistribucion}</p>}
                  <div style={{ border: "1px dashed #f1c40f", background: "#fffbea", borderRadius: 8, padding: 12, marginBottom: 8 }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: "#856404", margin: "0 0 6px" }}>
                      📌 Excepción (opcional)
                    </p>
                    <p style={{ fontSize: 12, color: "#856404", margin: "0 0 8px" }}>
                      Días de {nombreMes} que NO se reparten (ej: 1). Se reparte como si ese día no existiera y en el calendario aparece con la leyenda. Si lo dejás vacío, la distribución sale normal.
                    </p>
                    <input
                      style={{ ...styles.input, marginBottom: 6 }}
                      placeholder="Días a excluir (ej: 1)"
                      value={excluirTxt}
                      onChange={e => setExcluirTxt(e.target.value)}
                    />
                    <input
                      style={styles.input}
                      placeholder="Leyenda para el calendario (ej: Todos entran 21hs del día anterior, no se paga como solape)"
                      value={leyendaExcluir}
                      onChange={e => setLeyendaExcluir(e.target.value)}
                      maxLength={120}
                    />
                  </div>
                  <button
                    style={{ ...styles.boton, background: "#1a1a2e", marginTop: 8, width: mobile ? "100%" : "auto" }}
                    onClick={ejecutarDistribucion}
                    disabled={distribuyendo}
                  >
                    {distribuyendo ? "Distribuyendo..." : `Generar distribución — ${nombreMes} ${anioProximo}`}
                  </button>
                </div>
              )}
            </div>

            <div style={styles.card}>
              <h2 style={styles.cardTitle}>Inscribir empleado</h2>
              <div style={{ ...styles.grid, gridTemplateColumns: mobile ? "1fr" : "1fr 1fr" }}>
                <select style={styles.input} value={empSeleccionado} onChange={e => setEmpSeleccionado(e.target.value)}>
                  <option value="">Seleccioná un empleado</option>
                  {empleados.map(e => (
                    <option key={e.id} value={e.id}>{e.apellido}, {e.nombre}</option>
                  ))}
                </select>
                <select style={styles.input} value={prefSeleccionada} onChange={e => setPrefSeleccionada(e.target.value)}>
                  <option value="">Seleccioná quincena</option>
                  <option value="q1">Primera quincena (1-15)</option>
                  <option value="q2">Segunda quincena (16-fin)</option>
                  <option value="ambas">Ambas quincenas</option>
                </select>
              </div>
              {mensajeInsc && <p style={styles.mensajeOk}>{mensajeInsc}</p>}
              <button style={{ ...styles.boton, width: mobile ? "100%" : "auto" }} onClick={inscribirEmpleado}>
                Inscribir
              </button>
            </div>

            <div style={styles.card}>
              <h2 style={styles.cardTitle}>Inscriptos ({inscripciones.length})</h2>
              {inscripciones.length === 0 && <p style={{ color: "#999" }}>Nadie inscripto todavía</p>}
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {inscripciones.map(i => {
                  // Buscar el compañero preferido declarado por el empleado
                  const prefMutuo = i.companeroPreferidoId
                    ? inscripciones.find(x => x.empleadoId === i.companeroPreferidoId)
                    : null;
                  // ¿Es mutuo? El compañero también lo eligió a él
                  const esMutuo = prefMutuo && prefMutuo.companeroPreferidoId === i.empleadoId;
                  const editando = editandoCompanero === i.id;

                  return (
                    <div key={i.id} style={{
                      border: "1px solid #e8eaf6", borderRadius: 10, padding: "12px 14px",
                      background: esMutuo ? "#f0fff4" : "white",
                      borderLeft: esMutuo ? "4px solid #27ae60" : prefMutuo ? "4px solid #f39c12" : "4px solid #e8eaf6",
                    }}>
                      {/* Fila principal */}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                        <div>
                          <span style={{ fontWeight: 700, fontSize: 14, color: "#1a1a2e" }}>{i.apellido}, {i.nombre}</span>
                          <span style={{ fontSize: 13, color: "#888", marginLeft: 8 }}>{labelPreferencia(i.preferencia)}</span>
                        </div>
                        <button style={styles.botonEliminar} onClick={() => borrarInscripcion(i.id, `${i.apellido}, ${i.nombre}`)}>
                          Borrar
                        </button>
                      </div>

                      {/* Compañero preferido */}
                      <div style={{ marginTop: 8 }}>
                        {!editando ? (
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span style={{ fontSize: 12, color: "#666" }}>
                              {prefMutuo
                                ? esMutuo
                                  ? <><span style={{ color: "#27ae60", fontWeight: 700 }}>✓ Par confirmado:</span> {prefMutuo.apellido}, {prefMutuo.nombre}</>
                                  : <><span style={{ color: "#e67e22", fontWeight: 700 }}>⚠ Sin reciprocidad:</span> eligió a {prefMutuo.apellido}, {prefMutuo.nombre} pero no es mutuo</>
                                : i.companeroPreferidoId
                                  ? <span style={{ color: "#e74c3c" }}>⚠ Compañero elegido no está inscripto</span>
                                  : <span style={{ color: "#bbb" }}>Sin compañero preferido</span>
                              }
                            </span>
                            <button
                              style={{ fontSize: 11, color: "#3f51b5", background: "none", border: "none", cursor: "pointer", textDecoration: "underline", padding: 0 }}
                              onClick={() => {
                                setEditandoCompanero(i.id);
                                setCompaneroAdminSel(i.companeroPreferidoId || "");
                              }}
                            >
                              {i.companeroPreferidoId ? "Cambiar" : "Asignar compañero"}
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                            <select
                              style={{ ...styles.input, fontSize: 13, padding: "6px 10px", flex: 1, minWidth: 180 }}
                              value={companeroAdminSel}
                              onChange={e => setCompaneroAdminSel(e.target.value)}
                            >
                              <option value="">Sin compañero</option>
                              {inscripciones
                                .filter(x => x.empleadoId !== i.empleadoId)
                                .map(x => (
                                  <option key={x.empleadoId} value={x.empleadoId}>
                                    {x.apellido}, {x.nombre}
                                  </option>
                                ))
                              }
                            </select>
                            <button
                              style={{ background: "#27ae60", color: "white", border: "none", borderRadius: 8, padding: "6px 14px", fontSize: 13, cursor: "pointer", fontWeight: 600 }}
                              onClick={() => guardarCompaneroAdmin(i)}
                              disabled={guardandoCompanero}
                            >
                              {guardandoCompanero ? "..." : "Guardar"}
                            </button>
                            <button
                              style={{ background: "none", border: "1px solid #ddd", borderRadius: 8, padding: "6px 12px", fontSize: 13, cursor: "pointer", color: "#666" }}
                              onClick={() => { setEditandoCompanero(null); setCompaneroAdminSel(""); }}
                            >
                              Cancelar
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {seccion === "resumen" && (
          <div style={styles.card}>
            <h2 style={styles.cardTitle}>📊 Resumen de distribuciones</h2>
            {resumenMeses.length === 0 ? (
              <div style={styles.aviso}>No hay distribuciones generadas todavía.</div>
            ) : (
              <>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
                  {resumenMeses.map(m => (
                    <button
                      key={m.key}
                      style={{
                        padding: "6px 14px", borderRadius: 8, fontSize: 13, cursor: "pointer",
                        background: mesResumenSeleccionado === m.key ? "#1a1a2e" : "white",
                        color: mesResumenSeleccionado === m.key ? "white" : "#666",
                        border: `1px solid ${mesResumenSeleccionado === m.key ? "#1a1a2e" : "#ddd"}`,
                        fontWeight: mesResumenSeleccionado === m.key ? 700 : 400,
                        textTransform: "capitalize",
                      }}
                      onClick={() => setMesResumenSeleccionado(m.key)}
                    >
                      {m.label}
                      {m.esFuturo && <span style={{ marginLeft: 4, fontSize: 10, color: mesResumenSeleccionado === m.key ? "#adf" : "#3f51b5" }}>próximo</span>}
                    </button>
                  ))}
                </div>
                {mesSeleccionado && (
                  <>
                    <div style={{ fontSize: 12, color: "#999", marginBottom: 12, fontStyle: "italic" }}>
                      {mesSeleccionado.esFuturo
                        ? "Distribución generada para el próximo mes. Los días no han ocurrido aún."
                        : "Distribución original tal como fue lanzada. Los días tachados ya ocurrieron."
                      }
                    </div>
                    {mesSeleccionado.q1.length === 0 && mesSeleccionado.q2.length === 0 ? (
                      <div style={styles.aviso}>Sin datos para este mes.</div>
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: mobile ? "1fr" : "1fr 1fr", gap: 16 }}>
                        {renderColumnaResumen(mesSeleccionado.q1, "1ra Quincena (1-15)", !mesSeleccionado.esFuturo)}
                        {renderColumnaResumen(mesSeleccionado.q2, "2da Quincena (16-fin)", !mesSeleccionado.esFuturo)}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}

        {seccion === "calendario" && (
          <div style={styles.card}>
            <Calendario esAdmin={false} />
          </div>
        )}

        {seccion === "asistencia" && (
          <div style={styles.card}>
            <h2 style={styles.cardTitle}>✅ Control de asistencia</h2>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
              <button style={{ ...styles.botonSecundario, padding: "10px 14px" }} onClick={() => moverFechaAsistencia(-1)}>◀</button>
              <input
                type="date"
                style={{ ...styles.input, width: "auto", minWidth: 160 }}
                value={fechaAsistencia}
                max={fechaAString(new Date())}
                onChange={e => { if (e.target.value) setFechaAsistencia(e.target.value); }}
              />
              <button
                style={{ ...styles.botonSecundario, padding: "10px 14px", opacity: fechaAsistencia >= fechaAString(new Date()) ? 0.4 : 1 }}
                onClick={() => moverFechaAsistencia(1)}
                disabled={fechaAsistencia >= fechaAString(new Date())}
              >▶</button>
              <button
                style={{ ...styles.botonSecundario, background: "#27ae60", padding: "10px 14px" }}
                onClick={() => setFechaAsistencia(fechaAString(new Date()))}
              >Hoy</button>
              {diaActual && (
                <span style={{ fontSize: 14, fontWeight: 700, color: "#1a1a2e", textTransform: "capitalize" }}>
                  {diaActual.fecha.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                  {getTurnoParaDia(diaActual.fecha) === "franco" && (
                    <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 600, color: "#999" }}>(día franco)</span>
                  )}
                </span>
              )}
            </div>
            {diaActual && (
              <>
                {/* Coordinador del día */}
                {(() => {
                  if (!diaActual) return null;
                  const coord = coordinadoresAsistencia[diaActual.diaNum];
                  if (!coord) return null;

                  const LABEL_ESP2 = { MONTAJE: "Montaje", MOTORES: "Motores", AVIONICA: "Avionica" };
                  let labelCoord2 = "";
                  let empCoord = null;
                  if (coord.tipo === "admin") {
                    empCoord = mapaEmpleados[coord.adminId];
                    labelCoord2 = empCoord ? `${empCoord.apellido}, ${empCoord.nombre}` : "Admin";
                  } else {
                    labelCoord2 = `Interino — ${LABEL_ESP2[coord.especialidad] || coord.especialidad}`;
                  }

                  // Solo mostrar checkbox de confirmación para coordinadores de tipo admin
                  const docIdCoord = coord.tipo === "admin" && coord.adminId
                    ? `${diaActual.key}_${coord.adminId}`
                    : null;
                  const confirmadoCoord = docIdCoord ? asistencias[docIdCoord]?.confirmado : false;

                  return (
                    <div style={{ marginBottom: 20 }}>
                      <h3 style={{ fontSize: 14, fontWeight: 700, color: "#1a1a2e", marginBottom: 10 }}>
                        ⭐ Coordinador del día
                      </h3>
                      <div style={{
                        ...styles.asistenciaFila,
                        background: confirmadoCoord ? "#fce4ec" : "white",
                        border: `1px solid ${confirmadoCoord ? "#e91e63" : "#e8eaf6"}`,
                      }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ fontSize: 20 }}>{coord.tipo === "admin" ? (confirmadoCoord ? "✅" : "⬜") : "⭐"}</span>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: 14, color: "#880e4f" }}>
                              {labelCoord2}
                            </div>
                            <span style={{ fontSize: 11, color: "#e91e63" }}>
                              {coord.tipo === "admin" ? "Coordinador" : "Interino (sin confirmación)"}
                            </span>
                          </div>
                        </div>
                        {coord.tipo === "admin" && docIdCoord && (
                          <button
                            style={{ ...styles.botonSecundario, background: confirmadoCoord ? "#e74c3c" : "#880e4f" }}
                            onClick={() => toggleConfirmado(diaActual.key, coord.adminId)}
                          >
                            {confirmadoCoord ? "Quitar" : "Confirmar"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <h3 style={{ fontSize: 14, fontWeight: 700, color: "#1a1a2e", margin: "16px 0 10px" }}>
                  Asignados para el {diaActual.label}
                </h3>
                {diaActual.asignados.length === 0 ? (
                  <div style={styles.aviso}>No hay empleados asignados para este día.</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
                    {diaActual.asignados.map((a, i) => {
                      const emp = mapaEmpleados[a.empleadoId];
                      const docId = `${diaActual.key}_${a.empleadoId}`;
                      const confirmado = asistencias[docId]?.confirmado;
                      const color = COLORES_TURNO[a.turno] || { bg: "#f5f5f5", text: "#333" };
                      const esp = emp?.especialidad;
                      const colorEsp = esp ? (COLORES_ESP[esp] || { bg: "#f0f2f5", text: "#666" }) : null;
                      return (
                        <div key={i} style={{
                          ...styles.asistenciaFila,
                          background: confirmado ? "#eafaf1" : "white",
                          border: `1px solid ${confirmado ? "#27ae60" : "#eee"}`,
                        }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <span style={{ fontSize: 20 }}>{confirmado ? "✅" : "⬜"}</span>
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 14, color: "#1a1a2e", display: "flex", alignItems: "center", gap: 6 }}>
                                {emp ? `${emp.apellido}, ${emp.nombre}` : a.empleadoId}
                                {esp && (
                                  <span style={{ fontSize: 10, fontWeight: 700, padding: "1px 6px", borderRadius: 4, background: colorEsp.bg, color: colorEsp.text }}>
                                    {esp}
                                  </span>
                                )}
                              </div>
                              <span style={{ ...styles.resumenChip, background: color.bg, color: color.text, fontSize: 11 }}>
                                {a.turno} {a.turno === "mañana" ? "☀️" : a.turno === "tarde" ? "🌅" : "🌙"}
                              </span>
                            </div>
                          </div>
                          <button
                            style={{ ...styles.botonSecundario, background: confirmado ? "#e74c3c" : "#27ae60" }}
                            onClick={() => toggleConfirmado(diaActual.key, a.empleadoId)}
                          >
                            {confirmado ? "Quitar" : "Confirmar"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <h3 style={{ fontSize: 14, fontWeight: 700, color: "#1a1a2e", marginBottom: 10 }}>
                  Reemplazantes / adicionales
                </h3>
                {reemplazantesDelDia.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
                    {reemplazantesDelDia.map((r) => {
                      const emp = mapaEmpleados[r.empleadoId];
                      return (
                        <div key={r.docId} style={{ ...styles.asistenciaFila, background: "#e8f4fd", border: "1px solid #3f51b5" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <span style={{ fontSize: 20 }}>🎣</span>
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 14, color: "#1a1a2e" }}>
                                {emp ? `${emp.apellido}, ${emp.nombre}` : r.empleadoId}
                              </div>
                              <span style={{ fontSize: 11, color: "#3f51b5" }}>Reemplazante</span>
                            </div>
                          </div>
                          <button style={{ ...styles.botonEliminar }} onClick={() => borrarReemplazante(diaActual.key, r.empleadoId)}>
                            Quitar
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div style={{ ...styles.grid, gridTemplateColumns: mobile ? "1fr" : "2fr 1fr", gap: 8 }}>
                  <select
                    style={styles.input}
                    value={reemplazante[diaActual.key] || ""}
                    onChange={e => setReemplazante(prev => ({ ...prev, [diaActual.key]: e.target.value }))}
                  >
                    <option value="">Seleccioná reemplazante</option>
                    {empleados
                      .filter(e => !diaActual.asignados.find(a => a.empleadoId === e.id))
                      .map(e => (
                        <option key={e.id} value={e.id}>{e.apellido}, {e.nombre}</option>
                      ))
                    }
                  </select>
                  <button
                    style={{ ...styles.boton, background: "#3f51b5" }}
                    onClick={() => agregarReemplazante(diaActual.key, reemplazante[diaActual.key], "solape")}
                  >
                    Agregar
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {seccion === "cambios" && (
          <>
            {/* Solicitudes pendientes propias */}
            <div style={styles.card}>
              <h2 style={styles.cardTitle}>🔄 Mis solicitudes pendientes</h2>
              {solicitudesPendientes.length === 0 ? (
                <div style={styles.aviso}>No tenés solicitudes de cambio pendientes.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {solicitudesPendientes.map(s => renderSolicitudCard(s, true))}
                </div>
              )}
            </div>

            {/* Pendientes de otros empleados: el admin puede resolverlas por ellos */}
            <div style={styles.card}>
              <h2 style={styles.cardTitle}>
                🛠️ Pendientes de otros empleados
                <span style={{ fontSize: 12, fontWeight: 400, color: "#999", marginLeft: 8 }}>
                  ({solicitudesOtros.length})
                </span>
              </h2>
              <p style={{ fontSize: 12, color: "#999", marginBottom: 12, fontStyle: "italic" }}>
                Si alguien no puede responder desde su celular, podés aprobar o rechazar el cambio por esa persona.
                Al aprobar se intercambian los días igual que si lo hiciera ella.
              </p>
              {solicitudesOtros.length === 0 ? (
                <div style={styles.aviso}>No hay solicitudes pendientes de otros empleados.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {solicitudesOtros.map(s => renderSolicitudCard(s, true, true))}
                </div>
              )}
            </div>

            {/* Cesiones pendientes: el admin puede resolverlas por el receptor */}
            <div style={styles.card}>
              <h2 style={styles.cardTitle}>
                🤝 Cesiones pendientes
                <span style={{ fontSize: 12, fontWeight: 400, color: "#999", marginLeft: 8 }}>
                  ({cesionesOtras.length})
                </span>
              </h2>
              <p style={{ fontSize: 12, color: "#999", marginBottom: 12, fontStyle: "italic" }}>
                Un compañero cede un día a otro y el receptor tiene que aceptar. Si no puede hacerlo desde su celular, podés aprobarla o rechazarla por él.
              </p>
              {cesionesOtras.length === 0 ? (
                <div style={styles.aviso}>No hay cesiones pendientes.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {cesionesOtras.map(c => {
                    const ced = mapaEmpleados[c.cedorId];
                    const rec = mapaEmpleados[c.receptorId];
                    return (
                      <div key={c.id} style={styles.solicitudCard}>
                        <div style={{ flex: 1 }}>
                          <p style={{ fontSize: 13, color: "#1a1a2e", margin: 0, lineHeight: 1.5 }}>
                            <strong>{ced ? `${ced.apellido}, ${ced.nombre}` : "?"}</strong> le cede el día{" "}
                            <strong>{c.diaLabel} ({c.diaTurno})</strong> a{" "}
                            <strong>{rec ? `${rec.apellido}, ${rec.nombre}` : "?"}</strong>
                          </p>
                          {c.creadoEn && (
                            <p style={{ fontSize: 11, color: "#aaa", marginTop: 4 }}>
                              Enviada el {new Date(c.creadoEn).toLocaleDateString("es-AR")}
                            </p>
                          )}
                        </div>
                        <div style={styles.solicitudBotones}>
                          <button style={styles.botonAceptar} onClick={() => responderCesionAdmin(c, true)} disabled={procesandoCesion === c.id}>
                            {procesandoCesion === c.id ? "..." : "✓ Aprobar"}
                          </button>
                          <button style={styles.botonRechazar} onClick={() => responderCesionAdmin(c, false)} disabled={procesandoCesion === c.id}>
                            ✕ Rechazar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Historial agrupado por mes */}
            <div style={styles.card}>
              <h2 style={styles.cardTitle}>
                📋 Historial de cambios
                <span style={{ fontSize: 12, fontWeight: 400, color: "#999", marginLeft: 8 }}>
                  ({totalCambios} total)
                </span>
              </h2>

              {cambiosPorMes.length === 0 ? (
                <div style={styles.aviso}>Todavía no hay cambios registrados.</div>
              ) : (
                <>
                  {/* Solapas de mes */}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
                    {cambiosPorMes.map(m => (
                      <button
                        key={m.key}
                        style={{
                          padding: "6px 14px", borderRadius: 8, fontSize: 13, cursor: "pointer",
                          background: mesCambioSeleccionado === m.key ? "#1a1a2e" : "white",
                          color: mesCambioSeleccionado === m.key ? "white" : "#666",
                          border: `1px solid ${mesCambioSeleccionado === m.key ? "#1a1a2e" : "#ddd"}`,
                          fontWeight: mesCambioSeleccionado === m.key ? 700 : 400,
                          textTransform: "capitalize",
                        }}
                        onClick={() => setMesCambioSeleccionado(m.key)}
                      >
                        {m.label}
                        <span style={{
                          marginLeft: 6, fontSize: 11, fontWeight: 700,
                          background: mesCambioSeleccionado === m.key ? "rgba(255,255,255,0.25)" : "#f0f2f5",
                          color: mesCambioSeleccionado === m.key ? "white" : "#666",
                          padding: "1px 6px", borderRadius: 8,
                        }}>
                          {m.items.length}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Cambios del mes seleccionado */}
                  {mesCambioActual && (
                    <>
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        {mesCambioActual.items
                          .slice(0, visiblesPorMes[mesCambioActual.key] || 5)
                          .map(s => renderSolicitudCard(s, false))
                        }
                      </div>

                      {/* Botón ver más — carga todos de a 5 hasta mostrar todos */}
                      {mesCambioActual.items.length > (visiblesPorMes[mesCambioActual.key] || 5) && (
                        <button
                          style={styles.botonVerMas}
                          onClick={() => setVisiblesPorMes(prev => ({
                            ...prev,
                            [mesCambioActual.key]: Math.min(
                              (prev[mesCambioActual.key] || 5) + 5,
                              mesCambioActual.items.length
                            ),
                          }))}
                        >
                          ▼ Ver más ({mesCambioActual.items.length - (visiblesPorMes[mesCambioActual.key] || 5)} restantes)
                        </button>
                      )}

                      {/* Botón colapsar cuando ya se muestran todos */}
                      {mesCambioActual.items.length > 5 &&
                        mesCambioActual.items.length <= (visiblesPorMes[mesCambioActual.key] || 5) && (
                          <button
                            style={styles.botonVerMas}
                            onClick={() => setVisiblesPorMes(prev => ({ ...prev, [mesCambioActual.key]: 5 }))}
                          >
                            ▲ Ver menos
                          </button>
                        )}
                    </>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {seccion === "coordinadores" && (() => {
          const diasDelMes = new Date(coordAnio, coordMes, 0).getDate();
          const nombreMesCoord = new Date(coordAnio, coordMes - 1, 1).toLocaleString("es-AR", { month: "long", year: "numeric" });
          const admins = empleados.filter(e => e.esAdmin);
          const ahora2 = new Date();
          const hoy = { d: ahora2.getDate(), m: ahora2.getMonth() + 1, a: ahora2.getFullYear() };
          const LABEL_ESP = { MONTAJE: "Montaje", MOTORES: "Motores", AVIONICA: "Avionica" };

          // Generar todos los días del mes para mostrar estado completo
          const todosDias = [];
          for (let d = 1; d <= diasDelMes; d++) {
            todosDias.push(d);
          }

          const esPasado = (d) => {
            if (coordAnio < hoy.a) return true;
            if (coordAnio === hoy.a && coordMes < hoy.m) return true;
            if (coordAnio === hoy.a && coordMes === hoy.m && d < hoy.d) return true;
            return false;
          };
          const esHoy = (d) => coordAnio === hoy.a && coordMes === hoy.m && d === hoy.d;

          return (
            <>
              {/* Formulario de carga */}
              <div style={styles.card}>
                <h2 style={styles.cardTitle}>⭐ Coordinador del día</h2>
                <p style={{ fontSize: 13, color: "#666", marginBottom: 14 }}>
                  Cada día de solape requiere un coordinador. Podés asignar un admin por nombre o registrar un interino por especialidad.
                </p>

                {/* Selector de mes */}
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
                  <button style={{ ...styles.botonSecundario, padding: "6px 12px" }} onClick={() => cambiarMesCoord(-1)}>◀</button>
                  <span style={{ fontWeight: 700, fontSize: 15, textTransform: "capitalize", minWidth: 160, textAlign: "center" }}>
                    {nombreMesCoord}
                  </span>
                  <button style={{ ...styles.botonSecundario, padding: "6px 12px" }} onClick={() => cambiarMesCoord(1)}>▶</button>
                </div>

                {/* Formulario */}
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 90 }}>
                    <label style={{ fontSize: 12, color: "#666" }}>Día</label>
                    <select style={{ ...styles.input, width: 90 }} value={diaCoordSel} onChange={e => setDiaCoordSel(e.target.value)}>
                      <option value="">Día</option>
                      {todosDias.map(d => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 140 }}>
                    <label style={{ fontSize: 12, color: "#666" }}>Tipo</label>
                    <select style={{ ...styles.input, width: 140 }} value={tipoCoord} onChange={e => setTipoCoord(e.target.value)}>
                      <option value="admin">Admin por nombre</option>
                      <option value="interino">Interino (especialidad)</option>
                    </select>
                  </div>

                  {tipoCoord === "admin" ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minWidth: 180 }}>
                      <label style={{ fontSize: 12, color: "#666" }}>Admin</label>
                      <select style={styles.input} value={adminCoordSel} onChange={e => setAdminCoordSel(e.target.value)}>
                        <option value="">Seleccioná admin...</option>
                        {admins.map(e => (
                          <option key={e.id} value={e.id}>{e.apellido}, {e.nombre}</option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minWidth: 180 }}>
                      <label style={{ fontSize: 12, color: "#666" }}>Especialidad del interino</label>
                      <select style={styles.input} value={espCoordSel} onChange={e => setEspCoordSel(e.target.value)}>
                        <option value="MONTAJE">MONTAJE</option>
                        <option value="MOTORES">MOTORES</option>
                        <option value="AVIONICA">AVIONICA</option>
                      </select>
                    </div>
                  )}

                  <button
                    style={{ ...styles.boton, background: "#880e4f", width: mobile ? "100%" : "auto" }}
                    onClick={handleGuardarCoordinador}
                    disabled={guardandoCoord}
                  >
                    {guardandoCoord ? "Guardando..." : "Asignar"}
                  </button>
                </div>

                {mensajeCoord && (
                  <p style={{ color: mensajeCoord.startsWith("✓") ? "#27ae60" : "#e74c3c", fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
                    {mensajeCoord}
                  </p>
                )}
              </div>

              {/* Lista del mes completo */}
              <div style={styles.card}>
                <h2 style={styles.cardTitle}>
                  Días del mes
                  <span style={{ fontSize: 12, fontWeight: 400, color: "#999", marginLeft: 8 }}>
                    {Object.keys(coordinadoresMes).length}/{diasDelMes} asignados
                  </span>
                </h2>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {todosDias.map(d => {
                    const coord = coordinadoresMes[d];
                    const fecha = new Date(coordAnio, coordMes - 1, d);
                    const nombreDia = fecha.toLocaleString("es-AR", { weekday: "short" });
                    const turnoDelDia = getTurnoParaDia(fecha);
                    const COLORES_COORD_TURNO = {
                      mañana: { bg: "#fff8e1", color: "#856404", emoji: "☀️" },
                      tarde: { bg: "#e8f5e9", color: "#1e8449", emoji: "🌅" },
                      noche: { bg: "#e8eaf6", color: "#283593", emoji: "🌙" },
                      franco: { bg: "#f5f5f5", color: "#999", emoji: "—" },
                    };
                    const ct = COLORES_COORD_TURNO[turnoDelDia] || COLORES_COORD_TURNO.franco;
                    const pasado = esPasado(d);
                    const hoyFlag = esHoy(d);

                    let labelCoord = null;
                    if (coord) {
                      if (coord.tipo === "admin") {
                        const emp = mapaEmpleados[coord.adminId];
                        labelCoord = emp ? `${emp.apellido}, ${emp.nombre}` : "Admin";
                      } else {
                        labelCoord = `Interino — ${LABEL_ESP[coord.especialidad] || coord.especialidad}`;
                      }
                    }

                    return (
                      <div key={d} style={{
                        display: "flex", alignItems: "center", gap: 10,
                        flexWrap: "wrap",
                        padding: "8px 12px", borderRadius: 8,
                        background: hoyFlag ? "#fdf2f2" : coord ? "white" : "#fef9e7",
                        border: `1px solid ${hoyFlag ? "#c0392b" : coord ? "#eee" : "#f39c12"}`,
                        opacity: pasado ? 0.6 : 1,
                      }}>
                        <div style={{ minWidth: 130, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span style={{
                            fontWeight: 700, fontSize: 14,
                            color: pasado ? "#aaa" : hoyFlag ? "#c0392b" : "#1a1a2e",
                            textDecoration: pasado ? "line-through" : "none",
                          }}>
                            {d}
                          </span>
                          <span style={{ fontSize: 12, color: "#aaa", textTransform: "capitalize" }}>{nombreDia}</span>
                          {turnoDelDia !== "franco" && (
                            <span style={{
                              fontSize: 11, fontWeight: 600, padding: "1px 7px", borderRadius: 5,
                              background: ct.bg, color: ct.color,
                            }}>
                              {ct.emoji} {turnoDelDia}
                            </span>
                          )}
                          {hoyFlag && <span style={{ fontSize: 11, color: "#c0392b", fontWeight: 700 }}>Hoy</span>}
                        </div>

                        <div style={{ flex: 1 }}>
                          {coord ? (
                            <span style={{
                              fontSize: 13, fontWeight: 600,
                              color: coord.tipo === "admin" ? "#880e4f" : "#e65100",
                              background: coord.tipo === "admin" ? "#fce4ec" : "#fff3e0",
                              padding: "2px 10px", borderRadius: 6,
                              border: `1px solid ${coord.tipo === "admin" ? "#e91e63" : "#ff9800"}`,
                            }}>
                              ⭐ {labelCoord}
                            </span>
                          ) : turnoDelDia !== "franco" ? (
                            <span style={{ fontSize: 12, color: "#f39c12", fontWeight: 600 }}>
                              Sin asignar
                            </span>
                          ) : null}
                        </div>

                        {(coord || turnoDelDia !== "franco") && (
                          <button
                            style={{
                              fontSize: 12, padding: "4px 10px", borderRadius: 6,
                              background: "transparent", border: "1px solid #ddd",
                              color: "#666", cursor: "pointer",
                            }}
                            onClick={() => {
                              setDiaCoordSel(String(d));
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                          >
                            {coord ? "Cambiar" : "Asignar"}
                          </button>
                        )}

                        {coord && (
                          <button
                            style={{ ...styles.botonEliminar, fontSize: 12, padding: "4px 10px" }}
                            onClick={() => handleQuitarCoordinador(d)}
                          >
                            Quitar
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Resumen del mes — solo admins, solo para admins */}
              {Object.keys(resumenCoord).length > 0 && (
                <div style={styles.card}>
                  <h2 style={styles.cardTitle}>📊 Resumen acumulado de coordinaciones</h2>
                  <p style={{ fontSize: 12, color: "#999", marginBottom: 12, fontStyle: "italic" }}>
                    Total histórico de días coordinados por cada admin.
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {Object.entries(resumenCoord)
                      .sort((a, b) => b[1] - a[1])
                      .map(([uid, count]) => {
                        const emp = mapaEmpleados[uid];
                        if (!emp) return null;
                        const max = Math.max(...Object.values(resumenCoord));
                        const pct = max > 0 ? Math.round((count / max) * 100) : 0;
                        return (
                          <div key={uid} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <span style={{ fontSize: 13, fontWeight: 600, color: "#1a1a2e", minWidth: 160 }}>
                              {emp.apellido}, {emp.nombre}
                            </span>
                            <div style={{ flex: 1, height: 8, background: "#f0f2f5", borderRadius: 4, overflow: "hidden" }}>
                              <div style={{ width: `${pct}%`, height: "100%", background: "#880e4f", borderRadius: 4 }} />
                            </div>
                            <span style={{ fontSize: 13, fontWeight: 700, color: "#880e4f", minWidth: 40, textAlign: "right" }}>
                              {count} días
                            </span>
                          </div>
                        );
                      })
                    }
                  </div>
                </div>
              )}
            </>
          );
        })()}

        {seccion === "cuenta" && (
          <div style={styles.card}>
            <h2 style={styles.cardTitle}>🔑 Mi cuenta</h2>
            {empleadoActual && (
              <p style={{ color: "#666", marginBottom: 16, fontSize: 14 }}>
                <strong>{empleadoActual.apellido}, {empleadoActual.nombre}</strong>
              </p>
            )}
            <div style={{ ...styles.ratioBox, flexWrap: "wrap", gap: 8 }}>
              <span style={styles.ratioTitulo}>🔔 Notificaciones</span>
              <span style={{
                fontSize: 13, fontWeight: 700,
                color: permisoNotif === "granted" ? "#27ae60" : permisoNotif === "default" ? "#f39c12" : "#e74c3c",
              }}>
                {permisoNotif === "granted" ? "Activadas en este dispositivo"
                  : permisoNotif === "default" ? "Sin activar"
                    : permisoNotif === "denied" ? "Bloqueadas"
                      : "No disponibles en este navegador"}
              </span>
              {(permisoNotif === "default" || permisoNotif === "granted") && (
                <button
                  style={{ background: "#3f51b5", color: "white", border: "none", padding: "8px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: "pointer" }}
                  onClick={activarNotificaciones}
                  disabled={activandoNotif}
                >
                  {activandoNotif ? "..." : permisoNotif === "granted" ? "Volver a registrar" : "Activar"}
                </button>
              )}
            </div>
            {mensajeNotif && (
              <p style={{ fontSize: 13, marginBottom: 8, color: mensajeNotif.startsWith("✓") ? "#27ae60" : "#e74c3c", fontWeight: 500 }}>
                {mensajeNotif}
              </p>
            )}
            {permisoNotif === "denied" && (
              <p style={{ fontSize: 12, color: "#666", marginBottom: 8 }}>
                Para activarlas: en Chrome tocá el candado 🔒 (o los tres puntos → Configuración del sitio) → Notificaciones → Permitir, y volvé a abrir la app.
              </p>
            )}
            {ratioPropio && (
              <div style={styles.ratioBox}>
                <span style={styles.ratioTitulo}>📊 Mis asistencias</span>
                <span style={{
                  ...styles.ratioNumero,
                  color: ratioPropio.asignados === 0 ? "#999"
                    : ratioPropio.confirmados === ratioPropio.asignados ? "#27ae60"
                      : ratioPropio.confirmados === 0 ? "#e74c3c"
                        : "#f39c12",
                }}>
                  {ratioPropio.confirmados} confirmadas / {ratioPropio.asignados} asignadas
                </span>
              </div>
            )}
            <h3 style={{ fontSize: 15, fontWeight: 700, color: "#1a1a2e", margin: "20px 0 12px" }}>
              Cambiar contraseña
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 12, maxWidth: 400 }}>
              <input style={styles.input} type="password" placeholder="Contraseña actual" value={passActual} onChange={e => setPassActual(e.target.value)} />
              <input style={styles.input} type="password" placeholder="Nueva contraseña" value={passNueva} onChange={e => setPassNueva(e.target.value)} />
              <input style={styles.input} type="password" placeholder="Repetir nueva contraseña" value={passConfirm} onChange={e => setPassConfirm(e.target.value)} />
              {mensajePass && (
                <p style={{ color: mensajePass.startsWith("✓") ? "#27ae60" : "#e74c3c", fontWeight: 500, fontSize: 14 }}>
                  {mensajePass}
                </p>
              )}
              <button style={{ ...styles.boton, background: "#1a1a2e" }} onClick={cambiarPassword} disabled={loadingPass}>
                {loadingPass ? "Guardando..." : "Cambiar contraseña"}
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}

const styles = {
  container: { minHeight: "100vh", background: "#f0f2f5" },
  banner: {
    background: "#e8f4fd", border: "1px solid #3f51b5", color: "#283293",
    padding: "12px 16px", textAlign: "center", fontSize: 14, fontWeight: 600, cursor: "pointer",
  },
  header: {
    background: "#c0392b", color: "white", padding: "12px 16px",
    display: "flex", justifyContent: "space-between", alignItems: "center",
  },
  title: { fontSize: 20, fontWeight: 800 },
  logout: {
    background: "transparent", border: "1px solid white", color: "white",
    padding: "6px 12px", borderRadius: 8, fontSize: 13, cursor: "pointer",
  },
  campanaBtn: {
    position: "relative", background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.4)",
    borderRadius: 8, padding: "6px 10px", fontSize: 18, cursor: "pointer", color: "white",
    display: "flex", alignItems: "center",
  },
  campanaBadge: {
    position: "absolute", top: -6, right: -6,
    background: "#f39c12", color: "white", fontSize: 10, fontWeight: 800,
    borderRadius: "50%", width: 18, height: 18,
    display: "flex", alignItems: "center", justifyContent: "center",
    border: "2px solid #c0392b",
  },
  campanaPanel: {
    position: "absolute", top: "calc(100% + 8px)", right: 0,
    width: 320, maxHeight: 420, background: "white",
    borderRadius: 12, boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
    zIndex: 1000, overflow: "hidden", border: "1px solid #e8eaf6",
  },
  campanaPanelHeader: {
    padding: "12px 14px", borderBottom: "1px solid #f0f2f5",
    display: "flex", justifyContent: "space-between", alignItems: "center",
    background: "#f8f9ff",
  },
  campanaSinAvisos: { padding: 20, textAlign: "center", color: "#aaa", fontSize: 13 },
  campanaLista: { overflowY: "auto", maxHeight: 360 },
  campanaItem: { padding: "12px 14px", borderBottom: "1px solid #f0f2f5" },
  avisoItem: {
    background: "#f8f9ff", border: "1px solid #e8eaf6", borderRadius: 8, padding: "10px 14px",
  },
  tabs: {
    display: "flex", background: "white",
    borderBottom: "2px solid #f0f2f5", padding: "0 8px", overflowX: "auto",
  },
  tab: {
    padding: "12px 14px", border: "none", background: "transparent",
    fontSize: 13, color: "#666", borderBottom: "3px solid transparent",
    marginBottom: -2, whiteSpace: "nowrap", cursor: "pointer",
  },
  tabActivo: { color: "#c0392b", fontWeight: 700, borderBottom: "3px solid #c0392b" },
  tabAlerta: { color: "#3f51b5", fontWeight: 700 },
  content: { padding: 16, maxWidth: 1000, margin: "0 auto" },
  card: {
    background: "white", borderRadius: 12, padding: 16, marginBottom: 16,
    boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
  },
  cardTitle: { fontSize: 16, fontWeight: 700, marginBottom: 14, color: "#1a1a2e" },
  grid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 },
  input: {
    padding: "10px 14px", borderRadius: 8, border: "1px solid #ddd",
    fontSize: 15, outline: "none", background: "white", color: "#1a1a2e",
    width: "100%", boxSizing: "border-box",
  },
  boton: {
    background: "#c0392b", color: "white", border: "none",
    padding: "12px 24px", borderRadius: 8, fontSize: 15, fontWeight: 600, cursor: "pointer",
  },
  botonSecundario: {
    background: "#1a1a2e", color: "white", border: "none",
    padding: "6px 12px", borderRadius: 6, fontSize: 13, cursor: "pointer",
  },
  botonEliminar: {
    background: "#e74c3c", color: "white", border: "none",
    padding: "6px 12px", borderRadius: 6, fontSize: 13, cursor: "pointer",
  },
  botonVerMas: {
    width: "100%", marginTop: 10, padding: "8px", borderRadius: 8,
    border: "1px solid #ddd", background: "white", fontSize: 13,
    color: "#666", cursor: "pointer",
  },
  mensajeOk: { marginBottom: 12, color: "#27ae60", fontWeight: 500 },
  aviso: {
    background: "#fef9e7", border: "1px solid #f39c12",
    borderRadius: 8, padding: 16, color: "#856404", fontSize: 15,
  },
  empleadoRow: {
    display: "flex", justifyContent: "space-between",
    padding: "12px 0", borderBottom: "1px solid #f0f2f5",
  },
  empleadoNombre: { fontWeight: 600, fontSize: 14 },
  empleadoEmail: { color: "#666", fontSize: 13, marginTop: 2 },
  badgeAdmin: {
    background: "#c0392b", color: "white", fontSize: 11, fontWeight: 700,
    padding: "2px 8px", borderRadius: 4,
  },
  rowBotones: { display: "flex", gap: 8 },
  estadoRow: { display: "flex", alignItems: "center", gap: 16 },
  estadoBadge: { padding: "10px 16px", borderRadius: 8, fontWeight: 600, fontSize: 14, flex: 1 },
  resumenCol: { border: "1px solid #eee", borderRadius: 10, overflow: "hidden" },
  resumenHeader: {
    background: "#f0f2f5", padding: "10px 14px",
    display: "flex", justifyContent: "space-between", alignItems: "center",
    borderBottom: "1px solid #eee",
  },
  resumenTitulo: { fontSize: 14, fontWeight: 700, color: "#1a1a2e" },
  resumenCount: {
    background: "#1a1a2e", color: "white", fontSize: 12,
    padding: "2px 8px", borderRadius: 12, fontWeight: 600,
  },
  resumenFila: { padding: "10px 14px", borderBottom: "1px solid #f5f5f5" },
  resumenNombre: { fontWeight: 600, fontSize: 14, color: "#1a1a2e", marginBottom: 6 },
  resumenDias: { display: "flex", flexWrap: "wrap", gap: 4 },
  resumenChip: { fontSize: 12, padding: "2px 8px", borderRadius: 6, fontWeight: 500 },
  solicitudCard: { border: "1px solid #e8eaf6", borderRadius: 10, padding: 12, background: "#f8f9ff" },
  solicitudInfo: { marginBottom: 8 },
  solicitudTitulo: { fontSize: 13, color: "#1a1a2e", marginBottom: 6 },
  solicitudDetalle: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" },
  solicitudDia: { display: "flex", flexDirection: "column", gap: 2 },
  solicitudLabel: { fontSize: 11, color: "#666", fontWeight: 600, textTransform: "uppercase" },
  solicitudValor: { fontSize: 13, color: "#1a1a2e", fontWeight: 700 },
  solicitudFlecha: { fontSize: 18, color: "#3f51b5", fontWeight: 700 },
  solicitudBotones: { display: "flex", gap: 8 },
  botonAceptar: {
    background: "#27ae60", color: "white", border: "none",
    padding: "8px 16px", borderRadius: 8, fontSize: 14, fontWeight: 600, cursor: "pointer",
  },
  botonRechazar: {
    background: "transparent", color: "#e74c3c", border: "1px solid #e74c3c",
    padding: "8px 16px", borderRadius: 8, fontSize: 14, cursor: "pointer",
  },
  diasSelectorRow: { display: "flex", gap: 8, marginBottom: 8, flexWrap: "wrap" },
  diaBtn: {
    display: "flex", flexDirection: "column", alignItems: "center",
    padding: "10px 16px", borderRadius: 10, border: "1px solid #ddd",
    background: "white", cursor: "pointer", minWidth: 70, gap: 2,
  },
  diaBtnActivo: { background: "#1a1a2e", color: "white", border: "1px solid #1a1a2e" },
  asistenciaFila: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "10px 14px", borderRadius: 8,
  },
  ratioBox: {
    background: "#f0f2f5", borderRadius: 10, padding: "14px 18px",
    display: "flex", justifyContent: "space-between", alignItems: "center",
    marginBottom: 8,
  },
  ratioTitulo: { fontSize: 14, fontWeight: 600, color: "#1a1a2e" },
  ratioNumero: { fontSize: 15, fontWeight: 700 },
};