/* ── Seletor de horario do CRM (11/11/2026) ──────────────────────────────
   Substitui o calendario do GHL: o lead escolhe quando quer a ligacao e o CRM
   cria a tarefa "Ligacao: confirmar pre-agendamento" e leva o lead para
   Aplicacao (POST /api/pre-agendamento/v1). Identifica o lead pelo ?sid= (o
   submission_id da captura do Playbook, repassado pelo quiz).
   Sem sid: identifica pelo e-mail + telefone da URL (o CRM confere os dois na
   mesma captura). 12/11/2026: o calendario do GHL saiu da pagina. Erro do CRM
   mostra aviso com "Tentar de novo"; sem nenhum dado do lead, avisa que o time
   chama no WhatsApp.
   27/11/2026: sem sid e sem e-mail ou telefone na URL (link do e-mail, link
   direto), a caixa pede o que falta (e-mail e/ou WhatsApp, com mascara) e
   depois segue o fluxo normal. Com os dois na URL, nada muda. Sem <form> de
   proposito: nenhum gatilho de envio de formulario do GTM dispara aqui. */
(function () {
  var API = 'https://crm.fullsalessystem.com.br/api/pre-agendamento/v1';
  var box = document.getElementById('pb-seletor');
  if (!box) return;
  var sid = pbQuery('sid');
  var email = pbQuery('email');
  var telefone = pbQuery('phone');
  var escolhido = null;
  var manual = false;
  /* Teste A/B (24/11/2026): a versao da pagina pode trocar so os textos do seletor.
     Envio, payload e redirecionamento nao mudam. */
  var TX = window.PBS_TEXTO || {};
  var T_TITULO = TX.titulo || 'Quando podemos te ligar?';

  /* Sem o calendario do GHL: o aviso fica na propria caixa. comBotao = deixa tentar de novo. */
  function falha(motivo, texto, comBotao) {
    pbDl('pb_seletor_fallback', { motivo: motivo });
    enviando = false;
    box.textContent = '';
    box.appendChild(el('h3', 'pbs-titulo', T_TITULO));
    box.appendChild(el('p', 'pbs-sub', texto));
    if (comBotao) {
      var b = el('button', 'pbs-confirmar', 'Tentar de novo');
      b.type = 'button';
      b.onclick = function () { box.textContent = ''; box.appendChild(el('p', 'pbs-sub', 'Carregando horários…')); carregar(); };
      box.appendChild(b);
    }
  }
  var FALHA_CRM = 'Não conseguimos carregar a agenda agora. Tente de novo em instantes. Se preferir, aguarde: nosso time vai te chamar no WhatsApp.';

  function el(tag, cls, txt) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt) e.textContent = txt;
    return e;
  }

  var enviando = false;
  function enviar(corpo, btn) {
    /* Um envio por vez: "Pode me ligar agora" e "Confirmar" sao botoes diferentes. */
    if (enviando) return;
    enviando = true;
    btn.disabled = true;
    var antes = btn.textContent;
    btn.textContent = 'Confirmando…';
    if (/^[a-zA-Z0-9-]{8,80}$/.test(sid)) corpo.sid = sid;
    else { corpo.email = email; corpo.telefone = telefone; }
    corpo.perfil = PB_VARIANTE === 'semi' ? 'semi' : 'qualificado';
    fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { r: r, j: j }; }); })
      .then(function (x) {
        if (x.r.ok) return pbAgendou('seletor_crm', corpo);
        if (x.r.status >= 500) return falha('crm_' + x.r.status, FALHA_CRM, true);
        /* 400/429: horario venceu ou muitas tentativas. Mostra a mensagem e recarrega a lista. */
        aviso.textContent = x.j.error || 'Não deu certo. Escolha outro horário.';
        if (manual) aviso.textContent += ' Confira se o e-mail e o WhatsApp são os mesmos do cadastro.';
        enviando = false;
        btn.disabled = false;
        btn.textContent = antes;
        carregar();
      })
      .catch(function () { falha('rede', FALHA_CRM, true); });
  }

  var aviso = el('p', 'pbs-aviso');
  aviso.setAttribute('role', 'alert');

  function render(dados) {
    box.textContent = '';
    box.appendChild(el('h3', 'pbs-titulo', T_TITULO));
    box.appendChild(el('p', 'pbs-sub', TX.sub || 'Escolha o melhor horário. Um consultor do nosso time liga pra você nesse horário (horário de Brasília).'));
    if (dados.agora) {
      var ja = el('button', 'pbs-agora', TX.agora || 'Pode me ligar agora');
      ja.type = 'button';
      ja.onclick = function () { enviar({ agora: true }, ja); };
      box.appendChild(ja);
      box.appendChild(el('p', 'pbs-ou', TX.ou || 'ou escolha um horário'));
    }
    var abas = el('div', 'pbs-dias');
    abas.setAttribute('role', 'tablist');
    var grade = el('div', 'pbs-horas');
    var confirmar = el('button', 'pbs-confirmar', 'Escolha um horário');
    confirmar.type = 'button';
    confirmar.disabled = true;
    confirmar.onclick = function () { if (escolhido) enviar({ inicio: escolhido.inicio }, confirmar); };

    function abrir(i) {
      Array.prototype.forEach.call(abas.children, function (b, k) { b.setAttribute('aria-selected', String(k === i)); });
      grade.textContent = '';
      dados.dias[i].horarios.forEach(function (h) {
        var b = el('button', 'pbs-hora', h.rotulo);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(!!escolhido && escolhido.inicio === h.inicio));
        b.onclick = function () {
          escolhido = { inicio: h.inicio, rotulo: dados.dias[i].rotulo + ' às ' + h.rotulo };
          Array.prototype.forEach.call(grade.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          confirmar.disabled = false;
          confirmar.textContent = 'Confirmar: ' + escolhido.rotulo;
          aviso.textContent = '';
        };
        grade.appendChild(b);
      });
    }
    dados.dias.forEach(function (d, i) {
      var b = el('button', 'pbs-dia', d.rotulo);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.onclick = function () { abrir(i); };
      abas.appendChild(b);
    });
    box.appendChild(abas);
    box.appendChild(grade);
    box.appendChild(aviso);
    box.appendChild(confirmar);
    if (manual) {
      var trocar = el('button', 'pbs-trocar', 'Corrigir e-mail ou WhatsApp');
      trocar.type = 'button';
      trocar.onclick = function () { pedirDados(true); };
      box.appendChild(trocar);
    }
    abrir(0);
  }

  function carregar() {
    fetch(API + '/horarios', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); })
      .then(function (d) {
        if (!d || !d.dias || !d.dias.length) return falha('sem_horarios', FALHA_CRM, true);
        escolhido = null;
        render(d);
      })
      .catch(function () { falha('horarios_indisponiveis', FALHA_CRM, true); });
  }
  /* ── Dados a mao (27/11/2026) ── */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function digitos(v) { return String(v || '').replace(/\D/g, ''); }
  /* Celular ou fixo do Brasil, com ou sem 55 na frente -> 10 ou 11 digitos com DDD */
  function nacional(v) {
    var d = digitos(v);
    if ((d.length === 12 || d.length === 13) && d.indexOf('55') === 0) d = d.slice(2);
    return d;
  }
  function telValido(v) {
    var d = nacional(v);
    if (!/^[1-9][1-9]/.test(d)) return false;
    return d.length === 11 ? d.charAt(2) === '9' : d.length === 10;
  }
  /* Mesmo formato do contato no CRM: +55DDNUMERO */
  function telCRM(v) { return '+55' + nacional(v); }
  function mascara(v) {
    var d = nacional(v).slice(0, 11);
    if (!d) return '';
    if (d.length <= 2) return '(' + d;
    var r = '(' + d.slice(0, 2) + ') ', n = d.slice(2);
    if (n.length <= 4) return r + n;
    return d.length === 11 ? r + n.slice(0, 5) + '-' + n.slice(5) : r + n.slice(0, 4) + '-' + n.slice(4);
  }

  var urlEmail = email, urlTel = telefone;
  function pedirDados(corrigir) {
    var pedeEmail = corrigir ? !urlEmail : !email;
    var pedeTel = corrigir ? !urlTel : !telefone;
    box.textContent = '';
    box.appendChild(el('h3', 'pbs-titulo', T_TITULO));
    var o = pedeEmail && pedeTel ? 'o e-mail e o WhatsApp' : pedeEmail ? 'o e-mail' : 'o WhatsApp';
    box.appendChild(el('p', 'pbs-sub', 'Para liberar os horários, informe ' + o + ' que você usou no cadastro do Playbook.'));
    var caixa = el('div', 'pbs-dados');
    var campos = [];
    function campo(id, rotulo, attrs, valor, valida, msg) {
      var w = el('div', 'pbs-campo');
      var l = el('label', '', rotulo);
      l.htmlFor = id;
      var i = document.createElement('input');
      i.id = id;
      for (var k in attrs) i.setAttribute(k, attrs[k]);
      i.value = valor || '';
      var e = el('p', 'pbs-erro');
      e.id = id + '-erro';
      i.setAttribute('aria-describedby', e.id);
      w.appendChild(l); w.appendChild(i); w.appendChild(e);
      caixa.appendChild(w);
      var c = { i: i, e: e, ok: function () { var bom = valida(i.value); e.textContent = bom ? '' : msg; i.setAttribute('aria-invalid', String(!bom)); return bom; } };
      i.addEventListener('blur', function () { if (i.value) c.ok(); });
      i.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); seguir(); } });
      campos.push(c);
      return c;
    }
    var cEmail = pedeEmail ? campo('pbs-email', 'Seu e-mail', { type: 'email', autocomplete: 'email', inputmode: 'email', autocapitalize: 'off', spellcheck: 'false', placeholder: 'voce@empresa.com.br', maxlength: '120' },
      corrigir ? email : '', function (v) { return EMAIL_RE.test(v.trim()); }, 'Digite um e-mail válido.') : null;
    var cTel = pedeTel ? campo('pbs-tel', 'Seu WhatsApp com DDD', { type: 'tel', autocomplete: 'tel-national', inputmode: 'tel', placeholder: '(11) 99999-9999', maxlength: '16' },
      corrigir ? mascara(telefone) : '', telValido, 'Digite o WhatsApp com DDD, só números.') : null;
    if (cTel) cTel.i.addEventListener('input', function () { cTel.i.value = mascara(cTel.i.value); if (cTel.e.textContent) cTel.ok(); });
    if (cEmail) cEmail.i.addEventListener('input', function () { if (cEmail.e.textContent) cEmail.ok(); });
    var ir = el('button', 'pbs-confirmar', 'Ver horários');
    ir.type = 'button';
    ir.onclick = seguir;
    caixa.appendChild(ir);
    box.appendChild(caixa);
    function seguir() {
      var bad = null;
      campos.forEach(function (c) { if (!c.ok() && !bad) bad = c; });
      if (bad) { bad.i.focus(); return; }
      if (cEmail) email = cEmail.i.value.trim().toLowerCase();
      if (cTel) telefone = telCRM(cTel.i.value);
      manual = true;
      pbDl('pb_seletor_dados_manuais', { faltava: pedeEmail && pedeTel ? 'email_telefone' : pedeEmail ? 'email' : 'telefone' });
      box.textContent = '';
      box.appendChild(el('p', 'pbs-sub', 'Carregando horários…'));
      carregar();
    }
  }

  if (!/^[a-zA-Z0-9-]{8,80}$/.test(sid) && !(email && telefone)) {
    pedirDados(false);
    return;
  }
  carregar();
})();
