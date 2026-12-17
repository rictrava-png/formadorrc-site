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

## Turmas e acesso

O site não mostra nada sem código. Cada turma está em `tools/formacoes.json` › `turmas`:

```json
{ "nome": "UC 0404 · CFGE Fafe 2026", "formacoes": ["UC0404_Organizacao_pessoal_gestao_tempo"] }
```

- O código é criado automaticamente na primeira geração (campo `codigo`).
- Link direto da turma: `https://formadorrc.pt/?c=CÓDIGO`
- `codigo_formador` dá acesso a todas as formações.
- Para fechar uma turma: `"ativa": false`.
- Os materiais ficam em `/m/<hash>/` (endereços não adivinháveis); não há catálogo público.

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
