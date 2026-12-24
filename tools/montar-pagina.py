"""Prepara as artes da página do celular e grava em setting/arte.js, dentro do próprio código (base64).

Uso:  py tools/montar-pagina.py "D:\\pasta\\PNG" "D:\\pasta\\SVG"      (precisa do Pillow: py -m pip install pillow)

O botão faz parte da foto do cartucho. O componente do Zepp que abre a escolha de arquivo fica
invisível por cima dele: não dá para contar com ele para mostrar um desenho nosso.
Do console só entra o topo. O resto, com as gravações do aparelho original, fica de fora de propósito.
"""
import base64, io, os, re, sys
from PIL import Image, ImageChops, ImageDraw, ImageEnhance

PNG, SVG = sys.argv[1], sys.argv[2]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'setting', 'arte.js')
BACK = (20, 20, 20)             # a mesma cor de fundo da página (DARK em setting/index.js)
LEFT, TOP, WIDE = 96, 79, 967   # onde o console está no Ativo 54
CUT, END = 415, 535             # o topo vai até CUT; de CUT a END é tampa lisa, que estica conforme o texto
BX, BY, BW, BH = 337, 132, 502, 142  # o botão, no Ativo 54 (as mesmas medidas, em %, estão em setting/index.js)

def out(im, **o):
    b = io.BytesIO(); im.save(b, 'JPEG', subsampling=0, **o)
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode(), len(b.getvalue())

def plain_button():
    """O botão do Ativo 56.svg sem o texto: degradê, relevo e verde por cima, nessa ordem."""
    s = open(os.path.join(SVG, 'Ativo 56.svg'), encoding='utf-8').read()
    k, size = 4, (2008, 564)
    shape = Image.new('L', size, 0); ImageDraw.Draw(shape).rounded_rectangle((3.27 * k, 4.72 * k, 494.89 * k, 133.16 * k), 64.22 * k, fill=255)
    ramp = Image.new('RGBA', (1, size[1]))
    for y in range(size[1]):
        t = min(1, max(0, (y / k + 10.3) / 158.7)); m = t / .48 if t < .48 else (1 - t) / .52
        ramp.putpixel((0, y), tuple(round(a + (b - a) * m) for a, b in zip((2, 27, 193, 255), (132, 164, 194, 77))))
    ramp = ramp.resize(size); ramp.putalpha(ImageChops.multiply(ramp.getchannel('A'), shape))
    relief = Image.open(io.BytesIO(base64.b64decode(re.search(r'base64,([^"]+)"', s).group(1)))).convert('RGBA')
    im = ramp.resize((502, 141), Image.LANCZOS); im.alpha_composite(relief, (0, 0))
    green = Image.new('RGBA', size, (19, 186, 62, 0)); green.putalpha(shape.point(lambda v: v * 135 // 255))
    im.alpha_composite(green.resize((502, 141), Image.LANCZOS))
    return im.resize((BW, BH), Image.LANCZOS)

art = Image.open(os.path.join(PNG, 'Ativo 54.png')).convert('RGBA')
flat = Image.new('RGB', art.size, BACK); flat.paste(art, (0, 0), art)
panel = flat.crop((LEFT, CUT, LEFT + WIDE, END)).resize((800, round(800 * (END - CUT) / WIDE)), Image.LANCZOS)
ready, wait = flat.copy(), flat.copy()
b = Image.open(os.path.join(PNG, 'Ativo 53.png')).convert('RGBA').resize((BW, BH), Image.LANCZOS); ready.paste(b, (BX, BY), b)
b = plain_button(); gray = ImageEnhance.Brightness(ImageEnhance.Color(b.convert('RGB')).enhance(.35)).enhance(.62); gray.putalpha(b.getchannel('A')); wait.paste(gray, (BX, BY), gray)
top = ready.crop((LEFT, TOP, LEFT + WIDE, CUT)).resize((1000, round(1000 * (CUT - TOP) / WIDE)), Image.LANCZOS)
wait = wait.crop((BX, BY, BX + BW, BY + BH))

parts = {'TOP': out(top, quality=88), 'PANEL': out(panel, quality=84), 'WAIT': out(wait, quality=84)}
with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
    f.write('// Gerado por tools/montar-pagina.py. Não edite à mão.\n')
    for k, (text, size) in parts.items(): f.write("export const %s = '%s'\n" % (k, text)); print(k, size // 1024, 'KB')
    f.write('/** Onde o botão está dentro de TOP, em % da largura e da altura. */\n')
    f.write("export const SPOT = { left: '%.2f%%', top: '%.2f%%', width: '%.2f%%', height: '%.2f%%' }\n" % (100 * (BX - LEFT) / WIDE, 100 * (BY - TOP) / (CUT - TOP), 100 * BW / WIDE, 100 * BH / (CUT - TOP)))
print('setting/arte.js', os.path.getsize(OUT) // 1024, 'KB')
