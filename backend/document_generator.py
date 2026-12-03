from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any
import math
import base64
from PIL import Image as PILImage
import re
import textwrap
from xml.sax.saxutils import escape as xml_escape

import matplotlib.pyplot as plt
plt.style.use("default")
plt.rcParams.update({"font.family": "serif", "font.serif": ["Times New Roman", "Liberation Serif", "DejaVu Serif"], "font.size": 10})
from matplotlib.patches import FancyBboxPatch
from matplotlib.ticker import FuncFormatter
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Inches, Pt, RGBColor
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import letter, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    Image,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    KeepTogether,
)

DOC_FOOTER = "FORMATO ESTÁNDAR DE PROYECTO CULTURAL · Formulador Cultural · Desarrollo por Paulo Olarte"
POR_VERIFICAR = "[POR VERIFICAR]"


@dataclass(frozen=True)
class DocumentTheme:
    font: str = "Times New Roman"
    body_size: int = 12
    title_size: int = 16
    heading1_size: int = 12
    heading2_size: int = 12
    line_spacing: float = 1.5
    margin_top_cm: float = 2.54
    margin_bottom_cm: float = 2.54
    margin_left_cm: float = 2.54
    margin_right_cm: float = 2.54
    accent_hex: str = "000000"
    muted_hex: str = "000000"
    line_hex: str = "000000"


THEME = DocumentTheme()


def clean(value: Any) -> str:
    if value is None:
        return POR_VERIFICAR
    text = " ".join(str(value).split())
    return text if text != "" else POR_VERIFICAR


def rows(value: Any) -> list[dict[str, Any]]:
    return value if isinstance(value, list) else []


def _risk_origin(risk: dict[str, Any]) -> str:
    kind = clean(risk.get("linkedObjectType"))
    reference = clean(risk.get("linkedObjectText") or risk.get("linkedText") or risk.get("sourceText"))
    return kind if reference == POR_VERIFICAR else f"{kind} · {reference}"


def _sentence_chunks(value: Any, max_sentences: int = 4, max_words: int = 95) -> list[str]:
    """Split prose into balanced paragraphs while preserving the original wording."""
    text = clean(value)
    if text == POR_VERIFICAR:
        return [text]
    sentences = [x.strip() for x in re.split(r"(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÜÑ0-9¿¡\[])", text) if x.strip()]
    if not sentences:
        return [text]
    units: list[str] = []
    for sentence in sentences:
        if len(sentence.split()) > max_words:
            clauses = [x.strip() for x in re.split(r"(?<=[;:])\s+", sentence) if x.strip()]
            units.extend(clauses or [sentence])
        else:
            units.append(sentence)
    chunks: list[str] = []
    current: list[str] = []
    words = 0
    for unit in units:
        uw = len(unit.split())
        if current and (len(current) >= max_sentences or words + uw > max_words):
            chunks.append(" ".join(current))
            current, words = [], 0
        current.append(unit)
        words += uw
    if current:
        chunks.append(" ".join(current))
    return chunks or [text]


def _source_entries(value: Any) -> list[str]:
    """Present source evidence as separate supports while preserving the original wording."""
    text = clean(value)
    if text == POR_VERIFICAR:
        return [text]
    entries = [x.strip() for x in re.split(r"(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÜÑ0-9¿¡\[])", text) if x.strip()]
    return entries or [text]


def _compact_text(value: Any, max_chars: int = 120) -> str:
    text = clean(value)
    return text if len(text) <= max_chars else text[:max_chars - 1].rstrip(" ,.;:") + "…"


def normalized_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Accepts frontend-export-like structured data and preserves unknown values."""
    return {
        "title": clean(payload.get("title") or payload.get("project_name")),
        "entity": clean(payload.get("entity")),
        "territory": clean(payload.get("territory")),
        "responsible": clean(payload.get("responsible")),
        "summary": clean(payload.get("summary")),
        "context": clean(payload.get("context")),
        "population": clean(payload.get("population")),
        "evidence": clean(payload.get("evidence")),
        "sources": clean(payload.get("sources")),
        "observed_situations": clean(payload.get("observed_situations")),
        "problem": clean(payload.get("problem")),
        "problem_description": clean(payload.get("problem_description")),
        # The public export endpoint cannot authenticate a browser-side approval.
        # Preserve the reported internal review, never certify a call-specific status.
        "document_status": ("Proyecto maestro revisado (según revisión declarada; requiere cotejo de convocatoria)"
                            if payload.get("document_status") == "Proyecto maestro revisado"
                            else "Proyecto en revisión"),
        "snapshot_id": str(payload.get("snapshot_id") or "") if re.fullmatch(r"[0-9a-f]{64}", str(payload.get("snapshot_id") or "")) else "",
        "strategy": clean(payload.get("strategy")),
        "objective_general": clean(payload.get("objective_general")),
        "objectives": rows(payload.get("objectives")),
        "results": rows(payload.get("results")),
        "activities": rows(payload.get("activities")),
        "indicators": rows(payload.get("indicators")),
        "schedule": rows(payload.get("schedule")),
        "budget": rows(payload.get("budget")),
        "budget_activity_treatment": _budget_treatment_rows(payload),
        "risks": rows(payload.get("risks")),
        "problem_tree": rows(payload.get("problem_tree")),
        "objective_tree": rows(payload.get("objective_tree")),
        "vester": payload.get("vester") if isinstance(payload.get("vester"), dict) else {},
        "coherence": payload.get("coherence") if isinstance(payload.get("coherence"), dict) else {},
        "integrity_issues": rows(payload.get("integrity_issues")),
        "historical_alternatives": rows(payload.get("historical_alternatives")),
    }


def _shade_cell(cell, fill: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), fill)
    tc_pr.append(shd)


def _set_repeat_table_header(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def _set_cell_margins(cell, top=90, start=90, bottom=90, end=90) -> None:
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for m, v in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{m}"))
        if node is None:
            node = OxmlElement(f"w:{m}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(v))
        node.set(qn("w:type"), "dxa")


def _configure_docx_styles(doc: Document) -> None:
    sec = doc.sections[0]
    sec.page_width = Inches(8.5)
    sec.page_height = Inches(11)
    sec.top_margin = Cm(THEME.margin_top_cm)
    sec.bottom_margin = Cm(THEME.margin_bottom_cm)
    sec.left_margin = Cm(THEME.margin_left_cm)
    sec.right_margin = Cm(THEME.margin_right_cm)

    normal = doc.styles["Normal"]
    normal.font.name = THEME.font
    normal.font.size = Pt(THEME.body_size)
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = THEME.line_spacing

    h1 = doc.styles["Heading 1"]
    h1.font.name = THEME.font
    h1.font.size = Pt(THEME.heading1_size)
    h1.font.bold = True
    h1.font.color.rgb = RGBColor.from_string(THEME.accent_hex)
    h1.paragraph_format.space_before = Pt(14)
    h1.paragraph_format.space_after = Pt(6)
    h1.paragraph_format.keep_with_next = True

    h2 = doc.styles["Heading 2"]
    h2.font.name = THEME.font
    h2.font.size = Pt(THEME.heading2_size)
    h2.font.bold = True
    h2.font.color.rgb = RGBColor.from_string("000000")
    h2.paragraph_format.keep_with_next = True


def _add_docx_footer(doc: Document) -> None:
    for sec in doc.sections:
        p = sec.footer.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = p.add_run(DOC_FOOTER)
        r.font.name = THEME.font
        r.font.size = Pt(10)
        r.font.color.rgb = RGBColor.from_string(THEME.muted_hex)


def _add_docx_page_number(section) -> None:
    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    footer.add_run(" · Página ")
    run = footer.add_run()
    fld_char1 = OxmlElement("w:fldChar")
    fld_char1.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    fld_char2 = OxmlElement("w:fldChar")
    fld_char2.set(qn("w:fldCharType"), "end")
    run._r.append(fld_char1)
    run._r.append(instr)
    run._r.append(fld_char2)


def _add_docx_toc(doc: Document) -> None:
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    r = p.add_run()
    fld_char = OxmlElement("w:fldChar")
    fld_char.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = ' TOC \\o "1-2" \\h \\z \\u '
    fld_sep = OxmlElement("w:fldChar")
    fld_sep.set(qn("w:fldCharType"), "separate")
    fallback = OxmlElement("w:t")
    fallback.text = "Actualiza la tabla de contenido al abrir el documento."
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    r._r.extend([fld_char, instr, fld_sep, fallback, fld_end])


def _docx_cover(doc: Document, p: dict[str, Any]) -> None:
    def line(value, size, color, bold=False, before=0, after=0):
        para = doc.add_paragraph()
        para.paragraph_format.space_before = Pt(before)
        para.paragraph_format.space_after = Pt(after)
        para.paragraph_format.keep_with_next = False
        run = para.add_run(value)
        run.font.name = THEME.font
        run.font.size = Pt(size)
        run.font.color.rgb = RGBColor.from_string(color)
        run.bold = bold
        return para

    line("FORMULACIÓN DE PROYECTOS CULTURALES", 11, "000000", True, after=18)
    line(p["title"], THEME.title_size, "000000", True, before=48, after=24)
    for label, value in (("Organización proponente", p["entity"]),
                         ("Responsable del proyecto", p["responsible"]),
                         ("Territorio", p["territory"])):
        line(label.upper(), 9, "000000", True, before=12, after=3)
        line(value, 12, "000000", after=8)
    line(p["document_status"], 10, THEME.muted_hex, before=28, after=12)
    if p["snapshot_id"]:
        line("Versión de contenido: " + p["snapshot_id"][:16], 10, THEME.muted_hex, before=0, after=8)
    line("VÉRTICE · Formulador Cultural", 9, THEME.muted_hex, before=12)
    doc.add_page_break()


def _docx_body_paragraph(doc: Document, text: str, bold_label: str | None = None) -> None:
    chunks = _sentence_chunks(text, 4)
    for index, chunk in enumerate(chunks):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.line_spacing = 1.5
        p.paragraph_format.space_after = Pt(9)
        if bold_label and index == 0:
            rb = p.add_run(bold_label)
            rb.bold = True
        p.add_run(chunk)


def _docx_table(doc: Document, headers: list[str], body: list[list[Any]], widths_cm: list[float] | None = None) -> None:
    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.style = "Table Grid"
    hdr = table.rows[0]
    _set_repeat_table_header(hdr)
    for i, h in enumerate(headers):
        cell = hdr.cells[i]
        cell.text = h
        _shade_cell(cell, "FFFFFF")
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        for run in cell.paragraphs[0].runs:
            run.bold = True
            run.font.name = THEME.font
            run.font.size = Pt(10)
        _set_cell_margins(cell)
    for row in body:
        cells = table.add_row().cells
        tr_pr = table.rows[-1]._tr.get_or_add_trPr()
        cant_split = OxmlElement('w:cantSplit')
        tr_pr.append(cant_split)
        for i, value in enumerate(row):
            cells[i].text = clean(value)
            cells[i].vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP
            for par in cells[i].paragraphs:
                for run in par.runs:
                    run.font.name = THEME.font
                    run.font.size = Pt(10)
            _set_cell_margins(cells[i])
    if widths_cm:
        table.autofit = False
        sec = doc.sections[-1]
        available = (sec.page_width - sec.left_margin - sec.right_margin) / 360000
        scale = min(1, available / sum(widths_cm))
        widths_cm = [w * scale for w in widths_cm]
        for col, w in zip(table.columns, widths_cm):
            col.width = Cm(w)
        for row in table.rows:
            for i, w in enumerate(widths_cm):
                if i < len(row.cells):
                    row.cells[i].width = Cm(w)
    doc.add_paragraph()


def _indicator_review_rows(item: dict[str, Any]) -> list[tuple[str, str]]:
    """Report declared review state without replacing the original indicator values."""
    result = []
    if isinstance(item.get("confirmed"), bool):
        result.append(("Estado de la definición", "Aprobada" if item["confirmed"] else "Pendiente"))
    conflicts = item.get("scheduleConflicts")
    conflicts = conflicts if isinstance(conflicts, dict) else {}
    status = item.get("technicalStatus")
    if conflicts or status == "PENDIENTE":
        result.append(("Estado técnico", "Requiere revisión"))
    elif status == "COMPLETA":
        result.append(("Estado técnico", "Completa según revisión declarada"))
    for key, label in (("responsable", "Responsable"), ("plazo", "Plazo"), ("periodicidad", "Periodicidad")):
        conflict = conflicts.get(key)
        if isinstance(conflict, dict):
            accepted = clean(conflict.get("accepted"))
            current = clean(conflict.get("current")) if conflict.get("current") is not None else "Sin dato confirmado"
            result.append(("Observación metodológica", f"{label}: dato aceptado en S12: {accepted}; cronograma S13: {current}. Requiere revisión."))
    return result


def _docx_indicator_cards(doc: Document, indicators: list[dict[str, Any]]) -> None:
    fields = [
        ("Indicador", "indicator"),
        ("Elemento asociado", "linkedText"),
        ("Fórmula / criterio", "formula"),
        ("Unidad", "unidad"),
        ("Línea base", "lineaBase"),
        ("Meta", "meta"),
        ("Periodicidad", "periodicidad"),
        ("Medio de verificación", "medioVerificacion"),
        ("Responsable", "responsable"),
        ("Plazo", "plazo"),
    ]
    for n, item in enumerate(indicators, 1):
        level = clean(item.get("linkedType") or "Indicador")
        h = doc.add_paragraph()
        h.paragraph_format.space_before = Pt(8)
        h.paragraph_format.space_after = Pt(4)
        run = h.add_run(f"Indicador {n} · {level}")
        run.bold = True
        run.font.color.rgb = RGBColor.from_string("000000")
        table = doc.add_table(rows=0, cols=2)
        table.style = "Table Grid"
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        values = [(label, item.get(key) or item.get("activityText") if key == "linkedText" else item.get(key)) for label, key in fields]
        for label, value in values + _indicator_review_rows(item):
            row = table.add_row().cells
            row[0].text = label
            row[1].text = clean(value)
            _shade_cell(row[0], "FFFFFF")
            for cell in row:
                cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP
                _set_cell_margins(cell, top=80, start=90, bottom=80, end=90)
                for par in cell.paragraphs:
                    par.paragraph_format.line_spacing = 1.12
                    for rr in par.runs:
                        rr.font.name = THEME.font
                        rr.font.size = Pt(10)
            for rr in row[0].paragraphs[0].runs:
                rr.bold = True
        doc.add_paragraph()


def _docx_source_entries(doc: Document, source_text: Any) -> None:
    entries = _source_entries(source_text)
    for n, entry in enumerate(entries, 1):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.left_indent = Cm(0.6)
        p.paragraph_format.first_line_indent = Cm(-0.6)
        p.paragraph_format.line_spacing = 1.5
        p.paragraph_format.space_after = Pt(8)
        r = p.add_run(f"{n}. ")
        r.bold = True
        p.add_run(entry)


def _budget_treatment_rows(payload):
    labels = {
        "nocost": "Sin costo adicional",
        "pending": "Pendiente de definición",
        "cost": "Tiene costos",
        "inkind": "Aporte en especie",
        "mixed": "Costos y aportes en especie",
    }
    treatment = {
        str(item.get("activityId")): labels.get(str(item.get("status")), labels["pending"])
        for item in rows(payload.get("budget_activity_treatment"))
        if isinstance(item, dict) and item.get("activityId")
    }
    return [
        [clean(activity.get("text")), treatment[str(activity["id"])]]
        for activity in rows(payload.get("activities"))
        if isinstance(activity, dict) and str(activity.get("id")) in treatment
    ]


def _budget_amount(row):
    if row.get("costType") not in ("Monetario", "Aporte en especie"):
        return None
    if any(not str(row.get(k) or "").strip() for k in ("description", "unit", "fundingSource")):
        return None
    if re.search(r"\[POR\s+(VERIFICAR|REVISAR|DEFINIR)\b", str(row["fundingSource"]), re.I):
        return None
    try:
        q, f, u, total = (float(row[k]) for k in ("quantity", "frequency", "unitCost", "totalCost"))
        if not all(math.isfinite(v) for v in (q, f, u, total)) or q <= 0 or f <= 0 or u < 0 or abs(math.floor(q*f*u*100+.5)/100-total) >= .005:
            return None
        return total
    except (KeyError, ValueError, TypeError, OverflowError):
        return None


def _confirmed_budget_amount(row):
    return _budget_amount(row) if row.get("confirmed") is True else None


def _budget_state_label(row):
    if _confirmed_budget_amount(row) is not None:
        return "Confirmado"
    return "Estimación sin confirmar" if _budget_amount(row) is not None else "Pendiente de valoración"


def _format_cop(value):
    return f"{value:,.2f}".translate(str.maketrans(",.", ".,"))


def _budget_summary_rows(budget):
    confirmed = {"Monetario": 0.0, "Aporte en especie": 0.0}
    estimated = dict(confirmed)
    unvalued = 0
    for row in budget:
        value = _budget_amount(row)
        if value is None:
            unvalued += 1
        else:
            target = confirmed if row.get("confirmed") is True else estimated
            target[row["costType"]] += value
    fmt = lambda v: "$ " + _format_cop(v)
    body = [[k, fmt(confirmed[k]), fmt(estimated[k])] for k in confirmed]
    body.append(["Total valorado", fmt(sum(confirmed.values())), fmt(sum(estimated.values()))])
    return body, f"Recursos pendientes de valoración: {unvalued}. Las estimaciones sin confirmar se excluyen del total confirmado."


def _docx_budget_summary(doc, budget):
    body, note = _budget_summary_rows(budget)
    _docx_table(doc, ["Concepto", "Confirmado", "Estimado sin confirmar"], body, [7.0, 5.2, 5.2])
    _docx_body_paragraph(doc, note)


def _docx_resource_entries(doc: Document, budget: list[dict[str, Any]]) -> None:
    if not budget:
        _docx_body_paragraph(doc, POR_VERIFICAR)
        return
    for n, item in enumerate(budget, 1):
        activity = clean(item.get("activityText") or item.get("activity"))
        description = clean(item.get("description"))
        source = clean(item.get("fundingSource"))
        line = (
            f"{activity} — Recurso: {description}; Unidad: {clean(item.get('unit'))}; "
            f"Cantidad: {clean(item.get('quantity'))}; Veces: {clean(item.get('frequency'))}; "
            f"Costo unitario: {clean(item.get('unitCost'))}; Total: {clean(item.get('totalCost'))}; "
            f"Estado: {_budget_state_label(item)}; Tipo: {clean(item.get('costType'))}; Financiación: {source}; "
            f"Soporte de tarifa declarado: {clean(item.get('priceStatus'))}; "
            f"Referencia: {clean(item.get('priceSource'))}; Fecha: {clean(item.get('priceDate'))}."
        )
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.left_indent = Cm(0.55)
        p.paragraph_format.first_line_indent = Cm(-0.55)
        p.paragraph_format.line_spacing = 1.5
        p.paragraph_format.space_after = Pt(7)
        r = p.add_run(f"{n}. ")
        r.bold = True
        p.add_run(line)


def _save_figure(fig, target: Path) -> Path:
    fig.savefig(target, dpi=180, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    return target


def _wrap_node_text(value: Any, width: int = 38, max_lines: int = 5) -> str:
    text = clean(value)
    lines = textwrap.wrap(text, width=max(18, width), break_long_words=False, break_on_hyphens=False)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        if lines:
            lines[-1] = lines[-1].rstrip(" .") + "…"
    return "\n".join(lines) or POR_VERIFICAR


def _canonical_tree_image(encoded, nodes, title, target):
    if not encoded:
        return _tree_figure(nodes, title, target)
    if not isinstance(encoded, str) or len(encoded) > 12000000:
        raise ValueError("Invalid tree image size")
    raw = base64.b64decode(encoded, validate=True)
    with PILImage.open(BytesIO(raw)) as img:
        if img.format != "PNG" or max(img.size) > 4001 or img.width * img.height > 16000000:
            raise ValueError("Invalid tree image format")
        img.load()
        img.convert("RGB").save(target, format="PNG")
    return target


def _tree_figure(nodes: list[dict[str, Any]], title: str, target: Path) -> Path | None:
    """Render a legible tree with adaptive boxes and wrapped text.

    The document uses this raster figure in both DOCX and PDF, so the layout must
    remain readable at A4 width and on mobile document viewers.
    """
    if not nodes:
        return None
    order = ["indirect_effect", "direct_effect", "central", "direct_cause", "indirect_cause"]
    labels = {
        "indirect_effect": "Efectos / fines indirectos",
        "direct_effect": "Efectos / fines directos",
        "central": "Problema / objetivo central",
        "direct_cause": "Causas / medios directos",
        "indirect_cause": "Causas / medios indirectos",
    }
    active_layers = [(zone, [n for n in nodes if n.get("zone") == zone]) for zone in order]
    active_layers = [(zone, layer) for zone, layer in active_layers if layer]
    max_in_layer = max((len(layer) for _, layer in active_layers), default=1)
    layer_count = len(active_layers)
    fig_h = 3.6 if layer_count <= 2 else max(4.2, 1.15 * layer_count + 1.1)
    fig_w = max(10.5, 3.6 * min(max_in_layer, 3))
    fig, ax = plt.subplots(figsize=(fig_w, fig_h))
    ax.set_axis_off()
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1)

    layout: dict[str, dict[str, Any]] = {}
    if layer_count == 1:
        layer_positions = [.50]
    elif layer_count == 2:
        layer_positions = [.64, .34]
    elif layer_count == 3:
        layer_positions = [.74, .50, .26]
    else:
        top, bottom = .82, .18
        layer_gap = (top - bottom) / max(1, layer_count - 1)
        layer_positions = [top - i * layer_gap for i in range(layer_count)]

    for li, (zone, layer) in enumerate(active_layers):
        y = layer_positions[li]
        count = len(layer)
        horizontal_margin = .055
        gap = .035 if count <= 3 else .02
        available = 1 - 2 * horizontal_margin - gap * max(0, count - 1)
        box_w = min(.46 if zone == "central" else .36, available / max(1, count))
        total = box_w * count + gap * max(0, count - 1)
        start = .5 - total / 2
        wrap_width = max(24, int(52 * box_w / .36))
        for i, n in enumerate(layer):
            x = start + box_w / 2 + i * (box_w + gap)
            wrapped = _wrap_node_text(n.get("text"), width=wrap_width, max_lines=5)
            line_count = max(1, wrapped.count("\n") + 1)
            box_h = min(.16, .055 + .020 * line_count)
            nid = str(n.get("id", f"{zone}-{i}"))
            layout[nid] = {
                "x": x, "y": y, "w": box_w, "h": box_h, "zone": zone,
                "text": wrapped, "label": labels[zone],
            }

    central = next((n for n in nodes if n.get("zone") == "central"), None)
    central_id = str(central.get("id")) if central else None

    # Connectors first so lines never cross over node text.
    for n in nodes:
        nid = str(n.get("id"))
        src = layout.get(nid)
        if not src or n.get("zone") == "central":
            continue
        parent_id = str(n.get("parentId")) if n.get("parentId") else central_id
        dst = layout.get(parent_id) if parent_id else None
        if not dst:
            continue
        src_y = src["y"] + (src["h"] / 2 if dst["y"] > src["y"] else -src["h"] / 2)
        dst_y = dst["y"] - (dst["h"] / 2 if dst["y"] > src["y"] else -dst["h"] / 2)
        ax.plot([src["x"], src["x"], dst["x"]], [src_y, (src_y + dst_y) / 2, dst_y],
                color="#000000", linewidth=1.05, zorder=1)

    for item in layout.values():
        central_zone = item["zone"] == "central"
        x, y, w, h = item["x"], item["y"], item["w"], item["h"]
        box = FancyBboxPatch(
            (x - w / 2, y - h / 2), w, h,
            boxstyle="round,pad=0.008,rounding_size=0.012",
            linewidth=1.5,
            edgecolor="#000000" if central_zone else "#000000",
            facecolor="#FFFFFF" if central_zone else "#FFFFFF",
            zorder=2,
        )
        ax.add_patch(box)
        ax.text(x, y, item["text"], ha="center", va="center", fontsize=8.2,
                color="#000000", linespacing=1.25, zorder=3)
        ax.text(x, y + h / 2 + .018, item["label"], ha="center", va="bottom",
                fontsize=7.2, color="#000000", zorder=3)

    fig.subplots_adjust(left=.025, right=.975, top=.93, bottom=.08)
    return _save_figure(fig, target)


def _vester_figure(vester: dict[str, Any], target: Path) -> Path | None:
    rows_ = rows(vester.get("rows"))
    if not rows_:
        return None
    xs = [float(r.get("influence", 0)) for r in rows_]
    ys = [float(r.get("dependence", 0)) for r in rows_]
    mx = float(vester.get("meanInfluence", sum(xs) / max(1, len(xs))))
    my = float(vester.get("meanDependence", sum(ys) / max(1, len(ys))))
    fig, ax = plt.subplots(figsize=(8.5, 5.6))
    ax.axvline(mx, color="#000000", ls="--", lw=1)
    ax.axhline(my, color="#000000", ls="--", lw=1)
    ax.scatter(xs, ys, s=55, c=['#c0392b' if x >= mx and y >= my else '#2980b9' if x >= mx else '#d89a00' if y >= my else '#37a85b' for x,y in zip(xs,ys)])
    for i, (x, y) in enumerate(zip(xs, ys), 1):
        ax.annotate(f"P{i}", (x, y), xytext=(5, 5), textcoords="offset points", fontsize=8)
    ax.set_xlabel("Influencia")
    ax.set_ylabel("Dependencia")
    ax.set_title("Matriz Vester · plano de influencia y dependencia")
    ax.grid(alpha=.15)
    return _save_figure(fig, target)


def _gantt_figure(schedule: list[dict[str, Any]], target: Path) -> Path | None:
    import datetime as dt
    valid = []
    for row in schedule:
        try:
            start = dt.datetime.fromisoformat(str(row.get("startDate") or row.get("start")))
            end = dt.datetime.fromisoformat(str(row.get("endDate") or row.get("end")))
            valid.append((clean(row.get("activityText") or row.get("activity")), start, end))
        except Exception:
            continue
    if not valid:
        return None
    fig_h = max(3.8, 0.48 * len(valid) + 1.6)
    fig, ax = plt.subplots(figsize=(10.5, fig_h))
    for i, (name, start, end) in enumerate(valid):
        width = max((end - start).days, 1)
        ax.barh(i, width, left=start.toordinal(), height=.55, color=plt.get_cmap('tab10')(i % 10))
    ax.set_yticks(range(len(valid)))
    ax.set_yticklabels([_compact_text(v[0], 46) for v in valid], fontsize=7.5)
    ticks = ax.get_xticks()
    ax.set_xticklabels([dt.date.fromordinal(int(t)).isoformat() if t > 1 else "" for t in ticks], rotation=25, ha="right", fontsize=7)
    ax.set_title("Cronograma gráfico")
    ax.grid(axis="x", alpha=.15)
    fig.tight_layout()
    return _save_figure(fig, target)


def _budget_figure(budget: list[dict[str, Any]], target: Path) -> Path | None:
    sums: dict[tuple[str, str], float] = {}
    for row in budget:
        amount = _confirmed_budget_amount(row)
        if amount is None or amount <= 0:
            continue
        label = clean(row.get("activityText") or row.get("description"))
        key = str(row.get("activityId") or label), label
        sums[key] = sums.get(key, 0.0) + amount
    if not sums:
        return None
    items = sorted(sums.items(), key=lambda x: x[1], reverse=True)
    fig_h = max(3.5, .42 * len(items) + 1.4)
    fig, ax = plt.subplots(figsize=(9.5, fig_h))
    ax.barh(range(len(items)), [v for _, v in items], color=[plt.get_cmap('tab10')(i % 10) for i in range(len(items))])
    ax.set_yticks(range(len(items)))
    ax.set_yticklabels([_compact_text(k[1], 44) for k, _ in items], fontsize=7.5)
    ax.invert_yaxis()
    ax.set_title("Distribución del presupuesto por actividad")
    ax.set_xlabel("Valor")
    ax.xaxis.set_major_formatter(FuncFormatter(lambda v, _: _format_cop(v)))
    ax.grid(axis="x", alpha=.15)
    fig.tight_layout()
    return _save_figure(fig, target)


def _docx_add_figure(
    doc: Document,
    path: Path | None,
    caption: str,
    width_inches: float = 6.35,
    standalone: bool = False,
) -> None:
    if not path or not path.exists():
        return
    if standalone:
        doc.add_page_break()
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(8)
    p.paragraph_format.space_after = Pt(10)
    p.paragraph_format.keep_together = True
    sec = doc.sections[-1]
    available = (sec.page_width - sec.left_margin - sec.right_margin) / 914400
    with PILImage.open(path) as im:
        ratio = im.height / im.width
    max_height = (sec.page_height - sec.top_margin - sec.bottom_margin) / 914400 - 0.7
    p.add_run().add_picture(str(path), width=Inches(min(width_inches, available, max_height / ratio)))
    p.add_run().add_break()
    cap = p.add_run(caption)
    cap.italic = True
    cap.font.size = Pt(10)
    cap.font.color.rgb = RGBColor.from_string(THEME.muted_hex)
    if standalone:
        doc.add_page_break()


def _indicator_summary_rows(indicators: list[dict[str, Any]]) -> list[list[Any]]:
    return [[
        x.get("linkedType", "Actividad"),
        x.get("linkedText") or x.get("activityText"),
        x.get("indicator"),
        x.get("lineaBase"),
        x.get("meta"),
        x.get("medioVerificacion"),
    ] for x in indicators]


def _indicator_technical_rows(indicators: list[dict[str, Any]]) -> list[list[Any]]:
    return [[
        x.get("linkedType", "Actividad"),
        x.get("indicator"),
        x.get("formula"),
        x.get("unidad"),
        x.get("lineaBase"),
        x.get("meta"),
        x.get("periodicidad"),
        x.get("medioVerificacion"),
        x.get("responsable"),
        x.get("plazo"),
    ] for x in indicators]


def _review_recommendations(p):
    result = ["Orientaciones derivadas de controles internos; requieren revisión humana y no constituyen una evaluación externa."]
    for row in _coherence_rows(p["coherence"]):
        result.append("Revisar el control " + str(row[1]) + " (estado registrado: " + str(row[2]) + "). Diagnóstico: " + str(row[3]))
    for issue in p["integrity_issues"]:
        result.append("Verificar la relación registrada en " + str(issue.get("section", "")) + ": " + str(issue.get("kind", "")) + ". Referencia: " + str(issue.get("reference", "")))
    if not _coherence_rows(p["coherence"]):
        result.append("Completar la revisión de coherencia; evidencia insuficiente para emitir recomendaciones específicas.")
    return result


def generate_docx(payload: dict[str, Any]) -> bytes:
    p = normalized_payload(payload)
    doc = Document()
    _configure_docx_styles(doc)
    _add_docx_footer(doc)
    _add_docx_page_number(doc.sections[0])
    _docx_cover(doc, p)

    if payload.get("document_kind") == "methodological_annex":
        doc.add_heading("Anexo de revisión metodológica y recomendaciones", level=1)
        doc.add_heading("1. Estado de la formulación", level=1)
        _docx_body_paragraph(doc, p["document_status"])
        sections = [
            ("2. Coherencia y trazabilidad", lambda: _docx_coherence_section(doc, p["coherence"])),
            ("3. Advertencias de integridad", lambda: _docx_table(doc, ["Sección", "Tipo", "ID", "Referencia"], [[i.get("section"),i.get("kind"),i.get("id"),i.get("reference")] for i in p["integrity_issues"]]) if p["integrity_issues"] else _docx_body_paragraph(doc, "No se detectaron relaciones huérfanas.")),
            ("4. Alternativas históricas", lambda: _docx_table(doc, ["ID", "Descripción", "Estado"], [[i.get("id"),i.get("text") or i.get("title"), "; ".join(filter(None, [str(i.get("historicalOrigin") or "Histórico"), str(i.get("archiveReason") or ""), str(i.get("archivedAt") or ""), "Origen: "+", ".join(map(str, i.get("sourceIds") or [])) if i.get("sourceIds") else "", "Nota: "+str(i.get("note")) if i.get("note") else ""]))] for i in p["historical_alternatives"]]) if p["historical_alternatives"] else _docx_body_paragraph(doc, "Sin alternativas históricas.")),
        ]
        for title, builder in sections:
            doc.add_heading(title, level=1)
            builder()
        doc.add_heading("5. Recomendaciones para la revisión", level=1)
        for line in _review_recommendations(p):
            _docx_body_paragraph(doc, line)
        out = BytesIO()
        doc.save(out)
        return out.getvalue()

    with TemporaryDirectory() as td:
        td = Path(td)
        figures = {
            "vester": _vester_figure(p["vester"], td / "vester.png"),
            "problem": _canonical_tree_image(payload.get("problem_tree_png"), p["problem_tree"], "Árbol de problemas", td / "problem_tree.png"),
            "objective": _canonical_tree_image(payload.get("objective_tree_png"), p["objective_tree"], "Árbol de objetivos", td / "objective_tree.png"),
            "gantt": _gantt_figure(p["schedule"], td / "gantt.png"),
            "budget": _budget_figure(p["budget"], td / "budget.png"),
        }

        vester_rows = [[r.get("text"), r.get("influence"), r.get("dependence"), r.get("quadrant")]
                       for r in rows(p["vester"].get("rows"))]
        sections: list[tuple[str, callable]] = [
            ("1. Contexto territorial, cultural y social", lambda: _docx_body_paragraph(doc, p["context"])),
            ("2. Resumen ejecutivo", lambda: (_docx_body_paragraph(doc, p["document_status"]), _docx_body_paragraph(doc, p["summary"]))),
            ("3. Población", lambda: _docx_body_paragraph(doc, p["population"])),
            ("4. Evidencia y antecedentes", lambda: (_docx_body_paragraph(doc, p["evidence"]), _docx_body_paragraph(doc, p["sources"], "Fuentes: "))),
            ("5. Priorización de situaciones · Matriz Vester", lambda: (
                _docx_body_paragraph(doc, p["observed_situations"], "Situaciones registradas en S05. "),
                _docx_add_figure(doc, figures["vester"], "Figura 1. Plano de influencia y dependencia de la matriz Vester."),
                _docx_table(doc, ["Situación", "Influencia", "Dependencia", "Clasificación"], vester_rows) if vester_rows else _docx_body_paragraph(doc, POR_VERIFICAR),
            )),
            ("6. Planteamiento del problema", lambda: (_docx_body_paragraph(doc, p["problem"]), _docx_body_paragraph(doc, p["problem_description"], "Descripción sustentada: "), _docx_add_figure(doc, figures["problem"], "Figura 2. Árbol de problemas.", width_inches=6.45, standalone=False))),
            ("7. Objetivos", lambda: (
                _docx_body_paragraph(doc, p["objective_general"], "Objetivo general: "),
                _docx_table(doc, ["Objetivos específicos"], [[o.get("text", o)] for o in p["objectives"]]) if p["objectives"] else None,
                _docx_add_figure(doc, figures["objective"], "Figura 3. Árbol de objetivos.", width_inches=6.45, standalone=False)
            )),
            ("8. Estrategia de intervención", lambda: _docx_body_paragraph(doc, p["strategy"])),
            ("9. Resultados esperados", lambda: _docx_table(doc, ["Resultados"], [[r.get("text", r)] for r in p["results"]]) if p["results"] else _docx_body_paragraph(doc, POR_VERIFICAR)),
            ("10. Plan de actividades", lambda: _docx_table(doc, ["Objetivo / resultado", "Actividad"], [[a.get("objectiveText") or a.get("resultText"), a.get("text")] for a in p["activities"]], [8.0, 9.4])),
            ("11. Indicadores y metas", lambda: (
                doc.add_heading("11.1 Tabla resumida", level=2),
                _docx_table(doc, ["Nivel", "Elemento", "Indicador", "Línea base", "Meta", "Medio de verificación"], _indicator_summary_rows(p["indicators"]), [1.7, 4.0, 4.5, 2.0, 2.0, 3.2]),
                doc.add_heading("11.2 Fichas técnicas de indicadores", level=2),
                _docx_indicator_cards(doc, p["indicators"])
            )),
            ("12. Cronograma", lambda: (
                _docx_add_figure(doc, figures["gantt"], "Figura 4. Cronograma gráfico tipo Gantt."),
                _docx_table(doc, ["Actividad", "Inicio", "Fin", "Responsable", "Frecuencia"], [[s.get("activityText"), s.get("startDate"), s.get("endDate"), s.get("responsible"), s.get("frequency")] for s in p["schedule"]], [8.2, 2.5, 2.5, 3.4, 2.4])
            )),
            ("13. Recursos y presupuesto", lambda: (
                _docx_add_figure(doc, figures["budget"], "Figura 5. Distribución del presupuesto por actividad."),
                _docx_budget_summary(doc, p["budget"]),
                _docx_table(doc, ["Actividad", "Tratamiento financiero"], p["budget_activity_treatment"])
                if p["budget_activity_treatment"] else None,
                doc.add_heading("13.1 Soportes de recursos", level=2),
                _docx_resource_entries(doc, p["budget"])
            )),
            ("14. Riesgos y respuestas", lambda: _docx_table(doc, ["Origen", "Riesgo", "Probabilidad", "Impacto", "Nivel", "Prevención", "Contingencia", "Responsable"], [[_risk_origin(r), r.get("event"), r.get("probability"), r.get("impact"), r.get("riskLevel"), r.get("preventiveResponse"), r.get("contingencyResponse"), r.get("owner")] for r in p["risks"]])),
            ("15. Fuentes y anexos", lambda: _docx_source_entries(doc, p["sources"])),
        ]

        for title, builder in sections:
            doc.add_heading(title, level=1)
            builder()

        out = BytesIO()
        doc.save(out)
        return out.getvalue()


class _NumberedCanvasMixin:
    pass


def _pdf_styles():
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(
        name="FC_Title", parent=styles["Title"], fontName="Times-Bold",
        fontSize=16, leading=24, alignment=TA_CENTER, textColor=colors.HexColor("#000000"),
        spaceAfter=12
    ))
    styles.add(ParagraphStyle(
        name="FC_H1", parent=styles["Heading1"], fontName="Times-Bold",
        fontSize=12, leading=18, textColor=colors.HexColor("#000000"),
        spaceBefore=10, spaceAfter=7
    ))
    styles.add(ParagraphStyle(
        name="FC_H2", parent=styles["Heading2"], fontName="Times-Bold",
        fontSize=12, leading=18, textColor=colors.HexColor("#000000"),
        spaceBefore=8, spaceAfter=5
    ))
    styles.add(ParagraphStyle(
        name="FC_Body", parent=styles["BodyText"], fontName="Times-Roman",
        fontSize=12, leading=18, alignment=TA_LEFT, spaceAfter=7
    ))
    styles.add(ParagraphStyle(
        name="FC_Table", parent=styles["BodyText"], fontName="Times-Roman",
        fontSize=10, leading=12, alignment=TA_LEFT, spaceAfter=0
    ))
    styles.add(ParagraphStyle(
        name="FC_TableHead", parent=styles["BodyText"], fontName="Times-Bold",
        fontSize=10, leading=12, alignment=TA_LEFT, textColor=colors.HexColor("#000000"), spaceAfter=0
    ))
    styles.add(ParagraphStyle(
        name="FC_Record", parent=styles["BodyText"], fontName="Times-Roman",
        fontSize=10, leading=15, leftIndent=12, firstLineIndent=-12, spaceAfter=7
    ))
    styles.add(ParagraphStyle(
        name="FC_Small", parent=styles["BodyText"], fontName="Times-Roman",
        fontSize=10, leading=12, textColor=colors.HexColor("#000000")
    ))
    return styles


def _pdf_table(headers: list[str], body: list[list[Any]], widths=None):
    styles = _pdf_styles()
    head_style = styles["FC_TableHead"]
    cell_style = styles["FC_Table"]
    data = [[Paragraph(xml_escape(clean(h)), head_style) for h in headers]]
    for row in body:
        data.append([Paragraph(xml_escape(clean(v)), cell_style) for v in row])
    if widths and sum(widths) > letter[0] - 50.8 * mm - 12:
        widths = [w * (letter[0] - 50.8 * mm - 12) / sum(widths) for w in widths]
    table = Table(data, colWidths=widths, repeatRows=1, hAlign="CENTER", splitByRow=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#FFFFFF")),
        ("GRID", (0, 0), (-1, -1), .35, colors.HexColor("#000000")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return table


def _pdf_indicator_cards(story: list[Any], indicators: list[dict[str, Any]], styles) -> None:
    fields = [
        ("Indicador", "indicator"),
        ("Elemento asociado", "linkedText"),
        ("Fórmula / criterio", "formula"),
        ("Unidad", "unidad"),
        ("Línea base", "lineaBase"),
        ("Meta", "meta"),
        ("Periodicidad", "periodicidad"),
        ("Medio de verificación", "medioVerificacion"),
        ("Responsable", "responsable"),
        ("Plazo", "plazo"),
    ]
    for n, item in enumerate(indicators, 1):
        level = clean(item.get("linkedType") or "Indicador")
        story.append(Paragraph(f"<b>Indicador {n} · {xml_escape(level)}</b>", styles["FC_H2"]))
        body = []
        for label, key in fields:
            value = item.get(key)
            if key == "linkedText" and not value:
                value = item.get("activityText")
            body.append([label, value])
        body.extend([label, value] for label, value in _indicator_review_rows(item))
        story.append(_pdf_table(["Campo", "Información"], body, [40 * mm, 125 * mm]))
        story.append(Spacer(1, 4 * mm))


def _pdf_source_entries(story: list[Any], source_text: Any, styles) -> None:
    for n, entry in enumerate(_source_entries(source_text), 1):
        story.append(Paragraph(f"<b>{n}.</b> {xml_escape(entry)}", styles["FC_Record"]))


def _coherence_rows(coherence: dict[str, Any]) -> list[list[Any]]:
    return [[
        item.get("dimension"),
        item.get("label"),
        item.get("status"),
        item.get("message"),
    ] for item in rows(coherence.get("checks"))]


def _docx_coherence_section(doc: Document, coherence: dict[str, Any]) -> None:
    _docx_body_paragraph(doc, clean(coherence.get("summary")))
    checks = _coherence_rows(coherence)
    if checks:
        _docx_table(doc, ["Dimensión", "Control", "Estado", "Diagnóstico"], checks, [3.0, 4.8, 3.2, 7.0])
    else:
        _docx_body_paragraph(doc, POR_VERIFICAR)


def _pdf_coherence_section(story: list[Any], coherence: dict[str, Any], styles) -> None:
    story.append(Paragraph(xml_escape(clean(coherence.get("summary"))), styles["FC_Body"]))
    checks = _coherence_rows(coherence)
    if checks:
        story.append(_pdf_table(["Dimensión", "Control", "Estado", "Diagnóstico"], checks, [30*mm, 43*mm, 30*mm, 62*mm]))
    else:
        story.append(Paragraph(POR_VERIFICAR, styles["FC_Body"]))


def _pdf_resource_entries(story: list[Any], budget: list[dict[str, Any]], styles) -> None:
    if not budget:
        story.append(Paragraph(POR_VERIFICAR, styles["FC_Body"]))
        return
    for n, item in enumerate(budget, 1):
        activity = clean(item.get("activityText") or item.get("activity"))
        line = (
            f"<b>{n}. {xml_escape(activity)}</b> — "
            f"Recurso: {xml_escape(clean(item.get('description')))}; "
            f"Unidad: {xml_escape(clean(item.get('unit')))}; "
            f"Cantidad: {xml_escape(clean(item.get('quantity')))}; "
            f"Veces: {xml_escape(clean(item.get('frequency')))}; "
            f"Costo unitario: {xml_escape(clean(item.get('unitCost')))}; "
            f"Total: {xml_escape(clean(item.get('totalCost')))}; "
            f"Estado: {xml_escape(_budget_state_label(item))}; Tipo: {xml_escape(clean(item.get('costType')))}; "
            f"Financiación: {xml_escape(clean(item.get('fundingSource')))}; "
            f"Soporte de tarifa declarado: {xml_escape(clean(item.get('priceStatus')))}; "
            f"Referencia: {xml_escape(clean(item.get('priceSource')))}; "
            f"Fecha: {xml_escape(clean(item.get('priceDate')))}."
        )
        story.append(Paragraph(line, styles["FC_Record"]))


def generate_pdf(payload: dict[str, Any]) -> bytes:
    p = normalized_payload(payload)
    styles = _pdf_styles()
    out = BytesIO()

    def on_page(canvas, doc):
        canvas.saveState()
        canvas.setFont("Times-Roman", 7.5)
        canvas.setFillColor(colors.HexColor("#000000"))
        footer = f"{DOC_FOOTER} · Página {doc.page}"
        canvas.drawCentredString(letter[0] / 2, 10 * mm, footer)
        canvas.restoreState()

    doc = BaseDocTemplate(
        out, pagesize=letter,
        rightMargin=25.4 * mm, leftMargin=25.4 * mm, topMargin=25.4 * mm, bottomMargin=25.4 * mm,
        title=p["title"], author="Paulo Olarte"
    )
    frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="normal")
    doc.addPageTemplates([PageTemplate(id="main", frames=frame, onPage=on_page)])
    story = []

    if payload.get("document_kind") == "methodological_annex":
        def add_h1(text): story.append(Paragraph(xml_escape(text), styles["FC_H1"]))
        def add_body(text): story.append(Paragraph(xml_escape(clean(text)), styles["FC_Body"]))
        add_h1("Anexo de revisión metodológica y recomendaciones")
        add_body(p["title"])
        add_h1("1. Estado de la formulación")
        add_body(p["document_status"])
        if p["snapshot_id"]: add_body("Versión de contenido: " + p["snapshot_id"][:16])
        add_h1("2. Coherencia y trazabilidad"); _pdf_coherence_section(story, p["coherence"], styles)
        add_h1("3. Advertencias de integridad")
        if p["integrity_issues"]:
            story.append(_pdf_table(["Sección", "Tipo", "ID", "Referencia"], [[i.get("section"),i.get("kind"),i.get("id"),i.get("reference")] for i in p["integrity_issues"]], [22*mm, 49*mm, 38*mm, 56*mm]))
        else:
            add_body("No se detectaron relaciones huérfanas.")
        add_h1("4. Alternativas históricas")
        if p["historical_alternatives"]:
            story.append(_pdf_table(["ID", "Descripción", "Estado"], [[i.get("id"),i.get("text") or i.get("title"), "; ".join(filter(None, [str(i.get("historicalOrigin") or "Histórico"), str(i.get("archiveReason") or ""), str(i.get("archivedAt") or ""), "Origen: "+", ".join(map(str, i.get("sourceIds") or [])) if i.get("sourceIds") else "", "Nota: "+str(i.get("note")) if i.get("note") else ""]))] for i in p["historical_alternatives"]], [24*mm, 99*mm, 42*mm]))
        else:
            add_body("Sin alternativas históricas.")

        add_h1("5. Recomendaciones para la revisión")
        for line in _review_recommendations(p):
            add_body(line)
        doc.build(story)
        return out.getvalue()

    with TemporaryDirectory() as td:
        td = Path(td)
        figs = {
            "vester": _vester_figure(p["vester"], td / "vester.png"),
            "problem": _canonical_tree_image(payload.get("problem_tree_png"), p["problem_tree"], "Árbol de problemas", td / "problem_tree.png"),
            "objective": _canonical_tree_image(payload.get("objective_tree_png"), p["objective_tree"], "Árbol de objetivos", td / "objective_tree.png"),
            "gantt": _gantt_figure(p["schedule"], td / "gantt.png"),
            "budget": _budget_figure(p["budget"], td / "budget.png"),
        }

        story += [Spacer(1, 58 * mm),
                  Paragraph(p["title"], styles["FC_Title"]),
                  Spacer(1, 12 * mm),
                  Paragraph(f"<b>Entidad / organización:</b> {p['entity']}", styles["FC_Body"]),
                  Paragraph(f"<b>Responsable:</b> {p['responsible']}", styles["FC_Body"]),
                  PageBreak()]

        def add_h1(text): story.append(Paragraph(text, styles["FC_H1"]))
        def add_body(text):
            chunks = _sentence_chunks(text, 4)
            for index, chunk in enumerate(chunks):
                story.append(Paragraph(xml_escape(clean(chunk)), styles["FC_Body"]))
        def add_img(path: Path | None, caption: str | None = None, width_mm=160):
            if path and path.exists():
                img = Image(str(path), width=width_mm * mm)
                ratio = img.imageHeight / max(1, img.imageWidth)
                img.drawWidth = min(width_mm * mm, doc.width - 12, 190 * mm / ratio)
                img.drawHeight = img.drawWidth * ratio
                block = [img]
                if caption:
                    block += [Spacer(1, 2 * mm), Paragraph(xml_escape(caption), styles["FC_Small"])]
                story.append(KeepTogether(block))
                story.append(Spacer(1, 4 * mm))

        add_h1("1. Contexto territorial, cultural y social"); add_body(p["context"])
        add_h1("2. Resumen ejecutivo"); add_body(p["document_status"])
        if p["snapshot_id"]: add_body("Versión de contenido: " + p["snapshot_id"][:16])
        add_body(p["summary"])
        add_h1("3. Población"); add_body(p["population"])
        add_h1("4. Evidencia y antecedentes"); add_body(p["evidence"]); add_body("Fuentes: " + p["sources"])
        story.append(PageBreak())
        add_h1("5. Priorización de situaciones · Matriz Vester")
        add_body("Situaciones registradas en S05. " + p["observed_situations"])
        add_img(figs["vester"], "Figura 1. Plano de influencia y dependencia de la matriz Vester.")
        if rows(p["vester"].get("rows")):
            story.append(_pdf_table(["Situación", "Influencia", "Dependencia", "Clasificación"],
                                    [[r.get("text"), r.get("influence"), r.get("dependence"), r.get("quadrant")] for r in p["vester"]["rows"]],
                                    [85*mm, 25*mm, 25*mm, 28*mm]))
        else:
            add_body(POR_VERIFICAR)
        story.append(PageBreak())
        add_h1("6. Planteamiento del problema"); add_body(p["problem"]); add_body("Descripción sustentada: " + p["problem_description"]); add_img(figs["problem"], "Figura 2. Árbol de problemas.")
        story.append(PageBreak())
        add_h1("7. Objetivos"); add_body("Objetivo general: " + p["objective_general"])
        if p["objectives"]:
            story.append(_pdf_table(["Objetivos específicos"], [[o.get("text", o)] for o in p["objectives"]], [165*mm]))
        add_img(figs["objective"], "Figura 3. Árbol de objetivos.")
        add_h1("8. Estrategia de intervención"); add_body(p["strategy"])
        add_h1("9. Resultados esperados")
        if p["results"]:
            story.append(_pdf_table(["Resultados"], [[r.get("text", r)] for r in p["results"]], [165*mm]))
        add_h1("10. Plan de actividades")
        story.append(_pdf_table(["ID", "Resultado / objetivo", "Actividad"], [[a.get("id"), a.get("resultText") or a.get("objectiveText"), a.get("text")] for a in p["activities"]], [22*mm, 58*mm, 85*mm]))
        story.append(PageBreak())
        add_h1("11. Indicadores y metas")
        story.append(Paragraph("11.1 Tabla resumida", styles["FC_H2"]))
        story.append(_pdf_table(["Nivel","Elemento","Indicador","Línea base","Meta","Medio de verificación"], _indicator_summary_rows(p["indicators"]), [18*mm,35*mm,45*mm,18*mm,18*mm,31*mm]))
        story.append(Spacer(1, 4*mm))
        story.append(Paragraph("11.2 Fichas técnicas de indicadores", styles["FC_H2"]))
        _pdf_indicator_cards(story, p["indicators"], styles)
        story.append(PageBreak())
        add_h1("12. Cronograma"); add_img(figs["gantt"], "Figura 4. Cronograma gráfico tipo Gantt.")
        story.append(_pdf_table(["Actividad","Inicio","Fin","Responsable","Frecuencia"], [[s.get("activityText"),s.get("startDate"),s.get("endDate"),s.get("responsible"),s.get("frequency")] for s in p["schedule"]], [75*mm,22*mm,22*mm,27*mm,20*mm]))
        story.append(PageBreak())
        add_h1("13. Recursos y presupuesto"); add_img(figs["budget"], "Figura 5. Distribución del presupuesto por actividad.")
        budget_rows, budget_note = _budget_summary_rows(p["budget"])
        story.append(_pdf_table(["Concepto", "Confirmado", "Estimado sin confirmar"], budget_rows, [65*mm, 45*mm, 45*mm]))
        add_body(budget_note)
        if p["budget_activity_treatment"]:
            story.append(_pdf_table(["Actividad", "Tratamiento financiero"], p["budget_activity_treatment"], [105*mm, 60*mm]))
        story.append(Paragraph("13.1 Soportes de recursos", styles["FC_H2"]))
        _pdf_resource_entries(story, p["budget"], styles)
        add_h1("14. Riesgos y respuestas")
        story.append(_pdf_table(["Origen","Riesgo","Prob.","Impacto","Nivel","Prevención","Contingencia","Responsable"], [[_risk_origin(r),r.get("event"),r.get("probability"),r.get("impact"),r.get("riskLevel"),r.get("preventiveResponse"),r.get("contingencyResponse"),r.get("owner")] for r in p["risks"]], [18*mm,34*mm,14*mm,14*mm,14*mm,30*mm,30*mm,20*mm]))
        add_h1("15. Fuentes y anexos"); _pdf_source_entries(story, p["sources"], styles)

        doc.build(story)
    return out.getvalue()


def write_outputs(payload: dict[str, Any], output_dir: str | Path, stem: str = "proyecto-cultural") -> tuple[Path, Path]:
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    docx_path = out / f"{stem}.docx"
    pdf_path = out / f"{stem}.pdf"
    docx_path.write_bytes(generate_docx(payload))
    pdf_path.write_bytes(generate_pdf(payload))
    return docx_path, pdf_path
