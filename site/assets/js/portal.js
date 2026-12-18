/* formadorrc.pt — lê /catalogo.json (gerado por tools/gerar.py) e desenha as páginas. */
(() => {
  const $ = (sel) => document.querySelector(sel);
  const esc = (s = '') =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const semAcentos = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const icone = (nome) => `<i data-lucide="${esc(nome)}"></i>`;
  const raiz = (p) => (p && !p.startsWith('/') ? '/' + p : p);

  let CAT;
  async function carregarSessao() {
    const r = await fetch('/api/eu', { cache: 'no-store', credentials: 'same-origin' });
    if (r.status === 401) { const d = await r.json().catch(() => ({})); return { erro: d.erro || '' }; }
    if (!r.ok) {
      const d = await r.json().catch(() => null);
      if (d && d.erro) return { erro: d.erro };
      throw new Error(r.status);
    }
    return r.json();
  }
  const area = (nome) => (CAT.areas && CAT.areas[nome]) || { cor: '#0B3B4F', icone: 'book-open' };
  const urlFicha = (codigo) => `${CAT.fichas_url}?f=${encodeURIComponent(codigo)}`;
  const totalFichas = (c) => c.sessoes.reduce((n, s) => n + s.fichas.length, 0) + c.avaliacao.length;

  /* ------------------------------------------------------------ início */

  function cartao(c) {
    const a = area(c.area);
    const chips = [
      c.sessoes.length && `<span class="chip">${icone('layers')}${plural(c.sessoes.length, 'sessão', 'sessões')}</span>`,
      totalFichas(c) && `<span class="chip">${icone('clipboard-check')}${plural(totalFichas(c), 'ficha', 'fichas')}</span>`,
      c.duracao && `<span class="chip">${icone('clock')}${esc(c.duracao)}</span>`,
    ].filter(Boolean).join('');
    const entidade = [c.entidade, c.empresa].filter(Boolean).join(' · ');
    const busca = semAcentos([c.titulo, c.codigo, c.area, c.entidade, c.empresa].join(' '));
    return `
      <a class="curso" href="/curso.html?id=${encodeURIComponent(c.id)}" style="--area:${esc(a.cor)}"
         data-area="${esc(c.area)}" data-busca="${esc(busca)}">
        <div class="capa">
          ${c.codigo ? `<span class="capa__codigo">${esc(c.codigo)}</span>` : ''}
          ${c.manual ? `<span class="capa__manual">${icone('book-open')}Manual disponível</span>` : ''}
          <span class="capa__icone">${icone(a.icone)}</span>
        </div>
        <div class="curso__corpo">
          <span class="curso__area">${esc(c.area)}</span>
          <h3 class="curso__titulo">${esc(c.titulo)}</h3>
          ${entidade ? `<span class="curso__entidade">${esc(entidade)}</span>` : ''}
          <div class="curso__meta">${chips || `<span class="chip">${icone('book-open')}Manual</span>`}</div>
        </div>
        <div class="curso__rodape">Ver formação ${icone('arrow-right')}</div>
      </a>`;
  }

  function filtrar() {
    const q = semAcentos($('#busca').value.trim());
    const ativa = document.querySelector('.filtro[aria-pressed="true"]')?.dataset.area || '';
    let vis = 0;
    document.querySelectorAll('.curso').forEach((el) => {
      const ok = (!ativa || el.dataset.area === ativa) && (!q || el.dataset.busca.includes(q));
      el.hidden = !ok;
      if (ok) vis++;
    });
    $('#sem-resultados').hidden = vis > 0;
    $('#contagem').textContent = plural(vis, 'formação', 'formações');
  }

  async function concluirEntrada(r) {
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) { mostrarEntrada(d.erro || 'Não foi possível entrar.'); return; }
    const dados = await carregarSessao();
    if (!dados.ok) { mostrarEntrada(dados.erro || 'Não foi possível entrar.'); return; }
    CAT = dados;
    abrirTurma();
  }

  let googlePronto = false;
  function botaoGoogle() {
    const el = $('#google-entrar');
    const cliente = el?.dataset.cliente;
    if (googlePronto || !cliente || cliente.startsWith('__')) return;
    googlePronto = true;
    const iniciar = () => {
      google.accounts.id.initialize({
        client_id: cliente,
        auto_select: false,
        callback: async ({ credential }) => {
          try {
            const r = await fetch('/api/google', {
              method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ credential }),
            });
            await concluirEntrada(r);
          } catch { mostrarEntrada('Sem ligação ao servidor. Tente outra vez.'); }
        },
      });
      $('#formador-google').hidden = false; // primeiro visível, para o botão ocupar a largura do formulário
      google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'continue_with', logo_alignment: 'center', locale: 'pt-PT', width: Math.min(400, Math.max(240, el.clientWidth || 320)) });
    };
    if (window.google?.accounts?.id) { iniciar(); return; }
    const sc = document.createElement('script');
    sc.src = 'https://accounts.google.com/gsi/client';
    sc.async = true;
    sc.onload = iniciar;
    document.head.appendChild(sc);
  }

  function mostrarEntrada(erro) {
    botaoGoogle();
    $('#entrada').hidden = false;
    $('#cab-turma').hidden = true;
    $('#formacoes').hidden = true;
    const e = $('#erro-login');
    e.hidden = !erro;
    if (erro) e.textContent = erro;
    $('#ver-senha').onclick = () => {
      const s = $('#senha');
      s.type = s.type === 'password' ? 'text' : 'password';
    };
    const form = $('#form-login');
    const modo = (m) => {
      form.dataset.modo = m;
      const reg = m === 'registar';
      $('#modo-entrar').setAttribute('aria-selected', String(!reg));
      $('#modo-registar').setAttribute('aria-selected', String(reg));
      $('#campo-senha2').hidden = !reg;
      $('#senha2').required = reg;
      $('#senha').setAttribute('autocomplete', reg ? 'new-password' : 'current-password');
      $('#senha').placeholder = reg ? 'Crie uma senha (mínimo 6 caracteres)' : 'Senha';
      $('#entrar-texto').textContent = reg ? 'Criar conta e entrar' : 'Entrar';
      $('#lead-entrada').textContent = reg
        ? 'Use o e-mail que deu ao formador e escolha a sua senha. Só funciona com e-mails autorizados pelo formador.'
        : 'Aqui encontra as apresentações, as fichas online e os manuais da sua formação. Entre com o seu e-mail e a sua senha.';
      $('#erro-login').hidden = true;
    };
    $('#modo-entrar').onclick = () => modo('entrar');
    $('#modo-registar').onclick = () => modo('registar');
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const reg = form.dataset.modo === 'registar';
      if (reg) {
        if ($('#senha').value.length < 6) { mostrarEntrada('A senha tem de ter pelo menos 6 caracteres.'); return; }
        if ($('#senha').value !== $('#senha2').value) { mostrarEntrada('As duas senhas não são iguais.'); return; }
      }
      const btn = $('#entrar');
      btn.disabled = true;
      try {
        const r = await fetch(reg ? '/api/registar' : '/api/login', {
          method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: $('#email').value, senha: $('#senha').value }),
        });
        await concluirEntrada(r);
      } catch {
        mostrarEntrada('Sem ligação ao servidor. Tente outra vez.');
      } finally { btn.disabled = false; }
    };
  }

  function abrirTurma() {
    const cs = CAT.cursos;
    if (cs.length === 1 && !CAT.turma.formador && !sessionStorage.getItem('formadorrc.visto')) {
      try { sessionStorage.setItem('formadorrc.visto', '1'); } catch { /* */ }
      location.href = `/curso.html?id=${encodeURIComponent(cs[0].id)}`;
      return;
    }
    $('#entrada').hidden = true;
    $('#cab-turma').hidden = false;
    $('#formacoes').hidden = false;
    $('#turma-etiqueta').textContent = CAT.turma.formador ? 'Área do formador' : 'Bem-vindo(a)';
    $('#turma-nome').textContent = CAT.turma.formador ? CAT.turma.nome : (CAT.utilizador?.nome || 'A minha formação');
    paginaInicio();
    paginaGestao();
    comum();
    window.lucide?.createIcons();
  }

  function paginaGestao() {
    const lista = CAT.gestao || [];
    $('#gestao').hidden = !lista.length;
    $('#gestao-lista').innerHTML = lista.map((g) => `
      <a class="gestao__item${g.interno ? ' gestao__item--destaque' : ''}" href="${esc(g.url)}"${g.interno ? '' : ' target="_blank" rel="noopener"'}>
        <span class="gestao__icone"><i data-lucide="${esc(g.icone || 'external-link')}"></i></span>
        <span class="gestao__texto"><strong>${esc(g.titulo)}</strong><small>${esc(g.descricao || '')}</small></span>
        <i data-lucide="${g.interno ? 'arrow-right' : 'arrow-up-right'}" class="gestao__seta"></i>
      </a>`).join('');
    if (lista.length && location.hash === '#gestao') requestAnimationFrame(() => $('#gestao').scrollIntoView());
  }

  function paginaInicio() {
    const cs = CAT.cursos;
    const nSess = cs.reduce((n, c) => n + c.sessoes.length, 0);
    const nFich = cs.reduce((n, c) => n + totalFichas(c), 0);
    $('#numeros').innerHTML = [[cs.length, 'formação', 'formações'], [nSess, 'sessão', 'sessões'], [nFich, 'ficha online', 'fichas online']]
      .map(([n, a, b]) => `<div><strong>${n}</strong><span>${n === 1 ? a : b}</span></div>`).join('');

    $('#ferramentas').hidden = cs.length < 5;

    const areas = [...new Set(cs.map((c) => c.area))];
    $('#filtros').innerHTML = [`<button class="filtro" type="button" data-area="" aria-pressed="true">Todas</button>`]
      .concat(areas.map((n) => `<button class="filtro" type="button" data-area="${esc(n)}" aria-pressed="false" style="--area:${esc(area(n).cor)}"><span class="ponto"></span>${esc(n)}</button>`))
      .join('');
    $('#filtros').addEventListener('click', (e) => {
      const b = e.target.closest('.filtro');
      if (!b) return;
      document.querySelectorAll('.filtro').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      filtrar();
    });
    $('#busca').addEventListener('input', filtrar);
    $('#form-busca').addEventListener('submit', (e) => { e.preventDefault(); filtrar(); });
    $('#lista-cursos').innerHTML = cs.map(cartao).join('');
    filtrar();
  }

  /* ------------------------------------------------------------ formação */

  function botoesFichas(fichas = []) {
    return fichas.map((f) => `
      <a class="btn btn--ficha" href="${esc(urlFicha(f.codigo))}" target="_blank" rel="noopener">
        ${icone('clipboard-check')}${esc(f.titulo)}${f.duracao ? ` <small>· ${esc(f.duracao)}</small>` : ''}</a>`).join('');
  }

  function sessao(s) {
    const acoes = [
      s.apresentacao && `<a class="btn" href="${esc(raiz(s.apresentacao))}">${icone('presentation')}Abrir apresentação</a>`,
      s.pdf && `<a class="btn btn--claro" href="${esc(raiz(s.pdf))}" download>${icone('file-down')}PDF</a>`,
      botoesFichas(s.fichas),
    ].filter(Boolean).join('');
    return `
      <article class="sessao" id="s${s.numero}">
        <div class="sessao__num">${String(s.numero).padStart(2, '0')}</div>
        <div>
          <span class="sessao__etiq">Sessão ${s.numero}</span>
          <h3>${esc(s.titulo)}</h3>
          ${s.resumo && s.resumo !== s.titulo ? `<p>${esc(s.resumo)}</p>` : ''}
          <div class="sessao__acoes">${acoes}</div>
        </div>
      </article>`;
  }

  function paginaCurso() {
    const id = new URLSearchParams(location.search).get('id');
    const c = CAT.cursos.find((x) => x.id === id);
    if (!c) { location.replace('/'); return; }
    if (CAT.cursos.length === 1 && !CAT.turma.formador) $('#trilho-atual').closest('.trilho').firstElementChild.textContent = 'A minha formação';
    const a = area(c.area);
    document.title = `${c.codigo ? c.codigo + ' · ' : ''}${c.titulo} · ${CAT.formador.nome}`;
    document.documentElement.style.setProperty('--area', a.cor);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', a.cor);

    $('#trilho-atual').textContent = c.codigo || c.titulo;
    $('#banda-icone').innerHTML = icone(a.icone);
    $('#banda-area').innerHTML = `${esc(c.area)}${c.codigo ? `<small>${esc(c.codigo)}</small>` : ''}`;
    $('#curso-titulo').textContent = c.titulo;
    $('#curso-resumo').textContent = c.resumo || '';
    $('#curso-resumo').hidden = !c.resumo;

    const manualBtn = (cls) => c.manual
      ? `<a class="btn ${cls}" href="${esc(raiz(c.manual))}" download>${icone('book-open')}${esc(c.manual_titulo || 'Manual')} (PDF)</a>` : '';
    $('#banda-acoes').innerHTML = [
      c.sessoes.length && `<a class="btn btn--branco" href="#s${c.sessoes[0].numero}">${icone('play')}Começar pela sessão ${c.sessoes[0].numero}</a>`,
      manualBtn('btn--vidro'),
    ].filter(Boolean).join('');

    $('#curso-ficha').innerHTML = [
      c.entidade && ['Entidade', c.entidade],
      c.empresa && ['Empresa', c.empresa],
      c.duracao && ['Duração', c.duracao],
      c.sessoes.length && ['Sessões', c.sessoes.length],
      totalFichas(c) && ['Fichas online', totalFichas(c)],
      ['Formador', CAT.formador.nome],
    ].filter(Boolean).map(([t, v]) => `<div><dt>${esc(t)}</dt><dd>${esc(v)}</dd></div>`).join('');
    $('#lateral-manual').innerHTML = manualBtn('');

    let html = '';
    if (c.sessoes.length) {
      html += `<div class="bloco__titulo"><h2>Sessões</h2><span>${plural(c.sessoes.length, 'sessão', 'sessões')}</span></div>
               <div class="sessoes">${c.sessoes.map(sessao).join('')}</div>`;
    } else {
      html += `<div class="so-manual"><i class="grande" data-lucide="book-open"></i>
               <h2>Materiais desta formação</h2>
               <p>Para já, está disponível o manual. As sessões vão aparecendo aqui à medida que forem publicadas.</p>
               ${manualBtn('')}</div>`;
    }
    if (c.avaliacao.length) {
      html += `<section class="avaliacao"><h2>Avaliação</h2><p>Ficha de diagnóstico e testes da formação.</p>
               <div class="avaliacao__lista">${botoesFichas(c.avaliacao)}</div></section>`;
    }
    $('#conteudo').innerHTML = html;
  }

  /* ------------------------------------------------------------ arranque */

  function comum() {
    if (CAT) document.querySelectorAll('[data-formador]').forEach((n) => (n.textContent = CAT.formador.nome));
    const ano = $('#ano');
    if (ano) ano.textContent = new Date().getFullYear();
    const comTurma = Boolean(CAT);
    const sair = $('#sair');
    if (sair) {
      sair.hidden = !comTurma;
      sair.onclick = async () => {
        try { await fetch('/api/sair', { method: 'POST', credentials: 'same-origin' }); } catch { /* */ }
        try { sessionStorage.clear(); } catch { /* */ }
        location.href = '/';
      };
    }
    const navG = $('#nav-gestao');
    if (navG) navG.hidden = !(CAT && CAT.gestao && CAT.gestao.length);
    const nav = $('#nav-turma');
    if (nav) nav.hidden = !comTurma || document.body.dataset.pagina === 'inicio';
  }

  async function iniciar() {
    const pagina = document.body.dataset.pagina;
    if (pagina === 'inicio' || pagina === 'curso') {
      let dados = null;
      try { dados = await carregarSessao(); } catch { dados = { erro: 'Sem ligação ao servidor. Recarregue a página.' }; }
      if (dados && dados.ok) CAT = dados;
      if (pagina === 'inicio') {
        if (CAT) abrirTurma();
        else mostrarEntrada(dados && dados.erro);
      }
      if (pagina === 'curso') {
        if (!CAT) { location.replace('/'); return; }
        paginaCurso();
      }
    }
    if (pagina === 'acessos') {
      let dados = null;
      try { dados = await carregarSessao(); } catch { dados = null; }
      if (!dados || !dados.ok || !dados.turma?.formador) { location.replace('/'); return; }
      CAT = dados;
      window.PortalAcessos?.();
    }
    comum();
    window.lucide?.createIcons();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
