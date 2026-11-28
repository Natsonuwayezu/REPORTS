#!/usr/bin/env python3
"""Clean vector redraw of the two Nursery pages (left + right) of the ECOLE LA FONTAINE annual report.
Geometry measured from the supplied Nursery reference; one shared grid for both pages so rows line up across the spread."""
import io
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

import os
F = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts') + os.sep
for n, f in (('LS', 'LiberationSans-Regular'), ('LSB', 'LiberationSans-Bold'), ('GB', 'Gelasio-Bold'), ('GI', 'Gelasio-Italic'), ('GBI', 'Gelasio-BoldItalic')):
    pdfmetrics.registerFont(TTFont(n, F + f + '.ttf'))
W, H = 148.5 * 72 / 25.4, 210.0 * 72 / 25.4
RED, HB, LB = (0.8627, 0.0392, 0.0784), (0.9529, 0.9098, 0.7843), (0.9647, 0.9294, 0.8314)
BLACK, WHITE, NAVY = (0, 0, 0), (1, 1, 1), (0.06, 0.06, 0.10)
LW = 0.7
X0, X1 = 18.7, 401.5
# row grid (y from page top), shared by both pages
Y = [81.4, 101.6, 119.6, 136.9, 152.6, 171.4, 189.4, 208.1, 226.1, 244.9, 263.6, 279.4, 297.4, 319.1, 337.9, 355.9, 374.6, 395.6, 416.6, 437.6]
R = {k: (Y[i], Y[i + 1]) for i, k in enumerate(['h1', 'h2', 'conduct', 'band1', 's1', 's2', 's3', 's4', 's5', 's6', 'band2', 's7', 's8', 'total', 'pct', 'rank', 'remarks', 'sig', 'parent'])}
SUBJECTS = [('s1', 'Pré-calcul'), ('s2', 'Éveil au monde'), ('s3', 'Éveil scientifique'), ('s4', 'Pré-écriture'), ('s5', 'Arts plastiques'), ('s6', 'Expression orale'),
            ('s7', 'Santé et hygiène'), ('s8', 'Motricité et socialisation')]
LEFT = [18.7, 114.0, 133.5, 153.5, 176.2, 199.9, 224.6, 250.1, 288.7, 313.1, 337.1, 362.6, 401.5]
RIGHT = [18.7, 50.2, 81.0, 114.0, 157.5, 194.2, 231.0, 272.2, 313.9, 360.4, 401.5]


def py(y): return H - y


def rect(c, x0, x1, y0, y1, fill=None):
    c.setLineWidth(LW)
    c.setStrokeColorRGB(*BLACK)
    c.setFillColorRGB(*(fill or WHITE))
    c.rect(x0, py(y1), x1 - x0, y1 - y0, stroke=1, fill=1)


def fit(text, font, size, maxw, minsize=5.4):
    while size > minsize and pdfmetrics.stringWidth(text, font, size) > maxw:
        size -= 0.1
    return size


def text(c, x0, x1, y0, y1, s, font='LSB', size=9, color=NAVY, align='c', pad=2.6, minsize=5.4):
    lines = s.split('\n')
    size = min(fit(l, font, size, x1 - x0 - 2 * pad, minsize) for l in lines)
    lead = size * 1.08
    top = (y0 + y1) / 2 - (len(lines) - 1) * lead / 2 + size * 0.34
    c.setFillColorRGB(*color)
    c.setFont(font, size)
    for i, l in enumerate(lines):
        y = py(top + i * lead)
        if align == 'c':
            c.drawCentredString((x0 + x1) / 2, y, l)
        else:
            c.drawString(x0 + pad, y, l)


def wrap(s, font, size, maxw):
    words, out, cur = s.split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if pdfmetrics.stringWidth(t, font, size) <= maxw or not cur:
            cur = t
        else:
            out.append(cur)
            cur = w
    return '\n'.join(out + [cur])


def leader(c, x0, x1, y):
    c.setLineWidth(0.6)
    c.setDash(0.55, 1.35)
    c.setStrokeColorRGB(0.1, 0.1, 0.1)
    c.line(x0, py(y), x1, py(y))
    c.setDash()


def label(c, x, y, s):
    c.setFillColorRGB(*BLACK)
    c.setFont('GB', 9.5)
    c.drawString(x, py(y), s)
    return x + pdfmetrics.stringWidth(s, 'GB', 9.5)


def header_lines(c, first):
    if first:
        c.setFont('GB', 13)
        c.setFillColorRGB(*BLACK)
        c.drawCentredString((X0 + X1) / 2, py(30.6), 'BULLETIN ANNUEL PROGRESSIF')
        x = label(c, X0, 50.8, 'ANNÉE SCOLAIRE :')
        leader(c, x + 3, 243.0, 50.8)
        x = label(c, 254.6, 50.8, 'ÂGE :')
        leader(c, x + 3, 315.0, 50.8)
        x = label(c, X0, 71.2, 'CLASSE : MATERNELLE')
        leader(c, x + 3, x + 33, 71.2)
        x = label(c, 176.5, 71.2, 'DATE :')
        leader(c, x + 3, 275.0, 71.2)
        x = label(c, 288.7, 71.2, 'DATE :')
        leader(c, x + 3, 388.0, 71.2)
    else:
        x = label(c, X0, 71.2, 'DATE :')
        leader(c, x + 3, x + 102, 71.2)


def sub(c, xs, key, labels, hb=True, red=False):
    y0, y1 = R[key]
    for i, l in enumerate(labels):
        rect(c, xs[i], xs[i + 1], y0, y1, RED if red else HB)
        text(c, xs[i], xs[i + 1], y0, y1, l, 'LSB', 8.2, WHITE if red else NAVY, minsize=5.8, pad=1.0)


def grading(c):
    y = [446.6, 462.4, 478.9, 495.4]
    rect(c, X0, X1, y[0], y[1], HB)
    text(c, X0, X1, y[0], y[1], "ÉCHELLE D'APPRÉCIATION", 'LSB', 9.2)
    step = (X1 - X0) / 7
    for i, (a, g) in enumerate(zip(['90-100', '80-89', '75-79', '70-74', '60-69', '50-59', '00-49'], ['A+', 'A', 'B', 'C', 'D', 'S', 'F'])):
        xa, xb = X0 + i * step, X0 + (i + 1) * step
        rect(c, xa, xb, y[1], y[2])
        text(c, xa, xb, y[1], y[2], a, 'LSB', 9)
        rect(c, xa, xb, y[2], y[3])
        text(c, xa, xb, y[2], y[3], g, 'LSB', 9)


def footer_rule(c):
    c.setFillColorRGB(0.7255, 0.1098, 0.1098)
    c.rect(X0, py(531.7), X1 - X0, 0.7, stroke=0, fill=1)


def left_page(c):
    header_lines(c, True)
    xs = LEFT
    # header
    rect(c, xs[0], xs[1], R['h1'][0], R['h2'][1], RED)
    text(c, xs[0], xs[1], R['h1'][0], R['h2'][1], 'MATIÈRES', 'LSB', 9.8, WHITE)
    for a, b, t in ((1, 4, 'MAXIMA'), (4, 8, '1er Trimestre'), (8, 12, '2e Trimestre')):
        rect(c, xs[a], xs[b], *R['h1'], HB)
        text(c, xs[a], xs[b], *R['h1'], t, 'LSB', 9.2)
    sub(c, xs[1:], 'h2', ['Interro', 'Exam', 'Total', 'Interro', 'Exam', 'Total', 'Pourc(%)', 'Interro', 'Exam', 'Total', 'Pourc(%)'])
    # conduct
    rect(c, xs[0], xs[1], *R['conduct'])
    text(c, xs[0], xs[1], *R['conduct'], 'Conduite', 'LSB', 8.8)
    rect(c, xs[1], xs[4], *R['conduct'], HB)
    text(c, xs[1], xs[4], *R['conduct'], '40', 'LSB', 9.6)
    for a in (4, 8):
        rect(c, xs[a], xs[a + 3], *R['conduct'])
        rect(c, xs[a + 3], xs[a + 4], *R['conduct'])
    # bands
    for k, t in (('band1', "DOMAINES D'APPRENTISSAGE PRINCIPAUX"), ('band2', "AUTRES DOMAINES D'APPRENTISSAGE")):
        rect(c, X0, X1, *R[k], HB)
        text(c, X0, X1, *R[k], t, 'LSB', 8.6, align='l', pad=3.2)
    # subjects
    for k, name in SUBJECTS:
        rect(c, xs[0], xs[1], *R[k])
        text(c, xs[0], xs[1], *R[k], wrap(name, 'LSB', 8.8, xs[1] - xs[0] - 6), 'LSB', 8.8, align='l', pad=3.0)
        for i, v in enumerate(('50', '50', '100')):
            rect(c, xs[1 + i], xs[2 + i], *R[k])
            text(c, xs[1 + i], xs[2 + i], *R[k], v, 'LS', 9.2, BLACK)
        for i in range(4, 12):
            rect(c, xs[i], xs[i + 1], *R[k])
    # total
    rect(c, xs[0], xs[1], *R['total'], LB)
    text(c, xs[0], xs[1], *R['total'], 'TOTAL', 'LSB', 9.4)
    for i, v in enumerate(('400', '400', '800')):
        rect(c, xs[1 + i], xs[2 + i], *R['total'], LB)
        text(c, xs[1 + i], xs[2 + i], *R['total'], v, 'LS', 9.2, BLACK, pad=0.8)
    for i in range(4, 12):
        rect(c, xs[i], xs[i + 1], *R['total'], LB)
    # summary rows: label across subject+maxima, merged term cells
    for k, lab in (('pct', 'POURCENTAGE'), ('rank', 'RANG'), ('remarks', "APPRÉCIATIONS DE L'ENSEIGNANT(E)"), ('sig', "SIGNATURE DE L'ENSEIGNANT(E)"), ('parent', 'SIGNATURE DU PARENT')):
        rect(c, xs[0], xs[4], *R[k], LB)
        text(c, xs[0], xs[4], *R[k], lab, 'LSB', 9.4 if k in ('pct', 'rank') else 8.6)
        for a in (4, 8):
            rect(c, xs[a], xs[a + 4], *R[k], LB)
            if k == 'rank':
                text(c, xs[a], xs[a + 4], *R[k], '…….Sur…….', 'LSB', 9)
    grading(c)
    c.setFont('GBI', 9.4)
    c.setFillColorRGB(*BLACK)
    nb = 'NB : '
    msg = "Ce bulletin est valable lorsqu'il porte la signature de la direction et le cachet."
    wn, wm = pdfmetrics.stringWidth(nb, 'GBI', 9.4), pdfmetrics.stringWidth(msg, 'GI', 9.4)
    x = (X0 + X1) / 2 - (wn + wm) / 2
    c.drawString(x, py(511.5), nb)
    c.setFont('GI', 9.4)
    c.drawString(x + wn, py(511.5), msg)
    footer_rule(c)


def right_page(c):
    header_lines(c, False)
    xs = RIGHT
    rect(c, xs[0], xs[4], *R['h1'], HB)
    text(c, xs[0], xs[4], *R['h1'], '3e Trimestre', 'LSB', 9.2)
    rect(c, xs[4], xs[10], *R['h1'], RED)
    text(c, xs[4], xs[10], *R['h1'], 'TOTAL ANNUEL', 'LSB', 9.4, WHITE)
    sub(c, xs[0:5], 'h2', ['Interro', 'Exam', 'Total', 'Pourc(%)'])
    sub(c, xs[4:], 'h2', ['Interro', 'Exam', 'Total', 'MAX', 'Pourc(%)', 'Note'], red=True)
    # conduct row
    rect(c, xs[0], xs[3], *R['conduct'])
    rect(c, xs[3], xs[4], *R['conduct'])
    rect(c, xs[4], xs[10], *R['conduct'], RED)
    text(c, xs[7], xs[8], *R['conduct'], '120', 'LSB', 9.4, WHITE)
    for k in ('band1', 'band2'):
        rect(c, xs[0], xs[10], *R[k], HB)
    for k, _ in SUBJECTS:
        for i in range(10):
            rect(c, xs[i], xs[i + 1], *R[k])
        text(c, xs[7], xs[8], *R[k], '300', 'LSB', 9.2)
    for i in range(10):
        rect(c, xs[i], xs[i + 1], *R['total'], LB)
    text(c, xs[7], xs[8], *R['total'], '2400', 'LSB', 9.2)
    for k in ('pct', 'rank', 'remarks', 'sig', 'parent'):
        rect(c, xs[0], xs[4], *R[k], LB)
        rect(c, xs[4], xs[10], *R[k], LB)
        if k == 'rank':
            text(c, xs[0], xs[4], *R[k], '…….Sur…….', 'LSB', 9)
            text(c, xs[4], xs[10], *R[k], '…….Sur…….', 'LSB', 9)
    # decision box aligned with the grading scale of the left page
    top, bot, mid = 446.6, 514.6, 207.0
    c.setLineWidth(LW)
    c.setStrokeColorRGB(*BLACK)
    c.setFillColorRGB(*WHITE)
    c.rect(X0, py(bot), X1 - X0, bot - top, stroke=1, fill=1)
    c.line(mid, py(top), mid, py(bot))
    text(c, X0, mid, top, top + 16, 'DÉCISION FINALE', 'LSB', 9.4)
    for i, t in enumerate(['Promu(e)', 'Redoublant(e)', 'Promu(e) ailleurs', 'Redoublant(e) ailleurs']):
        yb = top + 25.5 + i * 12.2
        c.setLineWidth(0.7)
        c.rect(X0 + 5.2, py(yb), 6.4, 6.4, stroke=1, fill=0)
        c.setFillColorRGB(*BLACK)
        c.setFont('LS', 9.2)
        c.drawString(X0 + 15.2, py(yb - 0.6), t)
    text(c, mid, X1, top, top + 16, "LE DIRECTEUR DE L'ÉCOLE", 'LSB', 9.4)
    text(c, mid, X1, top + 34, top + 50, 'UWAYO GANZA Eugene', 'LSB', 9.4)
    footer_rule(c)


def build(path):
    c = canvas.Canvas(path, pagesize=(W, H))
    left_page(c)
    c.showPage()
    right_page(c)
    c.showPage()
    c.save()


if __name__ == '__main__':
    build('nursery_clean_nofooter.pdf')
    print('ok')
