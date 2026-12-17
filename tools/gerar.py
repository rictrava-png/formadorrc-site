#!/usr/bin/env python3
"""
Gera o site formadorrc.pt a partir da pasta de formação do Google Drive.

Uso:
    python3 tools/gerar.py <pasta ##_Formação_2026> [--saida site]

Estrutura esperada em cada formação:
    <Formação>/S01/Apresentacao_<CÓDIGO>-S01.html   (+ .pdf com o mesmo nome)
    <Formação>/S01/Ficha_<CÓDIGO>-S01.gs            (ficha online; o código é a chave FICHAS['…'])
    <Formação>/Avaliacao/*.gs  ou  TESTE_FINAL/*.gs (fichas de avaliação da formação)
    <Formação>/*Manual_Formando*.pdf                (manual do formando; na falta dele, o manual geral da UC)

Os metadados (título, entidade, duração…) vêm de tools/formacoes.json.
O que é publicado: apresentações SEM notas do formador, PDF, fichas online e manual do formando.
"""
import argparse
import hashlib
import json
import re
import secrets
import shutil
import sys
import unicodedata
from html import unescape
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
MODELO = RAIZ / 'tools' / 'modelo'

# ---------------------------------------------------------------- utilitários

def slug(texto: str) -> str:
    t = unicodedata.normalize('NFKD', texto).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')


def texto_limpo(html: str) -> str:
    return re.sub(r'\s+', ' ', unescape(re.sub(r'<[^>]+>', ' ', html))).strip()


def ler(p: Path) -> str:
    return p.read_text(encoding='utf-8', errors='ignore')

# ------------------------------------------------- apresentações para formandos

CSS_SEM_NOTAS = (
    '<style id="formando">'
    '.notes,aside.notes,#notes,#notas,#bNotes,#bnotes,#bNot,'
    'button[title*="Notas do formador"]{display:none!important}'
    'body.shownotes .notes{display:none!important}'
    '</style>'
)


def versao_formando(html: str) -> str:
    """Remove as notas do formador e esconde os botões/teclas que as mostram."""
    html = re.sub(r'<aside[^>]*class="[^"]*\bnotes\b[^"]*"[^>]*>.*?</aside>', '', html, flags=re.S | re.I)
    html = re.sub(r'<meta name="claude:search"[^>]*>\s*', '', html)
    html = html.replace(' · N notas', '').replace('N notas · ', '')
    return html.replace('</head>', CSS_SEM_NOTAS + '</head>', 1) if '</head>' in html else CSS_SEM_NOTAS + html


def titulo_sessao(html: str, nomes_formacao: list[str]) -> str:
    m = re.search(r'<title>(.*?)</title>', html, re.S)
    if not m:
        return ''
    partes = [p.strip() for p in unescape(m.group(1)).split(' · ')]
    nomes = {n.lower() for n in nomes_formacao if n}
    uteis = [p for p in partes
             if p.lower() not in nomes
             and not re.fullmatch(r'Sess[aã]o \d+', p)
             and not re.fullmatch(r'(UC|UFCD) ?\d+', p)]
    t = (uteis or partes)[0]
    return re.sub(r'^Sess[aã]o \d+\s*[—–-]\s*', '', t).strip()

# ------------------------------------------------------------------- fichas

def ler_ficha(gs: Path) -> dict | None:
    s = ler(gs)
    m = re.search(r"FICHAS\[['\"]([^'\"]+)['\"]\]", s)
    if not m:
        return None
    def campo(nome):
        c = re.search(nome + r"""['"]?\s*:\s*(['"])(.*?)\1""", s)
        return c.group(2) if c else ''
    minutos = re.search(r"minutos['\"]?\s*:\s*(\d+)", s)
    titulo = campo('titulo')
    tl = titulo.lower()
    if 'diagn' in tl:
        rotulo = 'Ficha de diagnóstico'
    elif 'teste' in tl:
        rotulo = 'Teste final' + (' (versão ' + re.search(r'vers[aã]o ([A-Z])', titulo).group(1) + ')' if re.search(r'vers[aã]o [A-Z]', titulo) else '')
    elif 'formativa' in tl:
        rotulo = 'Ficha formativa'
    elif 'final' in tl:
        rotulo = 'Ficha de trabalho final'
    else:
        rotulo = 'Ficha de trabalho'
        v = re.search(r'vers[aã]o ([A-Z])', titulo)
        if v:
            rotulo += f' (versão {v.group(1)})'
    return {
        'codigo': m.group(1),
        'titulo': rotulo,
        'subtitulo': campo('subtitulo'),
        'duracao': f'{minutos.group(1)} min' if minutos else '',
        'versao_de_teste': 'teste' in tl and bool(re.search(r'vers[aã]o [A-Z]', titulo)),
    }


def fichas_de(pasta: Path) -> list[dict]:
    fichas = [f for f in (ler_ficha(g) for g in sorted(pasta.glob('*.gs'))) if f]
    # Num teste com ficha-mãe, publica-se só a ficha-mãe (a app atribui a versão A/B).
    if any(f['titulo'] == 'Teste final' for f in fichas):
        fichas = [f for f in fichas if not f['versao_de_teste']]
    return fichas

# ------------------------------------------------------------------ manuais

EXCLUIR_MANUAL = re.compile(r'Formador|Resolu|Refer[eê]ncia|Corre[cç]|Solu[cç]', re.I)


def escolher_manual(pasta: Path):
    """Manual para formandos: o «Manual_Formando» ou, na falta dele, o manual geral da UC
    (nunca o do formador, de resoluções ou de referência)."""
    formando = sorted(pasta.glob('*Manual_Formando*.pdf'))
    if formando:
        return formando[0], 'Manual do formando'
    gerais = [p for p in pasta.glob('*Manual*.pdf') if not EXCLUIR_MANUAL.search(p.name)]
    if gerais:
        return sorted(gerais, key=lambda p: len(p.name))[0], 'Manual da formação'
    return None, ''

# ---------------------------------------------------------------- geração

def gerar(fonte: Path, saida: Path) -> dict:
    cfg = json.loads((RAIZ / 'tools' / 'formacoes.json').read_text(encoding='utf-8'))
    meta_todas = cfg.get('formacoes', {})
    if not cfg.get('sal'):
        cfg['sal'] = secrets.token_hex(16)
        (RAIZ / 'tools' / 'formacoes.json').write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    sal = cfg['sal']

    if saida.exists():
        shutil.rmtree(saida)
    shutil.copytree(MODELO, saida)

    cursos = []
    for pasta in sorted(p for p in fonte.iterdir() if p.is_dir() and not p.name.startswith(('_', '.'))):
        meta = meta_todas.get(pasta.name, {})
        if meta.get('publicar') is False:
            continue
        sessoes_dir = sorted(d for d in pasta.iterdir() if d.is_dir() and re.fullmatch(r'S\d+', d.name))
        manual_pdf, manual_titulo = escolher_manual(pasta)
        if not sessoes_dir and not manual_pdf:
            continue

        id_curso = slug(pasta.name)
        base = f"m/{hashlib.sha256((sal + pasta.name).encode()).hexdigest()[:16]}"
        destino = saida / base
        destino.mkdir(parents=True, exist_ok=True)
        titulo = meta.get('titulo') or pasta.name.replace('_', ' ')
        nomes = [titulo, meta.get('codigo', ''), (meta.get('codigo', '') + ' ' + titulo).strip()]

        sessoes = []
        for sd in sessoes_dir:
            n = int(sd.name[1:])
            apres = next(iter(sorted(sd.glob('Apresentacao_*.html'))), None)
            fichas = fichas_de(sd)
            item = {'numero': n, 'titulo': '', 'resumo': '', 'apresentacao': None, 'pdf': None, 'fichas': fichas}
            if apres:
                html = ler(apres)
                item['titulo'] = titulo_sessao(html, nomes)
                (destino / f's{n:02d}.html').write_text(versao_formando(html), encoding='utf-8')
                item['apresentacao'] = f'{base}/s{n:02d}.html'
                pdf = apres.with_suffix('.pdf')
                if pdf.exists():
                    shutil.copy2(pdf, destino / f's{n:02d}.pdf')
                    item['pdf'] = f'{base}/s{n:02d}.pdf'
            if fichas and fichas[0]['subtitulo']:
                item['resumo'] = fichas[0]['subtitulo']
            if not item['titulo']:
                item['titulo'] = item['resumo'] or f'Sessão {n}'
            if item['apresentacao'] or fichas:
                sessoes.append(item)

        avaliacao = []
        for sub in ('Avaliacao', 'TESTE_FINAL'):
            if (pasta / sub).is_dir():
                avaliacao += fichas_de(pasta / sub)

        manual = None
        if manual_pdf:
            shutil.copy2(manual_pdf, destino / 'manual.pdf')
            manual = f'{base}/manual.pdf'

        cursos.append({
            'id': id_curso,
            'pasta': pasta.name,
            'base': base,
            'titulo': titulo,
            'codigo': meta.get('codigo', ''),
            'area': meta.get('area', 'Formação'),
            'entidade': meta.get('entidade', ''),
            'empresa': meta.get('empresa', ''),
            'duracao': meta.get('duracao', ''),
            'resumo': meta.get('resumo', ''),
            'ordem': meta.get('ordem', 100),
            'manual': manual,
            'manual_titulo': manual_titulo if manual else '',
            'sessoes': sessoes,
            'avaliacao': avaliacao,
        })

    cursos.sort(key=lambda c: (c['ordem'], c['area'], c['titulo']))
    ini = saida / 'index.html'
    ini.write_text(ini.read_text(encoding='utf-8').replace('__GOOGLE_CLIENT_ID__', cfg.get('google_client_id', '')), encoding='utf-8')

    # Catálogo privado: só o servidor (Worker) o lê; o browser recebe apenas as UC do formando.
    privado = saida / '_privado'
    privado.mkdir()
    catalogo = {'formador': cfg['formador'], 'fichas_url': cfg['fichas_url'], 'areas': cfg.get('areas', {}), 'gestao': cfg.get('gestao', []), 'google_client_id': cfg.get('google_client_id', ''),
                'cursos': [{k: v for k, v in c.items() if k != 'pasta'} for c in cursos]}
    (privado / 'catalogo.json').write_text(json.dumps(catalogo, ensure_ascii=False), encoding='utf-8')
    return {'cursos': cursos}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('fonte', type=Path)
    ap.add_argument('--saida', type=Path, default=RAIZ / 'site')
    a = ap.parse_args()
    if not a.fonte.is_dir():
        sys.exit(f'Pasta não encontrada: {a.fonte}')
    cat = gerar(a.fonte, a.saida)
    for c in cat['cursos']:
        nf = sum(len(s['fichas']) for s in c['sessoes']) + len(c['avaliacao'])
        print(f"{c['titulo'][:50]:50} sessões:{len(c['sessoes']):2}  fichas:{nf:2}  manual:{'sim' if c['manual'] else 'não'}")



if __name__ == '__main__':
    main()
