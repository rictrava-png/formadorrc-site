/* Portal de formação — lê catalogo.json (gerado por tools/gerar.py) e desenha as páginas. */
const $ = (sel) => document.querySelector(sel);

const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const semAcentos = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let CAT;

async function carregar() {
  const r = await fetch('catalogo.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('catálogo indisponível');
  return r.json();
}

const urlFicha = (codigo) => `${CAT.fichas_url}?f=${encodeURIComponent(codigo)}`;
const nomeCurso = (c) => (c.codigo ? `${c.codigo} · ${c.titulo}` : c.titulo);
const totalFichas = (c) => c.sessoes.reduce((n, s) => n + s.fichas.length, 0) + c.avaliacao.length;

/* ---------------------------------------------------------------- início */

function cartaoCurso(c, i) {
  const meta = [
    c.duracao && `<span><i data-lucide="clock"></i>${esc(c.duracao)}</span>`,
    c.sessoes.length && `<span><i data-lucide="layers"></i>${plural(c.sessoes.length, 'sessão', 'sessões')}</span>`,
    totalFichas(c) && `<span><i data-lucide="clipboard-check"></i>${plural(totalFichas(c), 'ficha', 'fichas')}</span>`,
    c.entidade && `<span><i data-lucide="building-2"></i>${esc(c.entidade)}</span>`,
  ].filter(Boolean).join('');
  return `
    <a class="curso" href="curso.html?id=${encodeURIComponent(c.id)}" data-area="${esc(c.area)}"
       data-busca="${esc(semAcentos([c.titulo, c.codigo, c.area, c.entidade, c.empresa].join(' ')))}">
      <span class="curso__icone" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
      <span class="curso__area">${esc(c.area)}${c.codigo ? ' · ' + esc(c.codigo) : ''}</span>
      <h3 class="curso__titulo">${esc(c.titulo)}</h3>
      ${c.resumo ? `<p class="curso__resumo">${esc(c.resumo)}</p>` : ''}
      <span class="curso__meta">${meta}</span>
      <span class="curso__seta"><i data-lucide="arrow-right"></i></span>
    </a>`;
}

function filtrar() {
  const q = semAcentos($('#busca').value.trim());
  const area = document.querySelector('.filtro[aria-pressed="true"]')?.dataset.area || '';
  let vis = 0;
  document.querySelectorAll('.curso').forEach((el) => {
    const ok = (!area || el.dataset.area === area) && (!q || el.dataset.busca.includes(q));
    el.hidden = !ok;
    if (ok) vis++;
  });
  $('#sem-resultados').hidden = vis > 0;
}

function paginaInicio() {
  const f = CAT.formador;
  $('#formador-nome').textContent = f.nome;
  $('#formador-titulo').textContent = f.titulo;
  $('#formador-resumo').textContent = f.resumo;
  const cs = CAT.cursos;
  const nSess = cs.reduce((n, c) => n + c.sessoes.length, 0);
  const nFich = cs.reduce((n, c) => n + totalFichas(c), 0);
  $('#numeros').innerHTML = [
    [cs.length, 'formação', 'formações'], [nSess, 'sessão', 'sessões'], [nFich, 'ficha online', 'fichas online'],
  ].map(([n, a, b]) => `<div><strong>${n}</strong><span>${n === 1 ? a : b}</span></div>`).join('');

  const areas = [...new Set(cs.map((c) => c.area))];
  $('#filtros').innerHTML = ['Todas', ...areas]
    .map((a, i) => `<button class="filtro" type="button" data-area="${i ? esc(a) : ''}" aria-pressed="${i === 0}">${esc(a)}</button>`)
    .join('');
  $('#filtros').addEventListener('click', (e) => {
    const b = e.target.closest('.filtro');
    if (!b) return;
    document.querySelectorAll('.filtro').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    filtrar();
  });
  $('#busca').addEventListener('input', filtrar);
  $('#lista-cursos').innerHTML = cs.map(cartaoCurso).join('');
}

/* ---------------------------------------------------------------- curso */

function botoesFichas(fichas = []) {
  if (!fichas.length) return '';
  const itens = fichas.map((f) => `
    <a class="ficha-link" href="${esc(urlFicha(f.codigo))}" target="_blank" rel="noopener">
      <i data-lucide="clipboard-check"></i><span>${esc(f.titulo)}</span>${f.duracao ? `<small>${esc(f.duracao)}</small>` : ''}</a>`).join('');
  return `<div class="fichas"><span class="fichas__titulo">Fichas online</span>${itens}</div>`;
}

function linhaSessao(s) {
  const acoes = [
    s.apresentacao && `<a class="btn" href="${esc(s.apresentacao)}"><i data-lucide="presentation"></i>Abrir apresentação</a>`,
    s.pdf && `<a class="btn btn--sec" href="${esc(s.pdf)}" download><i data-lucide="file-down"></i>PDF</a>`,
  ].filter(Boolean).join('');
  return `
    <article class="sessao" id="s${s.numero}">
      <div class="sessao__num"><small>Sessão</small>${String(s.numero).padStart(2, '0')}</div>
      <div class="sessao__corpo">
        <h3>${esc(s.titulo)}</h3>
        ${s.resumo && s.resumo !== s.titulo ? `<p>${esc(s.resumo)}</p>` : ''}
        ${botoesFichas(s.fichas)}
      </div>
      <div class="sessao__acoes">${acoes}</div>
    </article>`;
}

function paginaCurso() {
  const id = new URLSearchParams(location.search).get('id');
  const c = CAT.cursos.find((x) => x.id === id);
  if (!c) return location.replace('index.html');
  document.title = `${nomeCurso(c)} · ${CAT.formador.nome}`;
  $('#curso-area').textContent = c.codigo ? `${c.area} · ${c.codigo}` : c.area;
  $('#curso-titulo').textContent = c.titulo;
  $('#curso-resumo').textContent = c.resumo || '';
  $('#curso-ficha').innerHTML = [
    c.entidade && ['Entidade formadora', c.entidade],
    c.empresa && ['Empresa', c.empresa],
    c.duracao && ['Duração', c.duracao],
    ['Formador', CAT.formador.nome],
  ].filter(Boolean).map(([t, v]) => `<div><dt>${esc(t)}</dt><dd>${esc(v)}</dd></div>`).join('');

  $('#curso-manual').innerHTML = c.manual_formando
    ? `<a class="btn" href="${esc(c.manual_formando)}" download><i data-lucide="book-open"></i>Manual do formando (PDF)</a>`
    : '';
  $('#lista-sessoes').innerHTML = c.sessoes.map(linhaSessao).join('') ||
    '<p class="vazio">As sessões desta formação vão aparecer aqui.</p>';
  const av = $('#avaliacao');
  if (c.avaliacao.length) {
    av.hidden = false;
    $('#lista-avaliacao').innerHTML = botoesFichas(c.avaliacao);
  }
}

/* ---------------------------------------------------------------- arranque */

function comum() {
  document.querySelectorAll('[data-formador]').forEach((n) => (n.textContent = CAT.formador.nome));
  const ano = $('#ano');
  if (ano) ano.textContent = new Date().getFullYear();
}

(async () => {
  try {
    CAT = await carregar();
  } catch {
    const m = document.querySelector('main');
    if (m) m.insertAdjacentHTML('afterbegin', '<p class="envolve erro">Não foi possível carregar as formações. Tente recarregar a página.</p>');
    return;
  }
  const pagina = document.body.dataset.pagina;
  if (pagina === 'inicio') paginaInicio();
  if (pagina === 'curso') paginaCurso();
  comum();
  window.lucide?.createIcons();
})();
