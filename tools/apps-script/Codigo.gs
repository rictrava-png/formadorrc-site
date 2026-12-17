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

/* ------------------------------------------------------------ Aplicação Web */

function doPost(e) {
  const saida = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  let p;
  try { p = JSON.parse(e.postData.contents); } catch (err) { return saida({ ok: false, erro: 'Pedido inválido.' }); }
  if (p.chave !== chave_()) return saida({ ok: false, erro: 'Não autorizado.' });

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
