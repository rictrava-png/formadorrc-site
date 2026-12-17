# formadorrc.pt — Portal de formação de Ricardo Carvalho

O site é **gerado automaticamente** a partir da pasta de formação do Google Drive (`##_Formação_2026`).
Não se edita `site/` à mão: volta-se a gerar.

| Caminho | Conteúdo |
|---|---|
| `tools/gerar.py` | Gerador: lê o Drive e escreve `site/` |
| `tools/formacoes.json` | Título, código, área, entidade e duração de cada formação |
| `tools/modelo/` | Páginas, estilos e script do portal |
| `site/` | Resultado publicado pelo Cloudflare |
| `wrangler.jsonc` | Configuração do Cloudflare (publica `site/`) |

## Acessos (login)

Os formandos entram com **e-mail e senha**; o formador também pode usar «Entrar com Google» (cliente OAuth em `formacoes.json` › `google_client_id`, projeto Google Cloud glass-amplifier-359923, só perfil Formador). Acessos geridos na Google Sheet «Portal Formação — Acessos»:

| Folha | Para quê |
|---|---|
| Formandos | E-mail, Nome, Senha, Turma, Ativo (Sim/Não), Perfil (Formando/Formador), Último acesso |
| Turmas | Cada turma e as UC que vê (menus com a lista da folha Formações) |
| Formações | Lista das formações do site — menu «Portal Formação › Atualizar lista de formações» |

- O código da Sheet está em `tools/apps-script/Codigo.gs` (implementado como Aplicação Web).
- O servidor (`src/index.js`) pergunta à Sheet no login e volta a confirmar a cada 10 minutos: desativar um formando ou mudar as UC da turma tem efeito em pouco tempo.
- `GAS_URL` (URL /exec) fica em `wrangler.jsonc` › `vars`. No Cloudflare (Settings › Variables and Secrets) só é preciso o secret `GAS_CHAVE` (menu «Mostrar chave do site»); `SESSAO_SEGREDO` é opcional.
- Os materiais (`/m/…`) só são servidos a quem tem sessão e acesso a essa UC. O catálogo completo fica em `site/_privado/` e nunca é público.
- Página **/acessos.html** (só formador): lista, cria e edita formandos, ativa/desativa, mostra/gera senhas e gere turmas. Fala com `/api/admin`, que exige sessão de Formador e só aceita as ações `admin_*`; a Sheet volta a confirmar o perfil em cada pedido.
- Teste local: `.dev.vars` com as três variáveis e `npx wrangler dev`.

## Atualizar

```bash
python3 tools/gerar.py "<caminho para ##_Formação_2026>"
git add -A && git commit -m "Atualiza formações" && git push
```

O Cloudflare publica cada `push` em cerca de 1 minuto.

## O que vai para o site

- Apresentações **sem as notas do formador** e o respetivo PDF
- Fichas online (código lido dos ficheiros `Ficha_*.gs`)
- Manual do formando (`*Manual_Formando*.pdf`)

O manual do formador, correções e planos de sessão **nunca** são publicados.
Para esconder uma formação: `"publicar": false` em `tools/formacoes.json`.
