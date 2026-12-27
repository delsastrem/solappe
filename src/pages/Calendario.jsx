import { useState, useEffect, useRef } from "react";
import { db, auth } from "../firebase";
import { collection, getDocs, addDoc, query, where, doc, getDoc } from "firebase/firestore";
import { getTurnoParaDia } from "../utils/distribucion";
import { getCoordinadoresMes } from "../utils/coordinadores";
import html2canvas from "html2canvas";

const COLORES_TURNO = {
  mañana: { bg: "#fff8e1", border: "#f39c12", texto: "#856404", label: "☀️ Mañana" },
  tarde: { bg: "#e8f5e9", border: "#27ae60", texto: "#1e8449", label: "🌅 Tarde" },
  noche: { bg: "#e8eaf6", border: "#3f51b5", texto: "#283593", label: "🌙 Noche" },
  franco: { bg: "#f5f5f5", border: "#ccc", texto: "#999", label: "Franco" },
};

// Día excluido del reparto (ej: 1/1, todos entran 21hs del día anterior)
const COLOR_EXCEPCION = { bg: "#fffbea", border: "#f1c40f", texto: "#b7791f", label: "Sin reparto" };

const LABEL_ESP = { MONTAJE: "Montaje", MOTORES: "Motores", AVIONICA: "Avionica" };

const isMobile = () => window.innerWidth < 640;

export default function Calendario({ esAdmin, solicitudesEnviadas = [], solicitudesPendientes = [] }) {
  const [asignaciones, setAsignaciones] = useState([]);
  const [empleados, setEmpleados] = useState({});
  const [asistencias, setAsistencias] = useState({});
  const [coordinadores, setCoordinadores] = useState({});
  const [excepciones, setExcepciones] = useState({}); // { "2027-1": [{dia, leyenda}] }
  const [vista, setVista] = useState(isMobile() ? "lista" : "calendario");
  const [mobile, setMobile] = useState(isMobile());
  const [descargando, setDescargando] = useState(false);

  const [modalCambio, setModalCambio] = useState(null);
  const [paso, setPaso] = useState(1);
  const [compSeleccionado, setCompSeleccionado] = useState("");
  const [diaCompSeleccionado, setDiaCompSeleccionado] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [mensajeCambio, setMensajeCambio] = useState("");

  const calendarioRef = useRef(null);
  const user = auth.currentUser;
  const ahora = new Date();
  const [mes, setMes] = useState(ahora.getMonth() + 1);
  const [anio, setAnio] = useState(ahora.getFullYear());

  const nombreMes = new Date(anio, mes - 1, 1)
    .toLocaleString("es-AR", { month: "long", year: "numeric" });

  useEffect(() => {
    const handleResize = () => {
      const m = isMobile();
      setMobile(m);
      if (m) setVista("lista");
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    cargarAsignaciones();
    cargarAsistencias();
    cargarCoordinadores();
  }, [mes, anio]);

  useEffect(() => {
    cargarAsistencias();
  }, []);

  // Días excluidos del reparto (con su leyenda), cargados una vez
  useEffect(() => {
    const cargarExcepciones = async () => {
      try {
        const snap = await getDoc(doc(db, "config", "excepciones"));
        if (snap.exists()) setExcepciones(snap.data());
      } catch (e) {
        console.error("No se pudieron cargar las excepciones:", e);
      }
    };
    cargarExcepciones();
  }, []);

  useEffect(() => {
    const cargarEmpleados = async () => {
      const snap = await getDocs(collection(db, "empleados"));
      const mapa = {};
      snap.docs.forEach(d => { mapa[d.id] = d.data(); });
      setEmpleados(mapa);
    };
    cargarEmpleados();
  }, []);

  const cargarAsignaciones = async () => {
    const snap = await getDocs(collection(db, "asignaciones"));
    const lista = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(a => a.mes === mes && a.anio === anio);
    setAsignaciones(lista);
  };

  const cargarAsistencias = async () => {
    const snap = await getDocs(collection(db, "asistencias"));
    const mapa = {};
    snap.docs.forEach(d => { mapa[d.id] = d.data(); });
    setAsistencias(mapa);
  };

  const cargarCoordinadores = async () => {
    const mapa = await getCoordinadoresMes(anio, mes);
    setCoordinadores(mapa);
  };

  const estaConfirmado = (dia, empleadoId) => {
    const key = `${anio}-${mes}-${dia}_${empleadoId}`;
    return asistencias[key]?.confirmado === true;
  };

  const getReemplazantes = (dia) => {
    const prefix = `${anio}-${mes}-${dia}_`;
    return Object.entries(asistencias)
      .filter(([k, v]) => k.startsWith(prefix) && v.esReemplazante === true)
      .map(([, v]) => v);
  };

  const tieneSolicitudPendiente = (dia, empleadoId) => {
    const todasPendientes = [...solicitudesEnviadas, ...solicitudesPendientes];
    return todasPendientes.some(s =>
      (s.solicitanteId === empleadoId || s.receptorId === empleadoId) &&
      ((s.diaOrigen === dia && s.mesOrigen === mes && s.anioOrigen === anio) ||
        (s.diaDestino === dia && s.mesDestino === mes && s.anioDestino === anio))
    );
  };

  const mapaDias = {};
  asignaciones.forEach(asig => {
    asig.dias.forEach(d => {
      const fecha = new Date(d.fecha);
      const dia = fecha.getDate();
      if (!mapaDias[dia]) mapaDias[dia] = [];
      mapaDias[dia].push({
        empleadoId: asig.empleadoId,
        turno: d.turno,
        label: d.label,
        asigId: asig.id,
      });
    });
  });

  const diasDelMes = new Date(anio, mes, 0).getDate();
  const primerDia = new Date(anio, mes - 1, 1).getDay();
  const primerLunes = primerDia === 0 ? 6 : primerDia - 1;

  const cambiarMes = (delta) => {
    let nuevoMes = mes + delta;
    let nuevoAnio = anio;
    if (nuevoMes > 12) { nuevoMes = 1; nuevoAnio++; }
    if (nuevoMes < 1) { nuevoMes = 12; nuevoAnio--; }
    setMes(nuevoMes);
    setAnio(nuevoAnio);
  };

  const getDiaInfo = (dia) => {
    const fecha = new Date(anio, mes - 1, dia);
    const turno = getTurnoParaDia(fecha);
    const asignados = mapaDias[dia] || [];
    const excepcion = (excepciones[`${anio}-${mes}`] || []).find(x => x.dia === dia) || null;
    return { turno, asignados, excepcion };
  };

  const diasDelComp = compSeleccionado
    ? Object.entries(mapaDias)
      .flatMap(([dia, asigs]) =>
        asigs
          .filter(a => a.empleadoId === compSeleccionado)
          .map(a => ({ dia: parseInt(dia), ...a }))
      )
      .filter(d => !mapaDias[d.dia]?.some(a => a.empleadoId === user?.uid))
    : [];

  const compañerosDisponibles = Object.entries(empleados)
    .filter(([id]) => {
      if (id === user?.uid) return false;
      const diasComp = Object.entries(mapaDias)
        .flatMap(([dia, asigs]) =>
          asigs.filter(a => a.empleadoId === id).map(a => parseInt(dia))
        )
        .filter(dia => !mapaDias[dia]?.some(a => a.empleadoId === user?.uid));
      return diasComp.length > 0;
    })
    .sort(([, a], [, b]) => a.apellido.localeCompare(b.apellido));

  const abrirModal = (diaOrigen, turnoOrigen, labelOrigen, asigId) => {
    if (esAdmin) return;
    setModalCambio({ diaOrigen, turnoOrigen, labelOrigen, asigId });
    setPaso(1);
    setCompSeleccionado("");
    setDiaCompSeleccionado(null);
    setMensajeCambio("");
  };

  const cerrarModal = () => {
    setModalCambio(null);
    setPaso(1);
    setCompSeleccionado("");
    setDiaCompSeleccionado(null);
    setMensajeCambio("");
  };

  const enviarSolicitud = async () => {
    if (!diaCompSeleccionado) return;
    setEnviando(true);
    try {
      // Verificar que no exista ya una solicitud pendiente del solicitante para ese día
      const snapExistentes = await getDocs(
        query(
          collection(db, "solicitudesCambio"),
          where("solicitanteId", "==", user.uid),
          where("estado", "==", "pendiente"),
          where("diaOrigen", "==", modalCambio.diaOrigen),
          where("mesOrigen", "==", mes),
          where("anioOrigen", "==", anio)
        )
      );

      if (!snapExistentes.empty) {
        setMensajeCambio("⚠️ Ya tenés una solicitud pendiente para ese día. Cancelala antes de enviar una nueva.");
        setEnviando(false);
        return;
      }

      // Verificar que el RECEPTOR no esté ya asignado el día que va a recibir (día origen)
      const receptorYaEnOrigen = mapaDias[modalCambio.diaOrigen]?.some(
        a => a.empleadoId === compSeleccionado
      );
      if (receptorYaEnOrigen) {
        setMensajeCambio("⚠️ Tu compañero ya está asignado ese día. No se puede hacer este cambio.");
        setEnviando(false);
        return;
      }

      // Verificar que el SOLICITANTE no esté ya asignado el día que va a tomar (día destino)
      const yoYaEnDestino = mapaDias[diaCompSeleccionado.dia]?.some(
        a => a.empleadoId === user.uid
      );
      if (yoYaEnDestino) {
        setMensajeCambio("⚠️ Ya estás asignado ese día. No se puede hacer este cambio.");
        setEnviando(false);
        return;
      }

      await addDoc(collection(db, "solicitudesCambio"), {
        solicitanteId: user.uid,
        receptorId: compSeleccionado,
        diaOrigen: modalCambio.diaOrigen,
        turnoOrigen: modalCambio.turnoOrigen,
        labelOrigen: modalCambio.labelOrigen,
        asigIdOrigen: modalCambio.asigId,
        mesOrigen: mes,
        anioOrigen: anio,
        diaDestino: diaCompSeleccionado.dia,
        turnoDestino: diaCompSeleccionado.turno,
        labelDestino: diaCompSeleccionado.label,
        asigIdDestino: diaCompSeleccionado.asigId,
        mesDestino: mes,
        anioDestino: anio,
        estado: "pendiente",
        creadoEn: new Date().toISOString(),
      });
      setMensajeCambio("✓ Solicitud enviada. Tu compañero verá la notificación al ingresar.");
      setPaso(3);
    } catch (err) {
      setMensajeCambio("Error al enviar: " + err.message);
    }
    setEnviando(false);
  };

  const descargarCalendario = async () => {
    if (!calendarioRef.current) return;
    setDescargando(true);
    try {
      const vistaAnterior = vista;
      setVista("calendario");
      await new Promise(r => setTimeout(r, 300));

      const marca = document.createElement("div");
      const fechaActual = new Date().toLocaleString("es-AR", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit"
      });
      marca.style.cssText = "text-align:right;font-size:10px;color:#999;padding:4px 2px;font-family:sans-serif;";
      marca.innerText = `Generado el ${fechaActual} — solAPPe`;
      calendarioRef.current.appendChild(marca);

      const canvas = await html2canvas(calendarioRef.current, {
        backgroundColor: "#ffffff",
        scale: 2,
        useCORS: true,
      });

      calendarioRef.current.removeChild(marca);

      const link = document.createElement("a");
      link.download = `solape-${nombreMes.replace(" ", "-")}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();

      setVista(vistaAnterior);
    } catch (err) {
      alert("Error al descargar: " + err.message);
    }
    setDescargando(false);
  };

  const renderChipCoordinador = (dia, esLista = false) => {
    const coord = coordinadores[dia];
    if (!coord) return null;
    let label = "";
    if (coord.tipo === "admin") {
      const emp = empleados[coord.adminId];
      label = emp ? (esLista ? `${emp.apellido}, ${emp.nombre}` : emp.apellido.substring(0, 8)) : "Admin";
    } else {
      label = `Int. ${LABEL_ESP[coord.especialidad] || coord.especialidad}`;
    }
    return (
      <span style={{
        ...styles.chipEmpleado,
        ...styles.chipCoordinador,
        ...(esLista ? { fontSize: 13 } : {}),
      }}>
        ⭐ {label}
      </span>
    );
  };

  const renderChip = (a, i, dia, esLista = false) => {
    const emp = empleados[a.empleadoId];
    const esMio = user && a.empleadoId === user.uid && !esAdmin;
    const confirmado = estaConfirmado(dia, a.empleadoId);
    const pendiente = tieneSolicitudPendiente(dia, a.empleadoId);
    const nombre = esLista
      ? (emp ? `${emp.apellido}, ${emp.nombre}` : "...")
      : (emp ? emp.apellido.substring(0, 8) : "...");

    return (
      <span
        key={i}
        onClick={() => esMio && abrirModal(
          parseInt(Object.keys(mapaDias).find(d =>
            mapaDias[d].some(x => x.empleadoId === a.empleadoId && x.turno === a.turno && x.label === a.label)
          )),
          a.turno, a.label, a.asigId
        )}
        style={{
          ...styles.chipEmpleado,
          ...(esLista ? { fontSize: 13 } : {}),
          ...(esMio ? styles.chipMio : {}),
          ...(confirmado ? styles.chipConfirmado : {}),
          ...(pendiente ? styles.chipPendiente : {}),
          cursor: esMio ? "pointer" : "default",
        }}
        title={
          pendiente ? "⚠️ Cambio pendiente"
            : esMio ? "Clic para solicitar cambio"
              : confirmado ? "✓ Confirmado"
                : ""
        }
      >
        {confirmado ? "✓ " : ""}{pendiente ? "⚠️ " : ""}{nombre}{esMio && !confirmado && !pendiente ? " 🔄" : ""}
      </span>
    );
  };

  const renderCalendario = () => {
    const celdas = [];
    for (let i = 0; i < primerLunes; i++) {
      celdas.push(<div key={`v${i}`} />);
    }
    for (let dia = 1; dia <= diasDelMes; dia++) {
      const { turno, asignados, excepcion } = getDiaInfo(dia);
      const color = excepcion ? COLOR_EXCEPCION : COLORES_TURNO[turno];
      const esHoy = dia === ahora.getDate() && mes === ahora.getMonth() + 1 && anio === ahora.getFullYear();
      const reemplazantes = getReemplazantes(dia);
      const hayConfirmados = asignados.some(a => estaConfirmado(dia, a.empleadoId)) || reemplazantes.length > 0;
      const chipCoord = renderChipCoordinador(dia, false);

      celdas.push(
        <div key={dia} style={{
          ...styles.celda,
          background: hayConfirmados ? "#f0faf4" : color.bg,
          border: `1.5px solid ${esHoy ? "#c0392b" : hayConfirmados ? "#27ae60" : color.border}`,
          outline: esHoy ? "2px solid #c0392b" : "none",
        }}>
          <div style={styles.celdaHeader}>
            <span style={{ fontWeight: 700, fontSize: 13, color: esHoy ? "#c0392b" : "#1a1a2e" }}>{dia}</span>
            <span style={{ fontSize: 9, color: hayConfirmados ? "#27ae60" : color.texto, fontWeight: 600, lineHeight: 1.2, textAlign: "right" }}>
              {excepcion ? "📌" : turno !== "franco" ? turno : "F"}
            </span>
          </div>
          {excepcion && (
            <div style={{ fontSize: 9, color: "#b7791f", lineHeight: 1.2, marginTop: 2 }}>
              Todos
            </div>
          )}
          {(asignados.length > 0 || reemplazantes.length > 0 || chipCoord) && (
            <div style={styles.asignadosList}>
              {asignados
                .sort((a, b) => a.turno.localeCompare(b.turno))
                .map((a, i) => renderChip(a, i, dia, false))
              }
              {reemplazantes.map((r, i) => {
                const emp = empleados[r.empleadoId];
                return (
                  <span key={`r${i}`} style={{ ...styles.chipEmpleado, ...styles.chipReemplazante }}>
                    🎣 {emp ? emp.apellido.substring(0, 6) : "..."}
                  </span>
                );
              })}
              {chipCoord}
            </div>
          )}
        </div>
      );
    }
    return celdas;
  };

  const renderLista = () => {
    const dias = [];
    for (let dia = 1; dia <= diasDelMes; dia++) {
      const { turno, asignados, excepcion } = getDiaInfo(dia);
      const reemplazantes = getReemplazantes(dia);
      const chipCoord = renderChipCoordinador(dia, true);
      if (asignados.length === 0 && reemplazantes.length === 0 && !chipCoord && !excepcion && turno === "franco") continue;
      const color = excepcion ? COLOR_EXCEPCION : COLORES_TURNO[turno];
      const fecha = new Date(anio, mes - 1, dia);
      const nombreDia = fecha.toLocaleString("es-AR", { weekday: "short" });
      const hayConfirmados = asignados.some(a => estaConfirmado(dia, a.empleadoId)) || reemplazantes.length > 0;

      dias.push(
        <div key={dia} style={{
          ...styles.listaFila,
          borderLeft: `4px solid ${hayConfirmados ? "#27ae60" : color.border}`,
          background: hayConfirmados ? "#f0faf4" : "white",
        }}>
          <div style={styles.listaFecha}>
            <span style={styles.listaDia}>{dia}</span>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={styles.listaNombreDia}>{nombreDia}</span>
              <span style={{ ...styles.listaTurno, color: color.texto, background: color.bg }}>
                {color.label}
              </span>
            </div>
          </div>
          <div style={styles.listaEmpleados}>
            {excepcion && (
              <span style={{ color: "#b7791f", fontSize: 13, fontWeight: 600 }}>📌 {excepcion.leyenda}</span>
            )}
            {asignados.length === 0 && reemplazantes.length === 0 && !chipCoord ? (
              excepcion ? null : <span style={{ color: "#999", fontSize: 13 }}>Sin asignados</span>
            ) : (
              <>
                {asignados
                  .sort((a, b) => a.turno.localeCompare(b.turno))
                  .map((a, i) => renderChip(a, i, dia, true))
                }
                {reemplazantes.map((r, i) => {
                  const emp = empleados[r.empleadoId];
                  return (
                    <span key={`r${i}`} style={{ ...styles.chipEmpleado, ...styles.chipReemplazante, fontSize: 13 }}>
                      🎣 {emp ? `${emp.apellido}, ${emp.nombre}` : "..."}
                    </span>
                  );
                })}
                {chipCoord}
              </>
            )}
          </div>
        </div>
      );
    }
    return dias;
  };

  const renderModal = () => {
    if (!modalCambio) return null;
    return (
      <div style={styles.modalOverlay} onClick={cerrarModal}>
        <div style={styles.modal} onClick={e => e.stopPropagation()}>
          <h3 style={styles.modalTitulo}>🔄 Solicitar cambio de día</h3>
          <div style={styles.modalInfo}>
            <span style={styles.modalLabel}>Tu día:</span>
            <span style={styles.modalValor}>{modalCambio.labelOrigen} — {modalCambio.turnoOrigen}</span>
          </div>
          {paso === 1 && (
            <>
              <p style={styles.modalSubtitulo}>¿Con quién querés cambiar?</p>
              {compañerosDisponibles.length === 0 ? (
                <p style={{ color: "#999", fontSize: 13 }}>No hay compañeros disponibles para cambiar este día.</p>
              ) : (
                <div style={styles.modalLista}>
                  {compañerosDisponibles.map(([id, emp]) => (
                    <button
                      key={id}
                      style={{ ...styles.modalOpcion, ...(compSeleccionado === id ? styles.modalOpcionActiva : {}) }}
                      onClick={() => { setCompSeleccionado(id); setPaso(2); }}
                    >
                      {emp.apellido}, {emp.nombre}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {paso === 2 && (
            <>
              <p style={styles.modalSubtitulo}>
                ¿Qué día de {empleados[compSeleccionado]?.apellido} querés tomar?
              </p>
              {diasDelComp.length === 0 ? (
                <p style={{ color: "#999", fontSize: 13 }}>No hay días disponibles para cambiar con este compañero.</p>
              ) : (
                <div style={styles.modalLista}>
                  {diasDelComp.map((d, i) => {
                    const color = COLORES_TURNO[d.turno];
                    const selec = diaCompSeleccionado?.dia === d.dia && diaCompSeleccionado?.turno === d.turno;
                    return (
                      <button
                        key={i}
                        style={{
                          ...styles.modalOpcion,
                          ...(selec ? styles.modalOpcionActiva : {}),
                          background: selec ? "#1a1a2e" : color.bg,
                          color: selec ? "white" : color.texto,
                          border: `1px solid ${color.border}`,
                        }}
                        onClick={() => setDiaCompSeleccionado(d)}
                      >
                        {d.label} — {d.turno}
                      </button>
                    );
                  })}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                <button style={styles.modalBotonVolver} onClick={() => setPaso(1)}>← Volver</button>
                {diaCompSeleccionado && (
                  <button style={styles.modalBotonEnviar} onClick={enviarSolicitud} disabled={enviando}>
                    {enviando ? "Verificando..." : "Solicitar cambio"}
                  </button>
                )}
              </div>
            </>
          )}
          {paso === 3 && (
            <div style={styles.modalExito}>
              <p style={{ color: mensajeCambio.startsWith("⚠️") ? "#e74c3c" : "#27ae60", fontWeight: 600, fontSize: 15 }}>
                {mensajeCambio}
              </p>
              <button style={styles.modalBotonEnviar} onClick={cerrarModal}>Cerrar</button>
            </div>
          )}
          {paso !== 3 && (
            <button style={styles.modalCerrar} onClick={cerrarModal}>✕</button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div style={styles.container}>
      {renderModal()}
      <div style={styles.navMes}>
        <button style={styles.navBtn} onClick={() => cambiarMes(-1)}>◀</button>
        <h2 style={styles.navTitulo}>{nombreMes}</h2>
        <button style={styles.navBtn} onClick={() => cambiarMes(1)}>▶</button>
      </div>
      <div style={{ display: "flex", justifyContent: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        {!mobile && (
          ["calendario", "lista"].map(v => (
            <button
              key={v}
              style={{ ...styles.toggleBtn, ...(vista === v ? styles.toggleActivo : {}) }}
              onClick={() => setVista(v)}
            >
              {v === "calendario" ? "📅 Calendario" : "📋 Lista"}
            </button>
          ))
        )}
        <button
          style={{ ...styles.toggleBtn, background: "#1a1a2e", color: "white", border: "1px solid #1a1a2e" }}
          onClick={descargarCalendario}
          disabled={descargando}
        >
          {descargando ? "Generando..." : "⬇️ Descargar imagen"}
        </button>
      </div>
      {!esAdmin && (
        <div style={styles.avisocambio}>
          🔄 Tocá tu nombre en el calendario para solicitar un cambio de día
        </div>
      )}
      <div style={styles.leyenda}>
        {Object.entries(COLORES_TURNO).filter(([k]) => k !== "franco").map(([k, v]) => (
          <div key={k} style={styles.leyendaItem}>
            <div style={{ width: 10, height: 10, borderRadius: 3, background: v.border }} />
            <span style={{ fontSize: 12, color: "#555" }}>{v.label}</span>
          </div>
        ))}
        <div style={styles.leyendaItem}>
          <div style={{ width: 10, height: 10, borderRadius: 3, background: "#27ae60" }} />
          <span style={{ fontSize: 12, color: "#555" }}>✓ Confirmado</span>
        </div>
        <div style={styles.leyendaItem}>
          <div style={{ width: 10, height: 10, borderRadius: 3, background: "#3f51b5" }} />
          <span style={{ fontSize: 12, color: "#555" }}>🎣 Reemplazante</span>
        </div>
        <div style={styles.leyendaItem}>
          <div style={{ width: 10, height: 10, borderRadius: 3, background: "#880e4f" }} />
          <span style={{ fontSize: 12, color: "#555" }}>⭐ Coordinador</span>
        </div>
        <div style={styles.leyendaItem}>
          <span style={{ fontSize: 12, color: "#856404" }}>⚠️ Cambio pendiente</span>
        </div>
      </div>
      <div ref={calendarioRef}>
        {vista === "calendario" && !mobile ? (
          <div style={styles.grid}>
            {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(d => (
              <div key={d} style={styles.headerDia}>{d}</div>
            ))}
            {renderCalendario()}
          </div>
        ) : (
          <div style={styles.listaContainer}>
            {renderLista()}
          </div>
        )}
        {(excepciones[`${anio}-${mes}`] || []).map(x => (
          <div key={x.dia} style={{ marginTop: 10, padding: "8px 12px", borderRadius: 8, background: "#fffbea", border: "1px solid #f1c40f", color: "#856404", fontSize: 12 }}>
            📌 <strong>{x.dia}/{mes}:</strong> {x.leyenda}
          </div>
        ))}
      </div>
    </div>
  );
}

const styles = {
  container: { padding: "16px 12px", maxWidth: 1000, margin: "0 auto", boxSizing: "border-box", width: "100%" },
  navMes: { display: "flex", alignItems: "center", justifyContent: "center", gap: 12, marginBottom: 16 },
  navBtn: { background: "#1a1a2e", color: "white", border: "none", borderRadius: 8, padding: "8px 14px", fontSize: 16, cursor: "pointer" },
  navTitulo: { fontSize: 18, fontWeight: 700, color: "#1a1a2e", textTransform: "capitalize", minWidth: 160, textAlign: "center" },
  toggleBtn: { padding: "8px 20px", borderRadius: 8, border: "1px solid #ddd", background: "white", fontSize: 14, color: "#666", cursor: "pointer" },
  toggleActivo: { background: "#1a1a2e", color: "white", border: "1px solid #1a1a2e", fontWeight: 600 },
  avisocambio: { background: "#e8eaf6", border: "1px solid #3f51b5", borderRadius: 8, padding: "8px 14px", fontSize: 13, color: "#283593", textAlign: "center", marginBottom: 12 },
  leyenda: { display: "flex", gap: 12, justifyContent: "center", marginBottom: 12, flexWrap: "wrap" },
  leyendaItem: { display: "flex", alignItems: "center", gap: 5 },
  grid: { display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 },
  headerDia: { textAlign: "center", fontWeight: 700, fontSize: 12, color: "#666", padding: "6px 0" },
  celda: { borderRadius: 6, padding: 4, minHeight: 70, display: "flex", flexDirection: "column", gap: 3 },
  celdaHeader: { display: "flex", justifyContent: "space-between", alignItems: "flex-start" },
  asignadosList: { display: "flex", flexDirection: "column", gap: 2 },
  chipEmpleado: { background: "rgba(0,0,0,0.08)", borderRadius: 4, padding: "1px 4px", fontSize: 10, color: "#333", display: "inline-block" },
  chipMio: { background: "#1a1a2e", color: "white", fontWeight: 600 },
  chipConfirmado: { background: "#d4edda", color: "#1e8449", fontWeight: 600, border: "1px solid #27ae60" },
  chipPendiente: { background: "#fef3cd", color: "#856404", fontWeight: 600, border: "1px solid #f39c12" },
  chipReemplazante: { background: "#cce5ff", color: "#004085", fontWeight: 600, border: "1px solid #3f51b5" },
  chipCoordinador: { background: "#fce4ec", color: "#880e4f", fontWeight: 600, border: "1px solid #e91e63" },
  listaContainer: { display: "flex", flexDirection: "column", gap: 8 },
  listaFila: { background: "white", borderRadius: 8, padding: "10px 12px", display: "flex", alignItems: "center", gap: 12, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" },
  listaFecha: { display: "flex", alignItems: "center", gap: 8, minWidth: 110 },
  listaDia: { fontSize: 20, fontWeight: 800, color: "#1a1a2e", minWidth: 28 },
  listaNombreDia: { fontSize: 12, color: "#555", textTransform: "capitalize" },
  listaTurno: { fontSize: 11, fontWeight: 600, padding: "2px 6px", borderRadius: 6, marginTop: 2 },
  listaEmpleados: { display: "flex", flexWrap: "wrap", gap: 5, flex: 1 },
  modalOverlay: { position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 },
  modal: { background: "white", borderRadius: 16, padding: 24, width: "100%", maxWidth: 420, position: "relative", maxHeight: "80vh", overflowY: "auto" },
  modalTitulo: { fontSize: 18, fontWeight: 800, color: "#1a1a2e", marginBottom: 16 },
  modalInfo: { background: "#f0f2f5", borderRadius: 8, padding: "10px 14px", marginBottom: 16, display: "flex", gap: 8, alignItems: "center" },
  modalLabel: { fontSize: 13, color: "#666", fontWeight: 600 },
  modalValor: { fontSize: 14, color: "#1a1a2e", fontWeight: 700 },
  modalSubtitulo: { fontWeight: 600, color: "#333", marginBottom: 10, fontSize: 14 },
  modalLista: { display: "flex", flexDirection: "column", gap: 8 },
  modalOpcion: { padding: "10px 14px", borderRadius: 8, border: "1px solid #ddd", background: "white", fontSize: 14, textAlign: "left", color: "#333", cursor: "pointer" },
  modalOpcionActiva: { background: "#1a1a2e", color: "white", border: "1px solid #1a1a2e", fontWeight: 600 },
  modalBotonVolver: { padding: "10px 16px", borderRadius: 8, border: "1px solid #ddd", background: "white", fontSize: 14, color: "#666", cursor: "pointer" },
  modalBotonEnviar: { padding: "10px 20px", borderRadius: 8, border: "none", background: "#1a1a2e", color: "white", fontSize: 14, fontWeight: 600, cursor: "pointer", flex: 1 },
  modalExito: { display: "flex", flexDirection: "column", gap: 16, alignItems: "center", padding: "8px 0" },
  modalCerrar: { position: "absolute", top: 12, right: 12, background: "transparent", border: "none", fontSize: 18, color: "#999", cursor: "pointer" },
};