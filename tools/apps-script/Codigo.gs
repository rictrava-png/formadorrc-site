/**
 * Portal Formação — Acessos (formadorrc.pt)
 *
 * Folhas:
 *   Formandos  — E-mail | Nome | Senha | Turma | Ativo | Perfil | Último acesso
 *   Turmas     — Turma | UC 1 | UC 2 | UC 3 | UC 4 | UC 5
 *   Formações  — lista das formações do site (atualizada pelo menu; não editar)
 *
 * Instalação (uma vez):
 *   1. Menu «Portal Formação» › «Preparar folhas».
 *   2. Implementar › Nova implementação › Aplicação Web
 *      (Executar como: Eu · Quem tem acesso: Qualquer pessoa) › copiar o URL /exec.
 *   3. Menu «Portal Formação» › «Mostrar chave do site» › colar a chave e o URL no Cloudflare.
 */

const FOLHA_FORMANDOS = 'Formandos';
const FOLHA_TURMAS = 'Turmas';
const FOLHA_FORMACOES = 'Formações';
const SITE = 'https://formadorrc.pt';
const N_UC = 5;

/* ------------------------------------------------------------ menu */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Portal Formação')
    .addItem('Preparar folhas', 'prepararFolhas')
    .addItem('Atualizar lista de formações', 'atualizarFormacoes')
    .addSeparator()
    .addItem('Mostrar chave do site', 'mostrarChave')
    .addToUi();
}

function chave_() {
  const props = PropertiesService.getScriptProperties();
  let chave = props.getProperty('CHAVE');
  if (!chave) {
    chave = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('CHAVE', chave);
  }
  return chave;
}

function mostrarChave() {
  const html = HtmlService.createHtmlOutput(
    '<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">' +
    '<p>Copie esta chave para o Cloudflare (variável <b>GAS_CHAVE</b>):</p>' +
    '<textarea style="width:100%;height:70px;font-family:monospace" readonly onclick="this.select()">' + chave_() + '</textarea>' +
    '<p style="color:#666">Não partilhe esta chave com ninguém.</p></div>'
  ).setWidth(460).setHeight(220);
  SpreadsheetApp.getUi().showModalDialog(html, 'Chave do site');
}

/* ------------------------------------------------------------ preparação */

function prepararFolhas() {
  const ss = SpreadsheetApp.getActive();
  const folha = (nome, cab, larguras) => {
    let f = ss.getSheetByName(nome);
    if (!f) f = ss.insertSheet(nome);
    if (f.getLastRow() === 0) f.appendRow(cab);
    f.getRange(1, 1, 1, cab.length).setFontWeight('bold').setBackground('#0B3B4F').setFontColor('#FFFFFF');
    f.setFrozenRows(1);
    larguras.forEach((l, i) => f.setColumnWidth(i + 1, l));
    return f;
  };

  const forms = folha(FOLHA_FORMACOES, ['Formação', 'ID (não alterar)'], [460, 320]);
  const turmas = folha(FOLHA_TURMAS, ['Turma'].concat(Array.from({ length: N_UC }, (_, i) => 'UC ' + (i + 1))), [260, 300, 300, 300, 300, 300]);
  const formandos = folha(FOLHA_FORMANDOS, ['E-mail', 'Nome', 'Senha', 'Turma', 'Ativo', 'Perfil', 'Último acesso'], [260, 220, 140, 260, 80, 110, 160]);

  // Validações
  const lista = (valores) => SpreadsheetApp.newDataValidation().requireValueInList(valores, true).setAllowInvalid(false).build();
  formandos.getRange('E2:E').setDataValidation(lista(['Sim', 'Não']));
  formandos.getRange('F2:F').setDataValidation(lista(['Formando', 'Formador']));
  formandos.getRange('D2:D').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(turmas.getRange('A2:A'), true).setAllowInvalid(true).build());
  turmas.getRange(2, 2, turmas.getMaxRows() - 1, N_UC).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(forms.getRange('A2:A'), true).setAllowInvalid(false).build());

  // Exemplo: o próprio formador
  if (formandos.getLastRow() === 1) {
    formandos.appendRow([Session.getActiveUser().getEmail() || 'o.seu.email@exemplo.pt', 'Ricardo Carvalho', 'mudar-esta-senha', '', 'Sim', 'Formador', '']);
  }
  chave_();
  try { atualizarFormacoes(true); } catch (e) { /* o site pode ainda não ter a chave */ }
  SpreadsheetApp.getActive().toast('Folhas preparadas. Falta implementar como Aplicação Web.', 'Portal Formação', 8);
}

/** Vai buscar ao site a lista atual de formações (para os menus da folha Turmas). */
function atualizarFormacoes(silencioso) {
  const r = UrlFetchApp.fetch(SITE + '/api/formacoes', { headers: { 'x-chave': chave_() }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) {
    if (silencioso !== true) SpreadsheetApp.getUi().alert('O site ainda não aceita esta chave. Confirme a variável GAS_CHAVE no Cloudflare.');
    return;
  }
  const dados = JSON.parse(r.getContentText()).formacoes;
  const f = SpreadsheetApp.getActive().getSheetByName(FOLHA_FORMACOES);
  if (f.getLastRow() > 1) f.getRange(2, 1, f.getLastRow() - 1, 2).clearContent();
  if (dados.length) f.getRange(2, 1, dados.length, 2).setValues(dados.map((d) => [d.etiqueta, d.id]));
  if (silencioso !== true) SpreadsheetApp.getActive().toast(dados.length + ' formações atualizadas.', 'Portal Formação', 5);
}

/* ------------------------------------------------------------ lógica de acesso */

function linhas_(nome) {
  const f = SpreadsheetApp.getActive().getSheetByName(nome);
  if (!f || f.getLastRow() < 2) return [];
  return f.getRange(2, 1, f.getLastRow() - 1, f.getLastColumn()).getValues();
}

function ucsDaTurma_(turma) {
  const idPorEtiqueta = {};
  linhas_(FOLHA_FORMACOES).forEach((l) => { if (l[0]) idPorEtiqueta[String(l[0]).trim()] = String(l[1]).trim(); });
  const linha = linhas_(FOLHA_TURMAS).find((l) => String(l[0]).trim() === String(turma).trim());
  if (!linha) return [];
  return linha.slice(1).map((v) => idPorEtiqueta[String(v).trim()]).filter(Boolean);
}

function procurarFormando_(email) {
  const f = SpreadsheetApp.getActive().getSheetByName(FOLHA_FORMANDOS);
  const dados = linhas_(FOLHA_FORMANDOS);
  for (let i = 0; i < dados.length; i++) {
    if (String(dados[i][0]).trim().toLowerCase() === email) return { folha: f, linha: i + 2, v: dados[i] };
  }
  return null;
}

function respostaFormando_(v) {
  const perfil = String(v[5] || 'Formando').trim() === 'Formador' ? 'Formador' : 'Formando';
  return {
    ok: true,
    email: String(v[0]).trim().toLowerCase(),
    nome: String(v[1] || '').trim(),
    perfil: perfil,
    ucs: perfil === 'Formador' ? [] : ucsDaTurma_(v[3]),
  };
}

const ativo_ = (v) => String(v[4] || '').trim().toLowerCase() === 'sim';

/* ------------------------------------------------------------ gestão de acessos (só formador, pelo site) */

function eAdmin_(email) {
  const f = procurarFormando_(String(email || '').trim().toLowerCase());
  return Boolean(f && ativo_(f.v) && String(f.v[5]).trim() === 'Formador');
}

function mapaFormacoes_() {
  const porId = {};
  const porEtiqueta = {};
  linhas_(FOLHA_FORMACOES).forEach((l) => {
    const et = String(l[0]).trim();
    const id = String(l[1]).trim();
    if (et && id) { porId[id] = et; porEtiqueta[et] = id; }
  });
  return { porId: porId, porEtiqueta: porEtiqueta };
}

function novaSenha_() {
  const c = 'bcdfghjkmnprstvz';
  const v = 'aeiou';
  const r = (t) => t.charAt(Math.floor(Math.random() * t.length));
  return r(c) + r(v) + r(c) + r(v) + String(Math.floor(1000 + Math.random() * 9000));
}

function escreverSenha_(folha, linha, senha) {
  const celula = folha.getRange(linha, 3);
  celula.setNumberFormat('@');
  celula.setValue(senha);
}

const dataTexto_ = (d) => (d instanceof Date ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm') : String(d || ''));

function adminDados_() {
  const mapa = mapaFormacoes_();
  return {
    ok: true,
    formandos: linhas_(FOLHA_FORMANDOS).filter((l) => String(l[0]).trim()).map((l) => ({
      email: String(l[0]).trim().toLowerCase(),
      nome: String(l[1] || '').trim(),
      turma: String(l[3] || '').trim(),
      ativo: ativo_(l),
      perfil: String(l[5] || 'Formando').trim() === 'Formador' ? 'Formador' : 'Formando',
      ultimo: dataTexto_(l[6]),
    })),
    turmas: linhas_(FOLHA_TURMAS).filter((l) => String(l[0]).trim()).map((l) => ({
      nome: String(l[0]).trim(),
      ucs: l.slice(1, 1 + N_UC).map((v) => mapa.porEtiqueta[String(v).trim()]).filter(Boolean),
    })),
    formacoes: linhas_(FOLHA_FORMACOES).filter((l) => l[0] && l[1]).map((l) => ({ id: String(l[1]).trim(), etiqueta: String(l[0]).trim() })),
  };
}

function turmaExiste_(nome) {
  return linhas_(FOLHA_TURMAS).some((l) => String(l[0]).trim() === nome);
}

function adminGuardarFormando_(p) {
  const email = String(p.email || '').trim().toLowerCase();
  const nome = String(p.nome || '').trim();
  const turma = String(p.turma || '').trim();
  const original = String(p.original || '').trim().toLowerCase();
  let senha = String(p.senha || '').trim();
  if (!/^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(email)) return { ok: false, erro: 'E-mail inválido.' };
  if (!nome) return { ok: false, erro: 'Indique o nome.' };
  if (turma && !turmaExiste_(turma)) return { ok: false, erro: 'Essa turma não existe.' };
  const alvo = original ? procurarFormando_(original) : null;
  if (original && !alvo) return { ok: false, erro: 'Formando não encontrado.' };
  const repetido = procurarFormando_(email);
  if (repetido && (!alvo || repetido.linha !== alvo.linha)) return { ok: false, erro: 'Já existe alguém com esse e-mail.' };
  const f = SpreadsheetApp.getActive().getSheetByName(FOLHA_FORMANDOS);
  if (alvo) {
    f.getRange(alvo.linha, 1, 1, 2).setValues([[email, nome]]);
    f.getRange(alvo.linha, 4).setValue(turma);
    if (senha) escreverSenha_(f, alvo.linha, senha);
    return { ok: true, senha: senha || null };
  }
  if (!senha) senha = novaSenha_();
  f.appendRow([email, nome, '', turma, 'Sim', 'Formando', '']);
  escreverSenha_(f, f.getLastRow(), senha);
  return { ok: true, senha: senha };
}

function adminAtivo_(p) {
  const email = String(p.email || '').trim().toLowerCase();
  if (email === String(p.admin || '').trim().toLowerCase()) return { ok: false, erro: 'Não pode desativar a sua própria conta.' };
  const alvo = procurarFormando_(email);
  if (!alvo) return { ok: false, erro: 'Formando não encontrado.' };
  alvo.folha.getRange(alvo.linha, 5).setValue(p.ativo ? 'Sim' : 'Não');
  return { ok: true };
}

function adminSenha_(p) {
  const alvo = procurarFormando_(String(p.email || '').trim().toLowerCase());
  if (!alvo) return { ok: false, erro: 'Formando não encontrado.' };
  if (p.nova) {
    const senha = novaSenha_();
    escreverSenha_(alvo.folha, alvo.linha, senha);
    return { ok: true, senha: senha };
  }
  return { ok: true, senha: String(alvo.v[2]) };
}

function adminGuardarTurma_(p) {
  const nome = String(p.nome || '').trim();
  const original = String(p.original || '').trim();
  const ids = Array.isArray(p.ucs) ? p.ucs : [];
  if (!nome) return { ok: false, erro: 'Indique o nome da turma.' };
  if (ids.length > N_UC) return { ok: false, erro: 'Cada turma pode ter no máximo ' + N_UC + ' UC.' };
  const mapa = mapaFormacoes_();
  const etiquetas = ids.map((id) => mapa.porId[id]);
  if (etiquetas.some((e) => !e)) return { ok: false, erro: 'Há uma formação desconhecida. Atualize a lista de formações.' };
  while (etiquetas.length < N_UC) etiquetas.push('');
  const f = SpreadsheetApp.getActive().getSheetByName(FOLHA_TURMAS);
  const dados = linhas_(FOLHA_TURMAS);
  const pos = original ? dados.findIndex((l) => String(l[0]).trim() === original) : -1;
  if (original && pos < 0) return { ok: false, erro: 'Turma não encontrada.' };
  if (nome !== original && turmaExiste_(nome)) return { ok: false, erro: 'Já existe uma turma com esse nome.' };
  if (pos >= 0) {
    f.getRange(pos + 2, 1, 1, 1 + N_UC).setValues([[nome].concat(etiquetas)]);
    if (nome !== original) {
      const fo = SpreadsheetApp.getActive().getSheetByName(FOLHA_FORMANDOS);
      linhas_(FOLHA_FORMANDOS).forEach((l, i) => { if (String(l[3]).trim() === original) fo.getRange(i + 2, 4).setValue(nome); });
    }
  } else {
    f.appendRow([nome].concat(etiquetas));
  }
  return { ok: true };
}

const ACOES_ADMIN_ = {
  admin_dados: adminDados_,
  admin_guardar_formando: adminGuardarFormando_,
  admin_ativo: adminAtivo_,
  admin_senha: adminSenha_,
  admin_guardar_turma: adminGuardarTurma_,
};

/* ------------------------------------------------------------ Aplicação Web */

function doPost(e) {
  const saida = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  let p;
  try { p = JSON.parse(e.postData.contents); } catch (err) { return saida({ ok: false, erro: 'Pedido inválido.' }); }
  if (p.chave !== chave_()) return saida({ ok: false, erro: 'Não autorizado.' });

  if (String(p.acao || '').indexOf('admin_') === 0) {
    const fn = ACOES_ADMIN_[p.acao];
    if (!fn) return saida({ ok: false, erro: 'Ação desconhecida.' });
    if (!eAdmin_(p.admin)) return saida({ ok: false, erro: 'Só o formador pode gerir acessos.' });
    const tranca = LockService.getScriptLock();
    tranca.waitLock(10000);
    try {
      const r = fn(p);
      SpreadsheetApp.flush();
      return saida(r);
    } finally {
      tranca.releaseLock();
    }
  }

  const email = String(p.email || '').trim().toLowerCase();
  const f = procurarFormando_(email);

  if (p.acao === 'login') {
    if (!f || String(f.v[2]) !== String(p.senha) ) return saida({ ok: false, erro: 'E-mail ou senha incorretos.' });
    if (!ativo_(f.v)) return saida({ ok: false, erro: 'O seu acesso não está ativo. Fale com o formador.' });
    f.folha.getRange(f.linha, 7).setValue(new Date());
    return saida(respostaFormando_(f.v));
  }

  if (p.acao === 'verificar') {
    if (!f || !ativo_(f.v)) return saida({ ok: false });
    return saida(respostaFormando_(f.v));
  }

  return saida({ ok: false, erro: 'Ação desconhecida.' });
}

function doGet() {
  return ContentService.createTextOutput('Portal Formação — serviço de acessos ativo.');
}
