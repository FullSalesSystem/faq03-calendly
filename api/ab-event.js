// /api/ab-event: grava o teste A/B da agenda do Playbook (FAQ-03) no Supabase.
// Arquivo IGUAL nos dois repositórios (faq03-calendly e faq03-calendly-semi). Função da Vercel (Node).
// Sistema AUXILIAR: não toca no pixel, no CRM, no agendamento nem na tabela de leads.
//
// Recebe do ab.js (sendBeacon) dois eventos:
//   exposed -> 1 linha por visitante
//   agendou -> marca o primeiro agendamento
// Grava pela função public.faq03_agenda_ab_registrar, que só o service_role executa.
// Segredos (Vercel > Settings > Environment Variables, Production): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// Se o Supabase falhar, responde 204 do mesmo jeito: o teste nunca atrapalha a página.

const EXPERIMENTO = 'faq03-agenda-m-202611';
const VERSOES = ['A', 'M'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const txt = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

async function corpo(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const partes = [];
  for await (const p of req) partes.push(p);
  return JSON.parse(Buffer.concat(partes).toString('utf8') || '{}');
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }

  let b = {};
  try { b = await corpo(req); } catch (e) { res.statusCode = 400; return res.end(); }

  const evento = txt(b.e, 10);
  const id = txt(b.id, 36).toLowerCase();
  const v = txt(b.v, 1).toUpperCase();
  const perfil = txt(b.p, 12);
  if (!['exposed', 'agendou'].includes(evento) || !UUID_RE.test(id) || !VERSOES.includes(v) || !['qualificado', 'semi'].includes(perfil)) {
    res.statusCode = 400; return res.end();
  }

  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) { console.error('[ab-agenda] supabase_nao_configurado'); res.statusCode = 204; return res.end(); }

  try {
    const r = await fetch(url + '/rest/v1/rpc/faq03_agenda_ab_registrar', {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_experiment: EXPERIMENTO, p_evento: evento, p_visitor_id: id, p_variant: v, p_perfil: perfil,
        p_sid: txt(b.sid, 80) || null,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) console.error('[ab-agenda]', evento, 'http_' + r.status);
  } catch (err) {
    console.error('[ab-agenda]', evento, err && err.message ? err.message : 'falha');
  }
  res.statusCode = 204;
  return res.end();
};
