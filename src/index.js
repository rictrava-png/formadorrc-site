/**
 * formadorrc.pt — servidor de login.
 *
 * Os ficheiros do site são estáticos (pasta «site»). Este Worker:
 *  - valida o login (e-mail + senha) no Sheets «Portal Formação — Acessos», através do Apps Script;
 *  - guarda a sessão num cookie assinado (HMAC);
 *  - só entrega os materiais (/m/<hash>/…) das UC a que o formando tem direito.
 *
 * Variáveis secretas (Cloudflare › Worker › Settings › Variables and Secrets):
 *  GAS_URL         endereço /exec do Apps Script do Sheets de acessos
 *  GAS_CHAVE       chave secreta (a mesma que o Apps Script mostra no menu)
 *  SESSAO_SEGREDO  (opcional) texto aleatório para assinar as sessões; sem ele usa-se a GAS_CHAVE
 */

const COOKIE = 'formadorrc_sessao';
const DURACAO_SESSAO = 30 * 24 * 3600;   // 30 dias
const REVALIDAR_APOS = 10 * 60;           // confirma no Sheets de 10 em 10 minutos

const enc = new TextEncoder();
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const agora = () => Math.floor(Date.now() / 1000);

const json = (dados, estado = 200, extra = {}) =>
  new Response(JSON.stringify(dados), {
    status: estado,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });

/* ------------------------------------------------------------ sessão */

async function chaveHmac(env) {
  return crypto.subtle.importKey('raw', enc.encode(env.SESSAO_SEGREDO || 'sessao:' + env.GAS_CHAVE), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function assinar(env, dados) {
  const corpo = b64url(enc.encode(JSON.stringify(dados)));
  const assinatura = await crypto.subtle.sign('HMAC', await chaveHmac(env), enc.encode(corpo));
  return `${corpo}.${b64url(assinatura)}`;
}

async function lerSessao(env, request) {
  const cookie = request.headers.get('cookie') || '';
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!m) return null;
  const [corpo, assinatura] = m[1].split('.');
  if (!corpo || !assinatura) return null;
  const valida = await crypto.subtle.verify('HMAC', await chaveHmac(env), deB64url(assinatura), enc.encode(corpo));
  if (!valida) return null;
  const s = JSON.parse(new TextDecoder().decode(deB64url(corpo)));
  if (!s.exp || s.exp < agora()) return null;
  return s;
}

const cabecalhoCookie = (valor, maxAge) =>
  `${COOKIE}=${valor}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

async function novaSessao(env, u) {
  const s = { e: u.email, n: u.nome, p: u.perfil, u: u.ucs || [], t: agora(), exp: agora() + DURACAO_SESSAO };
  return { sessao: s, cookie: cabecalhoCookie(await assinar(env, s), DURACAO_SESSAO) };
}

/* ------------------------------------------------------------ Apps Script */

async function perguntarSheets(env, dados) {
  const r = await fetch(env.GAS_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...dados, chave: env.GAS_CHAVE }),
    redirect: 'follow',
  });
  if (!r.ok) throw new Error(`Apps Script respondeu ${r.status}`);
  return r.json();
}

/** Confirma no Sheets se a sessão continua válida (ativo, turma, UC); devolve sessão atualizada ou null. */
// /api/eu (cada página aberta) confirma sempre com a Sheet, para as UC novas aparecerem logo;
// os ficheiros (/m/…) usam a sessão guardada até 10 minutos.
async function revalidar(env, s, forcar = false) {
  const idade = agora() - s.t;
  if (idade < (forcar ? 15 : REVALIDAR_APOS)) return { sessao: s, cookie: null };
  try {
    const r = await perguntarSheets(env, { acao: 'verificar', email: s.e });
    if (!r.ok) return null;
    return novaSessao(env, r);
  } catch {
    return { sessao: s, cookie: null }; // Sheets indisponível: mantém a sessão atual
  }
}

/* ------------------------------------------------------------ Entrar com Google (e-mails autorizados na Sheet) */

let chavesGoogle = null; // { exp, keys }

async function certificadosGoogle() {
  if (chavesGoogle && chavesGoogle.exp > Date.now()) return chavesGoogle.keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { cf: { cacheTtl: 3600 } });
  const { keys } = await r.json();
  chavesGoogle = { exp: Date.now() + 3600e3, keys };
  return keys;
}

/** Valida o ID token do «Entrar com Google»; devolve o e-mail confirmado ou null. */
async function validarTokenGoogle(token, clienteId, chaves = null) {
  const partes = String(token || '').split('.');
  if (partes.length !== 3 || !clienteId) return null;
  const [h, p, a] = partes;
  const cab = JSON.parse(new TextDecoder().decode(deB64url(h)));
  if (cab.alg !== 'RS256') return null;
  const jwk = (chaves || (await certificadosGoogle())).find((k) => k.kid === cab.kid);
  if (!jwk) return null;
  const chave = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', chave, deB64url(a), enc.encode(`${h}.${p}`));
  if (!ok) return null;
  const d = JSON.parse(new TextDecoder().decode(deB64url(p)));
  const emissorOk = d.iss === 'accounts.google.com' || d.iss === 'https://accounts.google.com';
  if (!emissorOk || d.aud !== clienteId || !d.exp || d.exp < agora() || d.email_verified !== true) return null;
  return String(d.email).toLowerCase();
}

/* ------------------------------------------------------------ catálogo privado */

async function catalogo(env, request) {
  const r = await env.ASSETS.fetch(new Request(new URL('/_privado/catalogo.json', request.url)));
  return r.json();
}

const podeVer = (s, idCurso) => s.p === 'Formador' || (s.u || []).includes(idCurso);

/* ------------------------------------------------------------ pedidos */

const ACOES_ADMIN = ['admin_dados', 'admin_guardar_formando', 'admin_ativo', 'admin_senha', 'admin_guardar_turma'];

export { validarTokenGoogle };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const caminho = url.pathname;

    // Configuração em falta: avisa em vez de falhar em silêncio
    if (caminho.startsWith('/api/') && (!env.GAS_URL || !env.GAS_CHAVE)) {
      return json({ ok: false, erro: 'O login ainda não está configurado no servidor.' }, 503);
    }

    if (caminho === '/api/login' && request.method === 'POST') {
      let corpo;
      try { corpo = await request.json(); } catch { return json({ ok: false, erro: 'Pedido inválido.' }, 400); }
      const email = String(corpo.email || '').trim().toLowerCase();
      const senha = String(corpo.senha || '');
      if (!email || !senha) return json({ ok: false, erro: 'Indique o e-mail e a senha.' }, 400);
      let r;
      try { r = await perguntarSheets(env, { acao: 'login', email, senha }); }
      catch { return json({ ok: false, erro: 'Não foi possível validar o acesso. Tente daqui a pouco.' }, 502); }
      if (!r.ok) {
        await new Promise((res) => setTimeout(res, 800)); // trava tentativas sucessivas
        return json({ ok: false, erro: r.erro || 'E-mail ou senha incorretos.' }, 401);
      }
      const { cookie } = await novaSessao(env, r);
      return json({ ok: true }, 200, { 'set-cookie': cookie });
    }

    if (caminho === '/api/registar' && request.method === 'POST') {
      let corpo;
      try { corpo = await request.json(); } catch { return json({ ok: false, erro: 'Pedido inválido.' }, 400); }
      const email = String(corpo.email || '').trim().toLowerCase();
      const senha = String(corpo.senha || '');
      if (!email || !senha) return json({ ok: false, erro: 'Indique o e-mail e a senha.' }, 400);
      if (senha.length < 6) return json({ ok: false, erro: 'A senha tem de ter pelo menos 6 caracteres.' }, 400);
      let r;
      try { r = await perguntarSheets(env, { acao: 'registar', email, senha }); }
      catch { return json({ ok: false, erro: 'Não foi possível criar a conta. Tente daqui a pouco.' }, 502); }
      if (!r.ok) {
        await new Promise((res) => setTimeout(res, 800));
        return json({ ok: false, erro: r.erro || 'Não foi possível criar a conta.' }, 400);
      }
      const { cookie } = await novaSessao(env, r);
      return json({ ok: true }, 200, { 'set-cookie': cookie });
    }

    if (caminho === '/api/google' && request.method === 'POST') {
      let corpo;
      try { corpo = await request.json(); } catch { return json({ ok: false, erro: 'Pedido inválido.' }, 400); }
      const cat = await catalogo(env, request);
      let email = null;
      try { email = await validarTokenGoogle(corpo.credential, cat.google_client_id); } catch { email = null; }
      if (!email) return json({ ok: false, erro: 'Não foi possível confirmar a conta Google.' }, 401);
      let r;
      try { r = await perguntarSheets(env, { acao: 'verificar', email, marcar: true }); }
      catch { return json({ ok: false, erro: 'Não foi possível validar o acesso. Tente daqui a pouco.' }, 502); }
      if (!r.ok) {
        return json({ ok: false, erro: `A conta ${email} não está autorizada. Peça ao formador para registar este e-mail.` }, 403);
      }
      const { cookie } = await novaSessao(env, r);
      return json({ ok: true }, 200, { 'set-cookie': cookie });
    }

    if (caminho === '/api/sair') {
      return json({ ok: true }, 200, { 'set-cookie': cabecalhoCookie('', 0) });
    }

    if (caminho === '/api/formacoes') {
      // Lista para o menu do Sheets («Atualizar lista de formações»)
      if (request.headers.get('x-chave') !== env.GAS_CHAVE && url.searchParams.get('chave') !== env.GAS_CHAVE) {
        return json({ ok: false }, 403);
      }
      const cat = await catalogo(env, request);
      return json({ ok: true, formacoes: cat.cursos.map((c) => ({ id: c.id, etiqueta: c.codigo ? `${c.codigo} · ${c.titulo}` : c.titulo })) });
    }

    // Gestão de acessos (página /acessos.html): só a sessão do formador; a Sheet volta a confirmar o perfil
    if (caminho === '/api/admin' && request.method === 'POST') {
      const origem = request.headers.get('origin');
      if (origem && origem !== url.origin) return json({ ok: false, erro: 'Origem inválida.' }, 403);
      const s = await lerSessao(env, request);
      if (!s || s.p !== 'Formador') return json({ ok: false, erro: 'Só o formador pode gerir acessos.' }, 403);
      let corpo;
      try { corpo = await request.json(); } catch { return json({ ok: false, erro: 'Pedido inválido.' }, 400); }
      if (!ACOES_ADMIN.includes(corpo.acao)) return json({ ok: false, erro: 'Ação desconhecida.' }, 400);
      let r;
      try { r = await perguntarSheets(env, { ...corpo, admin: s.e }); }
      catch { return json({ ok: false, erro: 'A Sheet não respondeu. Tente outra vez.' }, 502); }
      return json(r, r.ok ? 200 : 400);
    }

    // A partir daqui é preciso sessão
    const precisaSessao = caminho === '/api/eu' || caminho.startsWith('/m/') || caminho.startsWith('/_privado/');
    if (!precisaSessao) return env.ASSETS.fetch(request);

    if (caminho.startsWith('/_privado/')) return new Response('Não encontrado', { status: 404 });

    const lida = await lerSessao(env, request);
    if (!lida) {
      return caminho === '/api/eu' ? json({ ok: false }, 401) : Response.redirect(new URL('/', url), 302);
    }
    const atual = await revalidar(env, lida, caminho === '/api/eu');
    if (!atual) {
      const sair = { 'set-cookie': cabecalhoCookie('', 0) };
      return caminho === '/api/eu'
        ? json({ ok: false, erro: 'O seu acesso foi desativado.' }, 401, sair)
        : new Response(null, { status: 302, headers: { location: '/', ...sair } });
    }
    const s = atual.sessao;
    const extra = atual.cookie ? { 'set-cookie': atual.cookie } : {};
    const cat = await catalogo(env, request);

    if (caminho === '/api/eu') {
      const cursos = cat.cursos.filter((c) => podeVer(s, c.id));
      return json({
        ok: true,
        formador: cat.formador, fichas_url: cat.fichas_url, areas: cat.areas,
        utilizador: { nome: s.n, email: s.e, perfil: s.p },
        turma: { nome: s.p === 'Formador' ? 'Todas as formações' : 'A minha formação', formador: s.p === 'Formador' },
        cursos,
        ...(s.p === 'Formador' ? { gestao: cat.gestao || [] } : {}),
      }, 200, extra);
    }

    // Materiais: /m/<hash>/… só para quem tem direito à UC desse hash
    const hash = caminho.split('/')[2];
    const curso = cat.cursos.find((c) => c.base === `m/${hash}`);
    if (!curso || !podeVer(s, curso.id)) return new Response('Sem acesso a este material.', { status: 403 });
    const resposta = await env.ASSETS.fetch(request);
    const r = new Response(resposta.body, resposta);
    r.headers.set('cache-control', 'private, max-age=3600');
    if (extra['set-cookie']) r.headers.append('set-cookie', extra['set-cookie']);
    return r;
  },
};
