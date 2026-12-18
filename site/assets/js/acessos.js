/* formadorrc.pt — página «Acessos»: gerir formandos e turmas (só o perfil Formador).
   Os dados vivem na Sheet «Portal Formação — Acessos»; tudo passa por /api/admin. */
window.PortalAcessos = (() => {
  const $ = (sel) => document.querySelector(sel);
  const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const semAcentos = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const iniciais = (nome) => String(nome).trim().split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?';
  const icones = () => window.lucide?.createIcons();
  const MAX_UC = 5;
  const MAX_UC_FORMANDO = 3;
  const ESTADOS = { criada: ['Conta criada', 'chip--ok'], definida: ['Senha dada pelo formador', 'chip--ok'], pendente: ['Sem senha (Google ou primeiro acesso)', 'chip--pendente'] };
  const SITE = location.origin;

  let D = { formandos: [], turmas: [], formacoes: [] };
  let editarEmail = '';
  let editarTurma = '';
  let credAtual = null;

  async function pedir(acao, dados = {}) {
    const r = await fetch('/api/admin', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ acao, ...dados }),
    });
    const d = await r.json().catch(() => ({ ok: false, erro: 'Resposta inválida do servidor.' }));
    if (!d.ok) throw new Error(d.erro || 'Não foi possível concluir.');
    return d;
  }

  let temporizador;
  function aviso(texto) {
    const t = $('#ac-toast');
    t.textContent = texto;
    t.hidden = false;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => { t.hidden = true; }, 3200);
  }

  const etiqueta = (id) => D.formacoes.find((f) => f.id === id)?.etiqueta || id;
  const formandosDa = (turma) => D.formandos.filter((f) => f.turma === turma && f.perfil !== 'Formador');

  /* ------------------------------------------------------------ desenho */

  function numeros() {
    const formandos = D.formandos.filter((f) => f.perfil !== 'Formador');
    const ativos = formandos.filter((f) => f.ativo).length;
    $('#ac-numeros').innerHTML = [[formandos.length, 'formando', 'formandos'], [ativos, 'ativo', 'ativos'], [D.turmas.length, 'turma', 'turmas']]
      .map(([n, um, varios]) => `<div><strong>${n}</strong><span>${n === 1 ? um : varios}</span></div>`).join('');
  }

  function opcoesTurma(sel, atual, primeira) {
    sel.innerHTML = `<option value="">${esc(primeira)}</option>` +
      D.turmas.map((t) => `<option value="${esc(t.nome)}"${t.nome === atual ? ' selected' : ''}>${esc(t.nome)}</option>`).join('');
  }

  function pessoa(f) {
    const formador = f.perfil === 'Formador';
    const info = [
      formador ? 'Vê todas as formações' : (f.turma ? `turma ${esc(f.turma)}` : 'sem turma'),
      f.ultimo ? `último acesso ${esc(f.ultimo)}` : 'ainda não entrou',
    ].join(' · ');
    return `
      <article class="pessoa${f.ativo ? '' : ' pessoa--inativa'}" data-email="${esc(f.email)}">
        <div class="pessoa__ini" aria-hidden="true">${esc(iniciais(f.nome))}</div>
        <div class="pessoa__dados">
          <strong>${esc(f.nome || f.email)}${formador ? ' <span class="selo">Formador</span>' : ''}</strong>
          <span class="pessoa__email">${esc(f.email)}</span>
          <small>${info}</small>
          ${formador ? '' : `<div class="pessoa__chips">
            <span class="chip ${ESTADOS[f.conta]?.[1] || ''}">${esc(ESTADOS[f.conta]?.[0] || '')}</span>
            ${(f.ucs || []).map((id) => `<span class="chip">${esc(etiqueta(id))}</span>`).join('')}
          </div>`}
        </div>
        <div class="pessoa__acoes">
          ${formador ? '' : `<label class="interruptor"><input type="checkbox" data-acao="ativo"${f.ativo ? ' checked' : ''}><span aria-hidden="true"></span><em>${f.ativo ? 'Ativo' : 'Inativo'}</em></label>`}
          <button class="icone-btn" type="button" data-acao="senha" aria-label="Senha de ${esc(f.nome)}" title="Senha"><i data-lucide="key-round"></i></button>
          <button class="icone-btn" type="button" data-acao="editar" aria-label="Editar ${esc(f.nome)}" title="Editar"><i data-lucide="pencil"></i></button>
        </div>
      </article>`;
  }

  function desenharFormandos() {
    const filtro = $('#ac-filtro-turma');
    const atual = filtro.value;
    opcoesTurma(filtro, atual, 'Todas as turmas');
    const q = semAcentos($('#ac-procurar').value.trim());
    const lista = D.formandos
      .filter((f) => (!atual || f.turma === atual) && (!q || semAcentos(`${f.nome} ${f.email}`).includes(q)))
      .sort((a, b) => (a.perfil === 'Formador' ? -1 : b.perfil === 'Formador' ? 1 : 0) || Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome, 'pt'));
    $('#ac-formandos').innerHTML = lista.length
      ? lista.map(pessoa).join('')
      : '<p class="vazio">Nenhum formando corresponde a esta pesquisa.</p>';
  }

  function desenharTurmas() {
    $('#ac-turmas').innerHTML = D.turmas.length ? D.turmas.map((t) => {
      const fs = formandosDa(t.nome);
      const ativos = fs.filter((f) => f.ativo).length;
      return `
        <article class="turma" data-nome="${esc(t.nome)}">
          <div class="turma__cab">
            <h3>${esc(t.nome)}</h3>
            <button class="icone-btn" type="button" data-acao="editar-turma" aria-label="Editar turma ${esc(t.nome)}" title="Editar"><i data-lucide="pencil"></i></button>
          </div>
          <p class="turma__conta"><i data-lucide="user-round"></i>${fs.length} ${fs.length === 1 ? 'formando' : 'formandos'} · ${ativos} ${ativos === 1 ? 'ativo' : 'ativos'}</p>
          <div class="turma__ucs">${t.ucs.length ? t.ucs.map((id) => `<span class="chip">${esc(etiqueta(id))}</span>`).join('') : '<span class="chip chip--alerta">Sem formações</span>'}</div>
          <button class="ligacao" type="button" data-acao="ver-formandos">Ver formandos <i data-lucide="arrow-right"></i></button>
        </article>`;
    }).join('') : '<p class="vazio">Ainda não há turmas. Crie a primeira com «Nova turma».</p>';
  }

  function desenhar() {
    numeros();
    desenharFormandos();
    desenharTurmas();
    icones();
  }

  async function carregar() {
    try {
      D = await pedir('admin_dados');
      $('#ac-estado').hidden = true;
      mostrarAba(location.hash === '#turmas' ? 'turmas' : 'formandos');
      desenhar();
    } catch (e) {
      $('#ac-estado').innerHTML = `<span class="aviso">${esc(e.message)}</span>`;
    }
  }

  function mostrarAba(qual) {
    ['formandos', 'turmas'].forEach((n) => {
      $(`#aba-${n}`).setAttribute('aria-selected', String(n === qual));
      $(`#painel-${n}`).hidden = n !== qual;
    });
  }

  /* ------------------------------------------------------------ formando */

  function abrirFormando(f = null) {
    editarEmail = f ? f.email : '';
    const form = $('#form-formando');
    form.reset();
    $('#dlg-formando-titulo').textContent = f ? 'Editar formando' : 'Novo formando';
    form.nome.value = f?.nome || '';
    form.email.value = f?.email || '';
    opcoesTurma($('#dlg-formando-turma'), f ? f.turma : $('#ac-filtro-turma').value, 'Sem turma');
    $('#dlg-formando-ucs').innerHTML = D.formacoes.map((x) => `
      <label class="opcao-uc"><input type="checkbox" value="${esc(x.id)}"${f?.ucs?.includes(x.id) ? ' checked' : ''}><span>${esc(x.etiqueta)}</span></label>`).join('');
    contarUcsFormando();
    $('#dlg-formando-ajuda').textContent = f
      ? 'Deixe vazio para manter a senha atual.'
      : 'Deixe vazio: o formando cria a senha em «Primeiro acesso».';
    $('#dlg-formando-erro').hidden = true;
    $('#dlg-formando').showModal();
    icones();
  }

  function contarUcsFormando() {
    const marcadas = [...document.querySelectorAll('#dlg-formando-ucs input:checked')];
    $('#dlg-formando-conta').textContent = `(${marcadas.length} de ${MAX_UC_FORMANDO})`;
    document.querySelectorAll('#dlg-formando-ucs input').forEach((i) => { i.disabled = !i.checked && marcadas.length >= MAX_UC_FORMANDO; });
  }

  async function guardarFormando() {
    const form = $('#form-formando');
    const btn = $('#dlg-formando-guardar');
    btn.disabled = true;
    try {
      const ucs = [...document.querySelectorAll('#dlg-formando-ucs input:checked')].map((i) => i.value);
      const dados = { original: editarEmail, nome: form.nome.value, email: form.email.value, turma: form.turma.value, senha: form.senha.value, ucs };
      if (!ucs.length && !dados.turma) throw new Error('Escolha pelo menos uma formação (ou uma turma).');
      const r = await pedir('admin_guardar_formando', dados);
      $('#dlg-formando').close();
      D = r.dados || await pedir('admin_dados');
      desenhar();
      const pessoaF = { nome: dados.nome.trim(), email: dados.email.trim().toLowerCase() };
      if (!editarEmail || r.senha) mostrarCredenciais(pessoaF, r.senha, r.conta);
      else aviso('Formando guardado.');
    } catch (e) {
      const erro = $('#dlg-formando-erro');
      erro.textContent = e.message;
      erro.hidden = false;
    } finally { btn.disabled = false; }
  }

  async function mudarAtivo(email, input) {
    input.disabled = true;
    try {
      const r = await pedir('admin_ativo', { email, ativo: input.checked });
      if (r.dados) D = r.dados;
      else { const f = D.formandos.find((x) => x.email === email); if (f) f.ativo = input.checked; }
      desenhar();
      aviso(input.checked ? 'Acesso ativado.' : 'Acesso desativado. Sai do portal em 10 minutos, no máximo.');
    } catch (e) {
      input.checked = !input.checked;
      input.disabled = false;
      aviso(e.message);
    }
  }

  /* ------------------------------------------------------------ credenciais */

  function mensagem(f, senha) {
    const site = SITE.replace(/^https?:\/\//, '');
    const linhas = [`Olá ${f.nome.split(' ')[0] || ''},`, '', `Os materiais da formação estão no portal ${site}`, ''];
    if (senha) linhas.push(`E-mail: ${f.email}`, `Senha: ${senha}`);
    else {
      linhas.push('Se este e-mail for uma conta Google (Gmail, escola ou empresa),', 'carregue em «Continuar com Google».', '');
      linhas.push('Caso contrário, carregue em «Primeiro acesso»,', `escreva o e-mail ${f.email}`, 'e crie a sua senha.');
    }
    linhas.push('', 'Ricardo Carvalho');
    return linhas.join('\n');
  }

  function mostrarCredenciais(f, senha, conta) {
    credAtual = { ...f, senha, conta };
    $('#cred-nome').textContent = f.nome || f.email;
    const estado = {
      criada: 'O formando já criou a sua senha (não é visível). Se a esqueceu, reponha o primeiro acesso ou gere uma senha.',
      definida: 'Senha dada por si. Pode enviá-la ao formando com a mensagem abaixo.',
      pendente: 'Ainda não entrou. Envie-lhe esta mensagem: entra com a conta Google ou cria a senha no primeiro acesso.',
    }[conta || (senha ? 'definida' : 'pendente')];
    $('#cred-estado').textContent = estado;
    const mostraMsg = conta !== 'criada';
    $('#cred-texto').hidden = !mostraMsg;
    $('#cred-copiar').hidden = !mostraMsg;
    if (mostraMsg) $('#cred-texto').textContent = mensagem(f, senha);
    $('#cred-limpar').hidden = conta === 'pendente';
    $('#cred-erro').hidden = true;
    const dlg = $('#dlg-credenciais');
    if (!dlg.open) dlg.showModal();
    icones();
  }

  async function abrirSenha(f) {
    try {
      const r = await pedir('admin_senha', { email: f.email });
      mostrarCredenciais(f, r.senha, r.conta);
    } catch (e) { aviso(e.message); }
  }

  async function mudarSenha(tipo) {
    if (!credAtual) return;
    const btn = tipo === 'nova' ? $('#cred-nova') : $('#cred-limpar');
    btn.disabled = true;
    try {
      const r = await pedir('admin_senha', { email: credAtual.email, [tipo]: true });
      mostrarCredenciais(credAtual, r.senha, r.conta);
      D = r.dados || await pedir('admin_dados');
      desenhar();
      aviso(tipo === 'nova' ? 'Nova senha gravada. A anterior deixou de funcionar.' : 'Senha apagada. O formando pode fazer de novo o primeiro acesso.');
    } catch (e) {
      $('#cred-erro').textContent = e.message;
      $('#cred-erro').hidden = false;
    } finally { btn.disabled = false; }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText($('#cred-texto').textContent);
      aviso('Mensagem copiada.');
    } catch {
      const sel = window.getSelection();
      const r = document.createRange();
      r.selectNodeContents($('#cred-texto'));
      sel.removeAllRanges();
      sel.addRange(r);
      aviso('Texto selecionado: copie com Cmd+C ou Ctrl+C.');
    }
  }

  /* ------------------------------------------------------------ turma */

  function contarUcs() {
    const marcadas = [...document.querySelectorAll('#dlg-turma-ucs input:checked')];
    $('#dlg-turma-conta').textContent = `(${marcadas.length} de ${MAX_UC})`;
    document.querySelectorAll('#dlg-turma-ucs input').forEach((i) => { i.disabled = !i.checked && marcadas.length >= MAX_UC; });
  }

  function abrirTurma(t = null) {
    editarTurma = t ? t.nome : '';
    const form = $('#form-turma');
    form.reset();
    $('#dlg-turma-titulo').textContent = t ? 'Editar turma' : 'Nova turma';
    form.nome.value = t?.nome || '';
    $('#dlg-turma-ucs').innerHTML = D.formacoes.map((f) => `
      <label class="opcao-uc"><input type="checkbox" value="${esc(f.id)}"${t?.ucs.includes(f.id) ? ' checked' : ''}><span>${esc(f.etiqueta)}</span></label>`).join('');
    $('#dlg-turma-erro').hidden = true;
    contarUcs();
    $('#dlg-turma').showModal();
    icones();
  }

  async function guardarTurma() {
    const form = $('#form-turma');
    const btn = $('#dlg-turma-guardar');
    btn.disabled = true;
    try {
      const ucs = [...document.querySelectorAll('#dlg-turma-ucs input:checked')].map((i) => i.value);
      const r = await pedir('admin_guardar_turma', { original: editarTurma, nome: form.nome.value, ucs });
      $('#dlg-turma').close();
      D = r.dados || await pedir('admin_dados');
      desenhar();
      aviso('Turma guardada.');
    } catch (e) {
      $('#dlg-turma-erro').textContent = e.message;
      $('#dlg-turma-erro').hidden = false;
    } finally { btn.disabled = false; }
  }

  /* ------------------------------------------------------------ arranque */

  function ligar() {
    $('#aba-formandos').onclick = () => { mostrarAba('formandos'); history.replaceState(null, '', '#formandos'); };
    $('#aba-turmas').onclick = () => { mostrarAba('turmas'); history.replaceState(null, '', '#turmas'); };
    $('#ac-procurar').addEventListener('input', () => { desenharFormandos(); icones(); });
    $('#ac-filtro-turma').addEventListener('change', () => { desenharFormandos(); icones(); });
    $('#ac-novo-formando').onclick = () => abrirFormando();
    $('#ac-nova-turma').onclick = () => abrirTurma();

    $('#ac-formandos').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-acao]');
      if (!btn || btn.dataset.acao === 'ativo') return;
      const f = D.formandos.find((x) => x.email === btn.closest('.pessoa').dataset.email);
      if (!f) return;
      if (btn.dataset.acao === 'editar') abrirFormando(f);
      if (btn.dataset.acao === 'senha') abrirSenha(f);
    });
    $('#ac-formandos').addEventListener('change', (e) => {
      if (e.target.dataset.acao === 'ativo') mudarAtivo(e.target.closest('.pessoa').dataset.email, e.target);
    });

    $('#ac-turmas').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-acao]');
      if (!btn) return;
      const t = D.turmas.find((x) => x.nome === btn.closest('.turma').dataset.nome);
      if (!t) return;
      if (btn.dataset.acao === 'editar-turma') abrirTurma(t);
      if (btn.dataset.acao === 'ver-formandos') {
        $('#ac-filtro-turma').value = t.nome;
        mostrarAba('formandos');
        desenharFormandos();
        icones();
      }
    });

    $('#form-formando').addEventListener('submit', (e) => {
      if (e.submitter?.value !== 'guardar') return;
      e.preventDefault();
      guardarFormando();
    });
    $('#form-turma').addEventListener('submit', (e) => {
      if (e.submitter?.value !== 'guardar') return;
      e.preventDefault();
      guardarTurma();
    });
    $('#dlg-turma-ucs').addEventListener('change', contarUcs);
    $('#cred-copiar').onclick = copiar;
    $('#cred-nova').onclick = () => mudarSenha('nova');
    $('#cred-limpar').onclick = () => mudarSenha('limpar');
    $('#dlg-formando-ucs').addEventListener('change', contarUcsFormando);
    document.querySelector('#dlg-credenciais [data-fechar]').onclick = () => $('#dlg-credenciais').close();
  }

  return function iniciar() {
    ligar();
    carregar();
  };
})();
