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

  function paginaInicio() {
    const cs = CAT.cursos;
    if (CAT.formador.resumo) $('#formador-resumo').textContent = CAT.formador.resumo;
    const nSess = cs.reduce((n, c) => n + c.sessoes.length, 0);
    const nFich = cs.reduce((n, c) => n + totalFichas(c), 0);
    $('#numeros').innerHTML = [[cs.length, 'formação', 'formações'], [nSess, 'sessão', 'sessões'], [nFich, 'ficha online', 'fichas online']]
      .map(([n, a, b]) => `<div><strong>${n}</strong><span>${n === 1 ? a : b}</span></div>`).join('');

    $('#mosaico').innerHTML = cs.slice(0, 12).map((c) => {
      const a = area(c.area);
      return `<div class="mosaico__item" style="--area:${esc(a.cor)}">${icone(a.icone)}<span>${esc(c.titulo)}</span></div>`;
    }).join('');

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
    $('#form-busca').addEventListener('submit', (e) => {
      e.preventDefault();
      filtrar();
      $('#formacoes').scrollIntoView();
    });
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
    document.querySelectorAll('[data-formador]').forEach((n) => (n.textContent = CAT.formador.nome));
    const ano = $('#ano');
    if (ano) ano.textContent = new Date().getFullYear();
  }

  async function iniciar() {
    const pagina = document.body.dataset.pagina;
    if (pagina === 'inicio' || pagina === 'curso') {
      try {
        const r = await fetch('/catalogo.json', { cache: 'no-cache' });
        if (!r.ok) throw new Error(r.status);
        CAT = await r.json();
      } catch {
        document.querySelector('main')?.insertAdjacentHTML('afterbegin',
          '<p class="envolve erro">Não foi possível carregar as formações. Tente recarregar a página.</p>');
        window.lucide?.createIcons();
        return;
      }
      if (pagina === 'inicio') paginaInicio();
      if (pagina === 'curso') paginaCurso();
      comum();
    }
    window.lucide?.createIcons();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
  else iniciar();
})();
