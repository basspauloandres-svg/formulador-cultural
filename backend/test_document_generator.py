from io import BytesIO
from zipfile import ZipFile
import xml.etree.ElementTree as ET

from backend.document_generator import DOC_FOOTER, _sentence_chunks, _source_entries, _tree_figure, _wrap_node_text, clean, generate_docx, generate_pdf


def sample_payload():
    return {
        "title": "Proyecto de prueba",
        "entity": "Entidad de prueba",
        "territory": "Territorio de prueba",
        "responsible": "Paulo Olarte",
        "summary": "Resumen verificable del proyecto.",
        "context": "Contexto territorial del proyecto.",
        "population": "Población participante.",
        "evidence": "Evidencia confirmada.",
        "observed_situations": "Registro sintético de situaciones observadas.",
        "sources": "Fuente institucional.",
        "problem": "Problema central.",
        "objective_general": "Mejorar la condición central.",
        "objectives": [{"text": "Objetivo específico uno."}],
        "strategy": "Estrategia seleccionada.",
        "results": [{"text": "Resultado esperado uno."}],
        "activities": [{"id": "A1", "resultText": "Resultado esperado uno.", "text": "Realizar seis talleres."}],
        "indicators": [{
            "linkedType": "Actividad",
            "linkedText": "Realizar seis talleres.",
            "indicator": "Porcentaje de talleres realizados.",
            "formula": "(talleres realizados / 6) × 100",
            "unidad": "%",
            "lineaBase": "0 %",
            "meta": "100 %",
            "periodicidad": "Al cierre de cada taller",
            "medioVerificacion": "Actas y listas de asistencia",
            "responsable": "Coordinación",
            "plazo": "Al cierre",
        }],
        "schedule": [{
            "activityText": "Realizar seis talleres.",
            "startDate": "2026-10-01",
            "endDate": "2026-12-15",
            "responsible": "Coordinación",
            "frequency": "Mensual",
        }],
        "budget": [{
            "activityText": "Realizar seis talleres.",
            "description": "Honorarios",
            "unit": "taller",
            "quantity": 6,
            "frequency": 1,
            "unitCost": 500000,
            "totalCost": 3000000,
            "costType": "Monetario",
            "fundingSource": "Recursos propios de prueba",
            "confirmed": True,
        }],
        "risks": [{
            "linkedObjectType": "Actividad",
            "linkedObjectId": "A1",
            "linkedObjectText": "Realizar seis talleres.",
            "event": "Retraso documental",
            "probability": "Media",
            "impact": "Alto",
            "riskLevel": "Alto",
            "preventiveResponse": "Solicitar documentos con antelación.",
            "contingencyResponse": "Reprogramar como último recurso.",
            "owner": "Coordinación",
        }],
        "problem_tree": [
            {"id": "e1", "zone": "direct_effect", "text": "Efecto", "parentId": "c"},
            {"id": "c", "zone": "central", "text": "Problema central"},
            {"id": "d1", "zone": "direct_cause", "text": "Causa directa", "parentId": "c"},
            {"id": "i1", "zone": "indirect_cause", "text": "Causa indirecta", "parentId": "d1"},
        ],
        "objective_tree": [
            {"id": "f1", "zone": "direct_effect", "text": "Incrementar la participación de la banda en espacios de circulación musical.", "parentId": "oc"},
            {"id": "oc", "zone": "central", "text": "Incrementar la participación de la banda en certámenes musicales de mayor exigencia interpretativa."},
            {"id": "m1", "zone": "direct_cause", "text": "Ampliar el acceso a talleres especializados para algunas familias instrumentales.", "parentId": "oc"},
            {"id": "m2", "zone": "direct_cause", "text": "Reducir las diferencias en los niveles de dominio instrumental entre integrantes de una misma sección de la banda.", "parentId": "oc"},
        ],
        "vester": {
            "rows": [
                {"text": "P1", "influence": 3, "dependence": 1, "quadrant": "Activo"},
                {"text": "P2", "influence": 1, "dependence": 3, "quadrant": "Pasivo"},
            ],
            "meanInfluence": 2,
            "meanDependence": 2,
        },
        "coherence": {"score": 92, "summary": "La cadena principal está conectada."},
    }


def test_docx_has_all_sections_footer_and_graphics():
    data = generate_docx(sample_payload())
    assert data[:2] == b"PK"
    with ZipFile(BytesIO(data)) as z:
        names = z.namelist()
        xml = z.read("word/document.xml").decode("utf-8")
        footer = z.read("word/footer1.xml").decode("utf-8")
        assert DOC_FOOTER in footer
        assert "1. Contexto territorial, cultural y social" in xml
        assert "2. Resumen ejecutivo" in xml
        assert "5. Priorización de situaciones" in xml
        assert "Registro sintético de situaciones observadas." in xml
        assert "Clasificación" in xml
        assert "Pasivo" in xml
        assert "Actividad · Realizar seis talleres." in xml
        assert "Actividad · A1" not in xml
        assert "11. Indicadores y metas" in xml
        assert "12. Cronograma" in xml
        assert "13. Recursos y presupuesto" in xml
        assert "13.1 Soportes de recursos" in xml
        assert "11.2 Fichas técnicas de indicadores" in xml
        assert "Recurso:" in xml
        assert "15. Fuentes y anexos" in xml
        media = [n for n in names if n.startswith("word/media/")]
        assert len(media) >= 5


def test_pdf_is_nonempty_and_contains_multiple_pages():
    data = generate_pdf(sample_payload())
    assert data.startswith(b"%PDF")
    assert len(data) > 20000
    assert data.count(b"/Type /Page") >= 5


def test_tree_wraps_long_labels_without_single_line_overflow(tmp_path):
    text = "Reducir las diferencias en los niveles de dominio instrumental entre integrantes de una misma sección de la banda."
    wrapped = _wrap_node_text(text, width=34)
    assert "\n" in wrapped
    assert max(len(line) for line in wrapped.splitlines()) <= 45

    nodes = [
        {"id": "c", "zone": "central", "text": "Incrementar la participación de la banda en certámenes musicales de mayor exigencia interpretativa."},
        {"id": "m1", "zone": "direct_cause", "text": "Ampliar el acceso a talleres especializados para algunas familias instrumentales.", "parentId": "c"},
        {"id": "m2", "zone": "direct_cause", "text": text, "parentId": "c"},
    ]
    target = tmp_path / "tree.png"
    result = _tree_figure(nodes, "Árbol de objetivos", target)
    assert result == target
    assert target.exists()
    assert target.stat().st_size > 10000


def test_editorial_paragraph_chunks_limit_sentence_density():
    text = "Uno. Dos. Tres. Cuatro. Cinco. Seis. Siete. Ocho. Nueve."
    chunks = _sentence_chunks(text, 4)
    assert len(chunks) == 3
    assert all(part.count(".") <= 4 for part in chunks)


def test_long_content_exports_without_table_overflow_failure():
    payload = sample_payload()
    payload["context"] = " ".join([
        "La primera frase desarrolla el contexto territorial.",
        "La segunda frase añade una condición cultural relevante.",
        "La tercera frase precisa una relación institucional.",
        "La cuarta frase delimita el alcance de la observación.",
        "La quinta frase incorpora un dato complementario.",
        "La sexta frase amplía el análisis.",
        "La séptima frase registra otra condición.",
        "La octava frase cierra la unidad argumental.",
    ])
    payload["activities"][0]["text"] = "Actividad extensa " * 30
    payload["indicators"][0]["formula"] = "Criterio técnico extenso " * 18
    payload["budget"][0]["fundingSource"] = "Institución educativa y aliado territorial"
    docx = generate_docx(payload)
    pdf = generate_pdf(payload)
    assert docx[:2] == b"PK"
    assert pdf.startswith(b"%PDF")
    assert len(pdf) > 20000


def test_sources_are_split_into_separate_support_entries():
    text = "Fuente institucional uno. Documento oficial dos. Registro administrativo tres."
    entries = _source_entries(text)
    assert entries == [
        "Fuente institucional uno.",
        "Documento oficial dos.",
        "Registro administrativo tres.",
    ]


def test_docx_sources_are_not_one_continuous_paragraph():
    payload = sample_payload()
    payload["sources"] = "Fuente institucional uno. Documento oficial dos. Registro administrativo tres."
    data = generate_docx(payload)
    with ZipFile(BytesIO(data)) as z:
        xml = z.read("word/document.xml").decode("utf-8")
        assert "15. Fuentes y anexos" in xml
        root = ET.fromstring(xml)
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        paragraphs = ["".join(t.text or "" for t in p.findall(".//w:t", ns)) for p in root.findall(".//w:p", ns)]
        assert "1. Fuente institucional uno." in paragraphs
        assert "2. Documento oficial dos." in paragraphs
        assert "3. Registro administrativo tres." in paragraphs
        assert "Figura 2. Árbol de problemas." in xml
        assert "Figura 3. Árbol de objetivos." in xml


def test_institutional_cover_includes_identification():
    payload = sample_payload()
    payload["territory"] = "Territorio de prueba en portada."
    data = generate_docx(payload)
    with ZipFile(BytesIO(data)) as z:
        xml = z.read("word/document.xml").decode("utf-8")
        root = ET.fromstring(xml)
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        paragraphs = ["".join(t.text or "" for t in p.findall(".//w:t", ns)) for p in root.findall(".//w:p", ns)]
        assert payload["title"] in paragraphs
        assert paragraphs[:8] == [
            "FORMULACIÓN DE PROYECTOS CULTURALES", payload["title"],
            "ORGANIZACIÓN PROPONENTE", payload["entity"],
            "RESPONSABLE DEL PROYECTO", payload["responsible"],
            "TERRITORIO", payload["territory"],
        ]
        assert "FORMATO ESTÁNDAR DE PROYECTO CULTURAL" not in xml


def test_figure_caption_shares_inline_paragraph_with_image():
    data = generate_docx(sample_payload())
    with ZipFile(BytesIO(data)) as z:
        xml = z.read("word/document.xml").decode("utf-8")
        root = ET.fromstring(xml)
        ns = {
            "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
            "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
        }
        matched = False
        for p in root.findall(".//w:p", ns):
            text = "".join(t.text or "" for t in p.findall(".//w:t", ns))
            if "Figura 2. Árbol de problemas." in text and p.findall(".//a:blip", ns):
                matched = True
                break
        assert matched


def test_long_single_section_is_balanced_by_words_and_sentences():
    text = " ".join([
        "Esta primera frase contiene una descripción suficientemente extensa " + "territorial " * 35 + ".",
        "La segunda frase complementa la descripción con otra condición relevante.",
        "La tercera frase añade información institucional.",
        "La cuarta frase completa el bloque argumental.",
    ])
    chunks = _sentence_chunks(text, 4, 60)
    assert len(chunks) >= 2
    assert all(len(chunk.split()) <= 150 for chunk in chunks)


def test_same_context_has_no_forced_page_breaks_inside_body():
    payload = sample_payload()
    payload["context"] = " ".join([
        "Primera frase de contexto.",
        "Segunda frase de contexto.",
        "Tercera frase de contexto.",
        "Cuarta frase de contexto.",
        "Quinta frase de contexto.",
        "Sexta frase de contexto.",
        "Séptima frase de contexto.",
        "Octava frase de contexto.",
    ])
    data = generate_docx(payload)
    with ZipFile(BytesIO(data)) as z:
        xml = z.read("word/document.xml").decode("utf-8")
        root = ET.fromstring(xml)
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        paragraphs = root.findall(".//w:p", ns)
        texts = ["".join(t.text or "" for t in p.findall(".//w:t", ns)) for p in paragraphs]
        start = texts.index("1. Contexto territorial, cultural y social")
        end = texts.index("2. Resumen ejecutivo")
        context_paragraphs = paragraphs[start + 1:end]
        forced_breaks = []
        for p in context_paragraphs:
            for br in p.findall(".//w:br", ns):
                if br.attrib.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}type") == "page":
                    forced_breaks.append(br)
        assert not forced_breaks


def test_clean_preserves_numeric_zero():
    assert clean(0) == "0"
    assert clean(None) == "[POR VERIFICAR]"
    assert clean("") == "[POR VERIFICAR]"


def test_pending_diagnostic_is_present_in_docx_and_pdf():
    payload = sample_payload()
    payload["document_status"] = "Proyecto en revisión"
    payload["problem_description"] = "Descripción sustentada de prueba."
    payload["coherence"] = {
        "score": 50,
        "summary": "Hay pendientes.",
        "checks": [
            {"dimension": "Tiempo", "label": "Actividades → cronograma", "status": "AÚN NO EVALUABLE", "message": "Todavía no hay actividades."},
            {"dimension": "Lógica", "label": "Objetivos → resultados", "status": "REQUIERE AJUSTE", "message": "Falta un resultado."},
        ],
    }
    docx = generate_docx(payload)
    with ZipFile(BytesIO(docx)) as z:
        xml = z.read("word/document.xml").decode("utf-8")
        assert "Proyecto en revisión" in xml
        assert "Descripción sustentada de prueba." in xml
        assert "AÚN NO EVALUABLE" not in xml
    annex = {**payload, "document_kind": "methodological_annex"}
    with ZipFile(BytesIO(generate_docx(annex))) as z:
        xml = z.read("word/document.xml").decode("utf-8")
        assert "AÚN NO EVALUABLE" in xml
        assert "REQUIERE AJUSTE" in xml
    from pypdf import PdfReader

    pdf_text = " ".join(page.extract_text() for page in PdfReader(BytesIO(generate_pdf(annex))).pages)
    assert "AÚN NO EVALUABLE" in pdf_text and "REQUIERE AJUSTE" in pdf_text


def test_document_layout_and_integrity_appendices():
    payload = {**sample_payload(), "document_kind": "methodological_annex"}
    payload["integrity_issues"] = [{"section": "S15", "kind": "EVALUACION_CAUSA_HUERFANA", "id": "cause:p14d50h", "reference": "cause:p14d50h"}]
    payload["historical_alternatives"] = [{"id": "A1", "text": "Alternativa archivada"}]
    docx = generate_docx(payload)
    with ZipFile(BytesIO(docx)) as z:
        root = ET.fromstring(z.read("word/document.xml"))
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        text = "".join((t.text or "") for t in root.findall(".//w:t", ns))
        assert "EVALUACION_CAUSA_HUERFANA" in text
        assert "Alternativa archivada" in text
        assert root.findall(".//w:trPr/w:cantSplit", ns), "Las filas no deben dividirse entre páginas"
        assert root.findall(".//w:tblHeader", ns), "Las cabeceras deben repetirse"
    pdf = generate_pdf(payload)
    assert pdf.startswith(b"%PDF")


def test_historical_alternative_versions_preserved_in_generated_documents():
    payload = {**sample_payload(), "document_kind": "methodological_annex"}
    payload["historical_alternatives"] = [
        {"id": "A1", "text": "Alternativa primera version", "archiveReason": "origen_anterior", "archivedAt": "2026-10-08", "sourceIds": ["p1"], "note": "Nota original"},
        {"id": "A1", "text": "Alternativa segunda version", "archiveReason": "sin_objetivo_especifico_confirmado", "archivedAt": "2026-10-09", "sourceIds": ["p11qo4h5"], "note": "PF02-NOTA-ALTERNATIVA"},
    ]
    docx = generate_docx(payload)
    with ZipFile(BytesIO(docx)) as z:
        xml = z.read("word/document.xml").decode("utf-8")
        for value in ("Alternativa primera version", "Alternativa segunda version",
                      "sin_objetivo_especifico_confirmado", "p11qo4h5", "PF02-NOTA-ALTERNATIVA"):
            assert value in xml
    pdf = generate_pdf(payload)
    assert pdf.startswith(b"%PDF")


def test_export_status_does_not_certify_caller_supplied_eligibility():
    from document_generator import normalized_payload
    for forged in ("LISTO_PARA_PRESENTAR", "Proyecto listo para presentar",
                   "ADAPTADO_A_CONVOCATORIA", {"approved": True}, None):
        assert normalized_payload({"document_status": forged})["document_status"] == "Proyecto en revisión"
    declared = normalized_payload({"document_status": "Proyecto maestro revisado"})["document_status"]
    assert "según revisión declarada" in declared
    assert "requiere cotejo de convocatoria" in declared


def test_export_preserves_cost_source_distinct_from_financing():
    payload = sample_payload()
    payload["budget"][0].update(priceSource="COTIZACION QA 2025",priceDate="2025-01-01",
                                 priceStatus="documented_estimate",fundingSource="FONDO QA")
    with ZipFile(BytesIO(generate_docx(payload))) as z:
        xml = z.read("word/document.xml").decode("utf-8")
        for item in ("COTIZACION QA 2025","2025-01-01","documented_estimate","FONDO QA"):
            assert item in xml
    assert generate_pdf(payload).startswith(b"%PDF")


def test_financial_treatment_survives_word_and_pdf_generation():
    from pypdf import PdfReader

    payload = sample_payload()
    payload["budget"] = []
    payload["budget_activity_treatment"] = [
        {"activityId": "A1", "activityText": "Realizar seis talleres.", "status": "nocost"},
        {"activityId": "unknown", "activityText": "Actividad huérfana", "status": "cost"},
    ]
    word = generate_docx(payload)
    pdf = generate_pdf(payload)
    with ZipFile(BytesIO(word)) as archive:
        document = archive.read("word/document.xml").decode()
    pdf_text = " ".join(page.extract_text() for page in PdfReader(BytesIO(pdf)).pages)
    for output in (document, pdf_text):
        assert "Sin costo adicional" in output
        assert "Actividad huérfana" not in output


def test_indicator_review_preserves_values_in_docx_and_pdf():
    from pypdf import PdfReader

    payload = sample_payload()
    indicator = payload["indicators"][0]
    indicator.update({
        "confirmed": True,
        "technicalStatus": "PENDIENTE",
        "responsable": "Ana",
        "scheduleConflicts": {
            "responsable": {"accepted": "Ana", "current": "Beatriz", "reason": "changed"},
            "plazo": {"accepted": "Al cierre", "current": None, "reason": "unavailable"},
        },
    })
    docx = generate_docx(payload)
    with ZipFile(BytesIO(docx)) as z:
        root = ET.fromstring(z.read("word/document.xml"))
        docx_text = " ".join(t.text or "" for t in root.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t"))
    pdf_text = " ".join(page.extract_text() or "" for page in PdfReader(BytesIO(generate_pdf(payload))).pages)
    for raw in (docx_text, pdf_text):
        rendered = " ".join(raw.split())
        for expected in ("Estado de la definición", "Aprobada", "Estado técnico", "Requiere revisión", "Ana", "Beatriz", "Sin dato confirmado", "100 %"):
            assert expected in rendered, expected
    assert indicator["responsable"] == "Ana"
    assert indicator["meta"] == "100 %"
