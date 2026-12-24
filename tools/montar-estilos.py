"""Recorta as artes da tela de jogo e gera o ícone do app: assets/gt.r (relógio redondo) e assets/gt.s (quadrado).

Uso:  py tools/montar-estilos.py "D:\\pasta\\PNG"      (precisa do Pillow: py -m pip install pillow)

A moldura vira 4 pedaços em volta da imagem do jogo: eles escondem o que passa da borda e o relógio
não precisa misturar uma imagem do tamanho da tela a cada quadro. Os estados "apertado" (_p) são
gerados aqui a partir da arte normal.
"""
import os, shutil, sys
from PIL import Image, ImageDraw

SRC, OUT = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'gt.r', 'e')
os.makedirs(OUT, exist_ok=True)

def art(n, w, h):
    im = Image.open(os.path.join(SRC, 'Ativo %d.png' % n)).convert('RGBA').crop((0, 0, w, h))
    clean = Image.new('RGBA', im.size, (0, 0, 0, 0))  # onde é transparente, a cor também é zero
    clean.paste(im, (0, 0), im.getchannel('A').point(lambda v: 255 if v else 0))
    return clean

def save(im, name): im.save(os.path.join(OUT, name + '.png'), optimize=True)

def frame(im, name, x, y, w, h):
    im, (W, H) = im.convert('RGB'), im.size
    save(im.crop((0, 0, W, y)), name + '_cima')
    save(im.crop((0, y + h, W, H)), name + '_baixo')
    save(im.crop((0, y, x, y + h)), name + '_esq')
    save(im.crop((x + w, y, W, y + h)), name + '_dir')

def tint(im, mask, color, strength):
    """Pinta de color dentro da máscara, com a força pedida, por cima da arte."""
    layer = Image.new('RGBA', im.size, color + (0,)); layer.putalpha(mask.point(lambda v: v * strength // 255))
    return Image.alpha_composite(im, layer)

def disc(r):
    m = Image.new('L', (152 * 4, 152 * 4), 0); c = 76 * 4
    ImageDraw.Draw(m).ellipse((c - r * 4, c - r * 4, c + r * 4, c + r * 4), fill=255)
    return m.resize((152, 152), Image.LANCZOS)

def round_button(n, name, r, color, strength):
    im = art(n, 152, 152)
    save(im, name); save(tint(im, disc(r), color, strength), name + '_p')

def small_button(n, name, x, y):
    """Botão sem o aro: o desenho vai para dentro de 152x152, e a área de toque continua grande."""
    im = Image.new('RGBA', (152, 152), (0, 0, 0, 0)); im.paste(art(n, *Image.open(os.path.join(SRC, 'Ativo %d.png' % n)).size), (x, y))
    save(im, name); save(tint(im, im.getchannel('A'), (0, 0, 0), 95), name + '_p')

def pill(n, name, w, h):
    im = art(n, w, h)
    save(im, name)
    save(tint(im, im.getchannel('A').point(lambda v: 255 if v > 24 else 0), (255, 255, 255), 110), name + '_p')

frame(art(30, 480, 480), 'console320', 80, 63, 320, 288)
frame(art(45, 480, 480), 'console360', 60, 78, 360, 324)
save(art(46, 480, 480).crop((8, 154, 72, 198)).convert('RGB'), 'bateria')
small_button(51, 'b_vermelho', 32, 31); small_button(52, 'a_vermelho', 33, 31)
round_button(50, 'b_branco', 43, (255, 255, 255), 95); round_button(44, 'a_branco', 43, (255, 255, 255), 95)
round_button(48, 'b_aro', 74, (255, 255, 255), 60); round_button(41, 'a_aro', 74, (255, 255, 255), 60)
pill(33, 'select', 76, 53); pill(34, 'start', 76, 53); pill(37, 'exit', 78, 31)
# Controle Clássico: A e B ficam vizinhos. Na tela 320 eles usam uma imagem justa (96x96), para um não roubar o toque do
# outro. Na 360, Select e Start encostam no jogo e são só contorno.
for name in ('a_vermelho', 'b_vermelho', 'a_branco', 'b_branco'):
    for end in ('', '_p'): save(Image.open(os.path.join(OUT, name + end + '.png')).crop((28, 28, 124, 124)), name + '_justo' + end)
for n, name in ((58, 'select_aro'), (57, 'start_aro')): pill(n, name, 76, 53)
down = art(59, 14, 13)
for name, turn in (('baixo', 0), ('dir', 90), ('cima', 180), ('esq', 270)): save(down.rotate(turn, expand=True), 'seta_' + name)
# Ícone: o desenho vem com folga em volta do círculo; aqui o círculo encosta nas bordas, em 248x248
logo = Image.open(os.path.join(SRC, 'Ativo 62.png')).convert('RGBA')
logo = logo.crop(logo.getchannel('A').getbbox()).resize((248, 248), Image.LANCZOS)
logo.save(os.path.join(OUT, '..', 'icon.png'), optimize=True)
# As imagens sobre_* (tela Sobre) não saem daqui: vieram prontas, do padrão dos outros apps do ArtBombs, e só são copiadas para o quadrado.
# ── menu do relógio (Ativos 1 a 7) ──
def panel(n, name, foot, square):
    """Moldura do painel em pedaços: topo de 40 linhas, um trecho de cada lado e a base. A altura total muda com a lista de jogos."""
    im = art(n, *Image.open(os.path.join(SRC, 'Ativo %d.png' % n)).size); W, H = im.size
    side, top, base = 91 if n == 6 else 437, im.crop((0, 0, W, 40)), im.crop((0, H - foot, W, H))
    if square: # 374 de largura: no topo e na moldura dos jogos sai um pedaço do meio, que é só uma linha reta; os controles encolhem
        def cut(p):
            o = Image.new('RGBA', (374, p.height), (0, 0, 0, 0)); o.paste(p.crop((0, 0, 187, p.height)), (0, 0)); o.paste(p.crop((W - 187, 0, W, p.height)), (187, 0)); return o
        top, base = cut(top), cut(base) if n == 6 else base.convert('RGBa').resize((374, 266), Image.LANCZOS).convert('RGBA')
    save(top, 'menu_topo' + name); save(base, 'menu_base' + name)
    save(im.crop((0, 100, 4, 100 + side)), 'menu_esq' + name); save(im.crop((W - 4, 100, W, 100 + side)), 'menu_dir' + name)
def menu(square):
    for n, name in ((1, 'led'), (2, 'led_apagado'), (3, 'cartucho'), (4, 'engrenagem'), (7, 'logo')):
        save(art(n, *Image.open(os.path.join(SRC, 'Ativo %d.png' % n)).size), 'menu_' + name)
    panel(6, '1', 131, square); panel(5, '2', 305, square)
menu(False)
print(len(os.listdir(OUT)), 'imagens,', sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) // 1024, 'KB')

# ── relógio quadrado, 390x450 ──
ROUND, OUT = OUT, os.path.join(OUT, '..', '..', 'gt.s', 'e')
os.makedirs(OUT, exist_ok=True)
menu(True)
# As artes vieram em 391x451, meio ponto deslocadas: sai a coluna da esquerda e a linha (de cima ou de baixo) mais transparente
frame(art(61, 391, 451).crop((1, 0, 391, 450)), 'console320', 34, 61, 320, 288)
frame(art(60, 391, 451).crop((1, 1, 391, 451)), 'console360', 13, 63, 360, 324)
SAME = ['sobre_' + n for n in ('icone', 'logo', 'apoio_pt', 'apoio_en', 'autor', 'qr')] + ['exit', 'select', 'start', 'select_aro', 'start_aro', 'a_aro', 'b_aro'] + [k + c + '_justo' for k in 'ab' for c in ('_vermelho', '_branco')]
for name in [n + e for n in SAME for e in ('', '_p') if not (e and n.startswith('sobre_'))] + ['seta_' + d for d in ('cima', 'baixo', 'esq', 'dir')]: shutil.copy(os.path.join(ROUND, name + '.png'), OUT)
# O B do controle Centralizado passa da borda esquerda. Botão em posição negativa é duvidoso no relógio, então a imagem já vem cortada
for name, x in (('b_aro', 47), ('b_vermelho_justo', 14), ('b_branco_justo', 14)):
    for e in ('', '_p'):
        im = Image.open(os.path.join(ROUND, name + e + '.png')); save(im.crop((x, 0, *im.size)), name + '_corte' + e)
for name in ('icon', 'px', 'sonda'): shutil.copy(os.path.join(ROUND, '..', name + '.png'), os.path.join(OUT, '..'))
print(len(os.listdir(OUT)), 'imagens para o quadrado')
