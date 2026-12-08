// Estado compartido: un solo documento { v, at, data } donde data guarda las claves pp.* de la app.
// GET  /api/state?v=N  -> 204 si no hay cambios desde la versión N; si no, el documento completo.
// POST /api/state      -> { set:{clave:valor}, del:[clave], replace:{...}, v:N }  (captura y dueño)
//   Las claves pp.dir.* (gerencia) las leen todos y solo las escribe el dueño (o captura si no hay rol dueño).
//   Las claves pp.own.* son privadas del dueño: GET no las entrega a otros roles; set/del de esas claves da 403
//   a quien no es dueño; replace de captura conserva las pp.own.* que ya existen y ignora las que traiga.
//   v = versión que el cliente tenía al armar el cambio. Si no es la inmediata anterior, la respuesta trae
//   stale:true y el cliente descarga el estado completo. La respuesta siempre trae { v, at, idx } con los
//   índices de días recalculados aquí (idx.pp.dates, idx.pp.asisDates, idx.pp.relojDates).
// Antes del primer cambio de cada día se guarda una copia en snap/AAAA-MM-DD.
import { verify, json, configured, noConfig, LOCAL_KEYS, esClaveDueno, sinClavesDueno, puedeEscribir, esClaveDir, puedeDir, duenoActivo } from "../lib/auth.mjs";
import { store, EMPTY } from "../lib/store.mjs";
import { recalcIdx } from "../lib/indices.mjs";

const MAX = 8 * 1024 * 1024;
const valida = (k, v) => typeof k === "string" && k.startsWith("pp.") && !LOCAL_KEYS.has(k) && typeof v === "string" && k.length < 200;

export default async (req) => {
  if (!configured()) return noConfig();
  const who = verify(req);
  if (!who) return json({ error: "Sesión no válida o vencida" }, 401);
  const s = store();

  if (req.method === "GET") {
    const st = (await s.get("state", { type: "json" })) || EMPTY();
    const v = new URL(req.url).searchParams.get("v");
    if (v !== null && Number(v) === st.v) return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
    const own = duenoActivo();
    return json(who.r === "owner" ? { ...st, own } : { ...st, own, data: sinClavesDueno(st.data) });
  }

  if (req.method === "POST") {
    if (!puedeEscribir(who)) return json({ error: "Tu acceso es de consulta: no puede guardar cambios" }, 403);
    const raw = await req.text();
    if (raw.length > MAX) return json({ error: "La información enviada es demasiado grande" }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "Solicitud inválida" }, 400); }
    const dueno = who.r === "owner";
    const tocaDueno = (body.set && typeof body.set === "object" && Object.keys(body.set).some(esClaveDueno)) ||
      (Array.isArray(body.del) && body.del.some(esClaveDueno));
    if (!dueno && tocaDueno) return json({ error: "Esas claves son privadas del dueño: tu acceso no puede guardarlas ni borrarlas" }, 403);
    const dir = puedeDir(who);
    const tocaDir = (body.set && typeof body.set === "object" && Object.keys(body.set).some(esClaveDir)) ||
      (Array.isArray(body.del) && body.del.some(esClaveDir));
    if (!dir && tocaDir) return json({ error: "Esa lista la cambia solo el dueño: tu acceso puede verla pero no modificarla" }, 403);
    const st = (await s.get("state", { type: "json" })) || EMPTY();
    const dia = new Date().toISOString().slice(0, 10);
    if (st.v > 0 && !(await s.getMetadata(`snap/${dia}`))) await s.setJSON(`snap/${dia}`, st);
    if (body.replace && typeof body.replace === "object") {
      const propias = Object.fromEntries(Object.entries(st.data || {}).filter(([k]) => (!dueno && esClaveDueno(k)) || (!dir && esClaveDir(k))));
      st.data = propias;   // captura conserva las privadas del dueño; el dueño reemplaza todo
      for (const [k, v] of Object.entries(body.replace)) if (valida(k, v) && (dueno || !esClaveDueno(k)) && (dir || !esClaveDir(k))) st.data[k] = v;
    }
    if (body.set && typeof body.set === "object") for (const [k, v] of Object.entries(body.set)) if (valida(k, v)) st.data[k] = v;
    if (Array.isArray(body.del)) for (const k of body.del) if (typeof k === "string") delete st.data[k];
    const idx = recalcIdx(st.data);
    Object.assign(st.data, idx);
    const stale = Number.isInteger(body.v) && body.v !== (st.v || 0);   // el cliente no tenía la versión inmediata anterior
    st.v = (st.v || 0) + 1;
    st.at = new Date().toISOString();
    await s.setJSON("state", st);
    return json({ v: st.v, at: st.at, idx, ...(stale ? { stale: true } : {}) });
  }
  return json({ error: "Método no permitido" }, 405);
};
export const config = { path: "/api/state" };
