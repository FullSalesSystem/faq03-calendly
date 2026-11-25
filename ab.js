/* Teste A/B da agenda do Playbook (FAQ-03): A (index, 80%) x M (Ingresso premiado, 20%).
   Arquivo IGUAL nos dois repositórios (faq03-calendly e faq03-calendly-semi).
   Carrega no <head>, ANTES do GTM, para quem cai na outra versão trocar de página antes de qualquer evento.
   Sistema AUXILIAR: não toca no pixel, no CRM, no seletor nem no redirecionamento.
   - sorteio no navegador, guardado em localStorage: quem volta vê a mesma versão;
   - ?ab=A / ?ab=M mostra a versão sem contar no teste; robô vê a A e não conta;
   - grava em /api/ab-event: "exposed" ao abrir e "agendou" quando o agendamento dá certo. */
(function () {
  var X = 'faq03-agenda-m-202611';
  var PESOS = { A: 80, M: 20 };
  var PAGINA = { A: '/', M: '/m' };
  var K = 'pb_agenda_ab';

  function uuid() {
    var r = new Uint8Array(16);
    try { crypto.getRandomValues(r); } catch (e) { for (var i = 0; i < 16; i++) r[i] = Math.floor(Math.random() * 256); }
    r[6] = (r[6] & 15) | 64; r[8] = (r[8] & 63) | 128;
    var h = ''; for (var j = 0; j < 16; j++) h += (r[j] + 256).toString(16).slice(1);
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function sorteia() {
    var n = new Uint32Array(1), x;
    try { crypto.getRandomValues(n); x = n[0] / 4294967296; } catch (e) { x = Math.random(); }
    var acc = 0, tot = 0, l;
    for (l in PESOS) tot += PESOS[l];
    for (l in PESOS) { acc += PESOS[l] / tot; if (x < acc) return l; }
    return 'A';
  }

  var q = {}; location.search.replace(/[?&]([^=&]+)=?([^&]*)/g, function (_, k, v) { q[k] = decodeURIComponent(v.replace(/\+/g, ' ')); });
  var forcado = String(q.ab || '').toUpperCase();
  if (!PAGINA[forcado]) forcado = '';
  var robo = navigator.webdriver || /bot|crawl|spider|slurp|headless|lighthouse|facebookexternalhit|preview/i.test(navigator.userAgent || '');

  var s = {};
  try { s = JSON.parse(localStorage.getItem(K) || '{}') || {}; } catch (e) { s = {}; }
  if (s.x !== X || !/^[0-9a-f-]{36}$/.test(s.id || '') || !PAGINA[s.v]) {
    s = { x: X, id: uuid(), v: robo ? 'A' : sorteia() };
    if (!robo) { try { localStorage.setItem(K, JSON.stringify(s)); } catch (e) { /* aba anônima: segue sem guardar */ } }
  }
  var v = forcado || (robo ? 'A' : s.v);
  var aqui = /\/m(\.html)?\/?$/.test(location.pathname) ? 'M' : 'A';

  // caiu na página errada: troca antes de carregar o resto (mesma URL, mesmos parâmetros)
  if (v !== aqui) { location.replace(PAGINA[v] + location.search + location.hash); return; }

  var conta = !forcado && !robo;
  window.PB_AB = { experimento: X, id: s.id, versao: v, conta: conta };

  function envia(evento) {
    if (!conta) return;
    var perfil = window.PB_VARIANTE || (/semi/.test(location.hostname) ? 'semi' : 'qualificado');
    var corpo = JSON.stringify({ e: evento, id: s.id, v: v, p: perfil, sid: q.sid || '' });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon('/api/ab-event', new Blob([corpo], { type: 'application/json' }))) return;
    } catch (e) { /* cai no fetch */ }
    try { fetch('/api/ab-event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, keepalive: true }).catch(function () {}); } catch (e) { /* nada */ }
  }

  document.addEventListener('DOMContentLoaded', function () {
    envia('exposed');
    // "agendou": embrulha a pbAgendou do script.js (o seletor chama pbAgendou quando o CRM confirma).
    var orig = window.pbAgendou;
    if (typeof orig === 'function') {
      var marcou = false;
      window.pbAgendou = function () {
        if (!marcou) { marcou = true; envia('agendou'); }
        return orig.apply(this, arguments);
      };
    }
  });
})();
