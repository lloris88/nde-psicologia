"""Gera PDFs de prova SINTÉTICOS para testes, a partir de uma turma real da planilha.
Uso: python3 -I tests/gerar_pdfs_teste.py CAMINHO/Turmas.xlsx tests/dados
Os PDFs gerados ficam em tests/dados (ignorado pelo Git)."""
import sys, json, datetime, unicodedata, re
import openpyxl
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

pdfmetrics.registerFont(TTFont("DV", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))
xlsx, out = sys.argv[1], sys.argv[2]
ws = openpyxl.load_workbook(xlsx, read_only=True).active
rows = list(ws.iter_rows(values_only=True)); h = rows[0]; ix = {k: h.index(k) for k in h}
DIAS = {"SEGUNDA":0,"TERCA":1,"QUARTA":2,"QUINTA":3,"SEXTA":4,"SABADO":5}
strip = lambda s: unicodedata.normalize("NFD", str(s)).encode("ascii","ignore").decode()
# turma/disciplina presencial, com professor e um único dia de aula
por = {}
for r in rows[1:]:
    if r[ix["tipoturma1"]] != "Presencial" or not r[ix["Professor"]]: continue
    k = (r[ix["CodigoDaTurma"]], r[ix["CodDisciplina"]], r[ix["Professor"]])
    por.setdefault(k, {"r": r, "dias": set()})["dias"].add(strip(r[ix["NomeDia"]]).upper())
k, v = next((k, v) for k, v in por.items() if len(v["dias"]) == 1 and re.match(r"^[A-Z]{3}\d{3}$", str(k[1])))
r = v["r"]; dia = DIAS[next(iter(v["dias"]))]
# janela N1 usada no teste: 21/09/2026 a 03/10/2026
ini = datetime.date(2026, 9, 21)
certo = next(ini + datetime.timedelta(d) for d in range(7) if (ini + datetime.timedelta(d)).weekday() == dia)
errado = certo + datetime.timedelta(1 if dia < 5 else -1)
info = dict(turma=r[ix["CodigoDaTurma"]], cod=r[ix["CodDisciplina"]], disc=r[ix["Disciplina"]], prof=r[ix["Professor"]],
            turno=r[ix["Turno"]], curso=r[ix["CURSO6"]], data_certa=certo.strftime("%d/%m/%Y"), data_errada=errado.strftime("%d/%m/%Y"))

TEMAS = ["memória de trabalho em adultos", "desenvolvimento da linguagem infantil", "ética no atendimento clínico",
         "teoria do apego e vínculos", "avaliação psicológica escolar", "processos grupais nas organizações",
         "neurotransmissores e humor", "psicologia social e preconceito", "estudo de caso sobre ansiedade", "políticas públicas de saúde mental"]

def prova(nome, data, nde, disc_pts, obj_pts, linhas=True, turma=None, logo=None):
    c = canvas.Canvas(f"{out}/{nome}", pagesize=A4); y = 800
    if logo:  # faixa colorida no topo, no lugar da logo (vermelha = atual, azul = modelo antigo)
        c.setFillColorRGB(*logo); c.rect(40, 812, 160, 22, fill=1, stroke=0); c.setFillColorRGB(0, 0, 0)
    def L(t, s=9):
        nonlocal y
        if y < 60: c.showPage(); y = 800
        c.setFont("DV", s); c.drawString(40, y, t); y -= 14
    L("Campus: Campus Teste")
    L(f"Curso: {info['curso']}")
    L(f"Nome da disciplina: {info['disc']}")
    L(f"Código da disciplina: {info['cod']}")
    L(f"Professor: {info['prof']}")
    L(f"Código da turma: {turma or info['turma']}")
    L(f"Turno: {info['turno']}")
    L(f"Data da aplicação: {data}")
    L("☐ Teste ☒ N1 ☐ N2 ☐ 2ª Ch. N1 ☐ 2ª Ch. N2 ☐ Exame Final")
    L("Valor da avaliação: 30 pontos")
    L("Modelo de prova: A")
    L("Quantidade de cópias: 40")
    L("Aluno(a): ____________________  Matrícula: __________")
    L("Validado pelo NDE: " + ("☒ Sim ☐ Não" if nde else "☐ Sim ☐ Não"))
    L("Membro do NDE: ______________")
    L("Nota da avaliação: ______")
    y -= 10
    for i in range(8):
        L(f"QUESTÃO {i+1:02d} ({str(obj_pts[i]).replace('.', ',')} pontos)")
        L(f"Considere um estudo sobre {TEMAS[i]} conduzido com participantes voluntários número {i+1}. Assinale a alternativa correta.")
        for j, a in enumerate("ABCDE"):
            L(f"{a}) Afirmativa {a.lower()} sobre {TEMAS[i]}, versão {j+1} distinta das demais.")
    for i, p in enumerate(disc_pts):
        n = 9 + i
        L(f"QUESTÃO {n:02d} ({str(p).replace('.', ',')} pontos)")
        L(f"Discorra criticamente sobre {TEMAS[8+i]}, apresentando argumentos e exemplos próprios.")
        if linhas:
            for _ in range(7): L("_" * 95)
    c.save()

titulo = lambda s: re.sub(r"\b(Da|De|Do|Das|Dos|E)\b", lambda m: m.group(0).lower(), " ".join(w.capitalize() for w in str(s).lower().split()))
turno_l = {"MATUTINO":"M","NOTURNO":"N","VESPERTINO":"V"}[strip(info["turno"]).upper()]
nome_ok = f"{info['turma'].replace('/', '-')} – {info['cod']} – A – {titulo(info['prof'])} – {turno_l}.pdf"
# 1) com erros: discursiva 4 pts, soma 28, dia errado, nome fora do padrão, NDE marcado
prova("prova_com_erros.pdf", info["data_errada"], True, [4, 4], [2.5]*8)
# 2) corrigida, NDE desmarcado / 3) corrigida, NDE marcado
import os; os.makedirs(f"{out}/v2", exist_ok=True); os.makedirs(f"{out}/v3", exist_ok=True)
prova("v2/" + nome_ok, info["data_certa"], False, [5, 5], [2.5]*8)
prova("v3/" + nome_ok, info["data_certa"], True, [5, 5], [2.5]*8)
# 4) sem linhas para as discursivas e dois códigos de turma: só avisos ("é para deixar assim?")
# 5) tudo certo, mas com a logo azul (modelo antigo): erro
os.makedirs(f"{out}/v4", exist_ok=True); os.makedirs(f"{out}/v5", exist_ok=True)
prova("v4/" + nome_ok, info["data_certa"], False, [5, 5], [2.5]*8, linhas=False, turma=f"{info['turma']} / {info['turma']}X")
prova("v5/" + nome_ok, info["data_certa"], False, [5, 5], [2.5]*8, logo=(0.1, 0.3, 0.8))
info["nome_ok"] = nome_ok
json.dump(info, open(f"{out}/info.json", "w"), ensure_ascii=False)
print("PDFs gerados para turma", info["turma"], "disciplina", info["cod"], "| dia certo", info["data_certa"])
