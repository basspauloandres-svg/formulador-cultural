"""Isolated editorial review on the existing free VERTICE staging service.

Serve only the candidate's explicitly referenced frontend assets and non-persistent
public/deterministic endpoints and authenticated assistant routes. Browser drafts
remain local; the existing account is used only for identity verification.
This entrypoint is for staging only; main:app remains untouched.
"""
from base64 import urlsafe_b64decode
from binascii import Error as Base64Error
from json import dumps, loads
from pathlib import Path
import os
import re
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import HTMLResponse, Response
from request_limits import ResourceLimits
from main import (
    document_docx, document_pdf, vester_calculate, territorial_identity,
    assistant_status, assistant_knowledge, assistant_s02,
    assistant_s02_verify_excerpt,
)
from class_registration import router as class_registration_router
from assistant_pilot import configured, isolated_auth_url, STAGING_SUPABASE_URL, SUPABASE_URL
from automatic_assistant import GuidedRequest, guide
from source_research import ResearchRequest, research
from section_review import SectionReviewRequest, review_section
from staging_transforms import auth_only_app, local_evidence, replace_once

ROOT = Path(__file__).resolve().parent.parent
SOURCE = (ROOT / "index.html").read_text(encoding="utf-8")
ASSETS = frozenset(
    re.findall(r'(?:src|href)="([A-Za-z0-9_-]+\.(?:js|css))(?:\?[^"]*)?"', SOURCE)
)
PRODUCTION_API = "https://formulador-cultural-api.onrender.com"
POLICY = (
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
    f"connect-src 'self' {SUPABASE_URL}/auth/v1/; font-src 'self' data:; object-src 'none'; "
    "base-uri 'self'; form-action 'none'; frame-ancestors 'none'"
)
def isolated_project_cloud():
    url = isolated_auth_url()
    if not url:
        return False
    key = os.getenv("VERTICE_TEST_SUPABASE_PUBLIC_KEY", "")
    if re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", key):
        return True
    if url == STAGING_SUPABASE_URL:
        return False
    parts = key.split(".")
    if len(parts) != 3:
        return False
    try:
        claims = loads(urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
        return isinstance(claims, dict) and claims.get("role") == "anon"
    except (ValueError, Base64Error):
        return False


HEADERS = {
    "Content-Security-Policy": POLICY,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
}
app = FastAPI(title="VÉRTICE — ensayo editorial aislado", docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(ResourceLimits)

app.include_router(class_registration_router)

@app.get("/health")
def health():
    return {
        "status": "ok", "mode": "editorial-review-local",
        "candidate": os.getenv("RENDER_GIT_COMMIT") or None,
        "cloud": isolated_project_cloud(), "generative_ai": configured(), "auth": "password-and-email-links" if isolated_project_cloud() else "existing-account-only",
        "metered_document_search": False,
    }

@app.get("/assistant/status")
def status():
    return assistant_status()

@app.get("/", response_class=HTMLResponse)
def index():
    html = SOURCE
    html = html.replace("</head>", """<style>#signupBtn,#loginBtn,#setPasswordBtn,#syncBtn,.auth-divider,#projectManager{display:none!important}</style>
<script>window.FC_DOCUMENT_API_URL=location.origin;window.FC_LOCAL_PROJECTS=true;</script><script src="h01-projects.js"></script></head>""", 1)
    html = html.replace('<body class="guided-mode workspace-preview">',
        '<body class="guided-mode workspace-preview"><div role="status" style="padding:12px 16px;background:#183d35;color:white;text-align:center;font:600 15px system-ui">VÉRTICE · Entorno de prueba · Datos de ejemplo · Guardado local independiente · Acceso a IA con cuenta existente</div>', 1)
    headers = HEADERS
    if isolated_project_cloud():
        html = html.replace("</head>", '<script>window.FC_ISOLATED_PROJECT_CLOUD=true;</script></head>', 1)
        url = isolated_auth_url()
        if url != STAGING_SUPABASE_URL:
            html = html.replace("</head>", '<script>window.FC_ISOLATED_LEGACY_PROJECTS=true;</script></head>', 1)
        headers = {**HEADERS, "Content-Security-Policy": POLICY.replace(SUPABASE_URL + "/auth/v1/", url)}
        html = replace_once(html, '<button id="loginBtn">', '<a href="/acceso">Recuperar contraseña</a><button id="loginBtn">')
        html = html.replace("Guardado local independiente · Acceso a IA con cuenta existente",
                            "Guardado local y sincronización con cuenta de Staging")
    return HTMLResponse(html, headers=headers)

def account_page_headers():
    if not isolated_project_cloud():
        raise HTTPException(404, "Acceso de Staging no configurado.")
    return {
        **HEADERS,
        "Content-Security-Policy": (
            "default-src 'none'; script-src 'self'; style-src 'self'; "
            f"connect-src {isolated_auth_url()}/auth/v1/; "
            "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
        ),
    }


@app.get("/acceso", response_class=HTMLResponse)
def account_page():
    headers = account_page_headers()
    return HTMLResponse((ROOT / "staging-account.html").read_text(encoding="utf-8"), headers=headers)


@app.get("/acceso.js")
def account_script():
    headers = account_page_headers()
    configuration = dumps({
        "origin": isolated_auth_url(),
        "key": os.environ["VERTICE_TEST_SUPABASE_PUBLIC_KEY"],
    })
    script = (ROOT / "staging-account.js").read_text(encoding="utf-8")
    return Response("const authConfig = " + configuration + ";\n" + script,
                    media_type="text/javascript", headers=headers)


app.add_api_route("/documents/docx", document_docx, methods=["POST"])
app.add_api_route("/documents/pdf", document_pdf, methods=["POST"])
app.add_api_route("/vester/calculate", vester_calculate, methods=["POST"])
app.add_api_route("/territory/resolve", territorial_identity, methods=["POST"])
app.add_api_route("/assistant/knowledge", assistant_knowledge, methods=["POST"])
app.add_api_route("/assistant/s02", assistant_s02, methods=["POST"])
app.add_api_route("/assistant/s02/verify-excerpt", assistant_s02_verify_excerpt, methods=["POST"])

# Staging has no verified provider budget or durable credit ledger.
@app.post("/assistant/section/review")
async def staging_section_review(payload: SectionReviewRequest, authorization: str = Header(default="")) -> dict:
    return await review_section(payload, authorization, allow_metered=False)


@app.post("/assistant/s02/research")
async def staging_research(payload: ResearchRequest, authorization: str = Header(default="")) -> dict:
    return await research(payload, authorization, allow_metered=False)


@app.post("/assistant/s02/guide")
async def staging_guide(payload: GuidedRequest, authorization: str = Header(default="")) -> dict:
    return await guide(payload, authorization, allow_metered=False)



# S09: bounded batch, using the existing authentication and model budget.
import json
import httpx
from pydantic import BaseModel, Field
from typing import Literal
from assistant_pilot import verified_user, reserve, groq_key, GROQ_ENDPOINT
from model_usage import MODEL_BUDGET
from prompt_boundary import BOUNDARY, data_message, safe_model_content, contains_directive

class ObjectiveNode(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    text: str = Field(min_length=1, max_length=600)
    zone: Literal["central","direct_cause","indirect_cause","direct_effect","indirect_effect"]
    parentId: str | None = Field(default=None, max_length=100)

class ObjectiveBatch(BaseModel):
    nodes: list[ObjectiveNode] = Field(min_length=2,max_length=30)
    pending: list[str] = Field(min_length=1,max_length=30)
    context: str = Field(default="",max_length=1000)

def validate_objective_batch(req):
    ids = {n.id for n in req.nodes}
    if len(ids)!=len(req.nodes) or len(set(req.pending))!=len(req.pending) or not set(req.pending)<=ids:
        raise HTTPException(422,"Identificadores inconsistentes.")
    if sum(n.zone=="central" for n in req.nodes)!=1 or not any(n.zone=="direct_cause" for n in req.nodes):
        raise HTTPException(422,"Revisa el árbol de problemas.")
    if any(n.parentId and n.parentId not in ids for n in req.nodes):
        raise HTTPException(422,"Relación del árbol incompleta.")
    if contains_directive(req.context) or any(contains_directive(n.text) or contains_directive(n.id) for n in req.nodes):
        raise HTTPException(422,"Revisa las instrucciones incrustadas en el texto.")

def parse_objective_batch(raw, req):
    items=json.loads(raw)["items"]
    if not isinstance(items,list) or len(items)!=len(req.pending):
        raise ValueError("Incomplete batch")
    sources={n.id:n for n in req.nodes}
    seen=set()
    out=[]
    for item in items:
        id=item["id"]
        text=item["text"]
        if id not in req.pending or id in seen or not isinstance(text,str):
            raise ValueError("Invalid identity")
        text=text.strip()
        if not text or len(text)>400 or contains_directive(text) or re.search(r"\[POR|https?://|\*\*|[\r\n]",text,re.I):
            raise ValueError("Invalid proposal")
        if not set(re.findall(r"\d+",text))<=set(re.findall(r"\d+",sources[id].text)):
            raise ValueError("New numeric claim")
        if sources[id].zone in ("central","direct_cause") and not re.match(r"^[A-Za-zÁÉÍÓÚÑáéíóúñ]+(?:ar|er|ir)\b",text,re.I):
            raise ValueError("Expected infinitive")
        seen.add(id)
        out.append({"id":id,"text":text})
    return out

@app.post("/assistant/s09/objectives")
async def staging_objectives(req: ObjectiveBatch, authorization: str=Header(default="")):
    user_id=await verified_user(authorization)
    validate_objective_batch(req)
    if not configured():
        raise HTTPException(503,"IA no disponible. Conserva tus objetivos.")
    if not reserve(user_id):
        raise HTTPException(429,"Cuota temporal agotada.")
    model=os.getenv("GROQ_MODEL","openai/gpt-oss-120b")
    system=("Transforma conjuntamente el árbol de problemas en propuestas de objetivos culturales en español. "
            "Respeta id y zona: central objetivo general en infinitivo; causa directa objetivo específico en infinitivo; causa indirecta medio; efectos fines esperados. "
            "Usa parentId como contexto sin reordenar relaciones ni inferir causalidad nueva. Conserva significado, alcance y población. "
            "No inventes datos, metas, lugares, actividades ni compromisos. Una frase breve por elemento. "
            'Responde JSON válido con la forma {"items":[{"id":"identificador","text":"propuesta"}]} solo para los identificadores pending.'+BOUNDARY)
    payload={"model":model,"temperature":0.1,"max_completion_tokens":3000,
             "response_format":{"type":"json_object"},
             "messages":[{"role":"system","content":system},{"role":"user","content":data_message(nodes=[n.model_dump() for n in req.nodes],pending=req.pending,context=req.context)}]}
    if model.startswith("openai/gpt-oss-"):
        payload.update(reasoning_effort="low",include_reasoning=False)
    if not MODEL_BUDGET.reserve("section_draft",payload):
        raise HTTPException(429,"Capacidad temporal agotada.")
    try:
        async with httpx.AsyncClient(timeout=25,follow_redirects=False) as client:
            response=await client.post(GROQ_ENDPOINT,headers={"Authorization":"Bearer "+groq_key()},json=payload)
        if response.status_code==429:
            raise HTTPException(429,"Cuota del modelo agotada.")
        response.raise_for_status()
        data=response.json()
        MODEL_BUDGET.observe("section_draft",data)
        raw=safe_model_content(data["choices"][0]["message"],credential=groq_key())
        return {"items":parse_objective_batch(raw,req),"requires_approval":True,"origin":"MODEL_PROPOSAL_UNVERIFIED"}
    except (httpx.HTTPError,ValueError,KeyError,IndexError,TypeError) as exc:
        import logging
        status = exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None
        logging.getLogger("uvicorn.error").warning("s09_generation_failure type=%s provider_status=%s", type(exc).__name__, status)
        raise HTTPException(502,"No se obtuvo una propuesta utilizable. Conserva tus avances.") from None



class ActivityContextRequest(BaseModel):
    objective: str = Field(min_length=1,max_length=600)
    result: str = Field(min_length=1,max_length=600)
    idea: str = Field(default="",max_length=800)
    existing: list[str] = Field(default_factory=list,max_length=12)

@app.post("/assistant/s11/activity")
async def staging_activity(req: ActivityContextRequest, authorization: str=Header(default="")):
    user_id=await verified_user(authorization)
    inputs=[req.objective,req.result,req.idea,*req.existing]
    if any(len(v)>800 or contains_directive(v) for v in inputs):
        raise HTTPException(422,"Revisa los datos de la actividad.")
    if not configured() or not reserve(user_id):
        raise HTTPException(429,"Asistencia generativa no disponible temporalmente. Usa la orientación local.")
    model=os.getenv("GROQ_MODEL","openai/gpt-oss-120b")
    system=("Eres un asistente pedagógico de formulación cultural. Un objetivo específico expresa un propósito; una actividad es una acción concreta que genera un bien o servicio para contribuir a ese propósito (DNP MGA 2023; CEPAL 2005). Propón UNA acción concreta en infinitivo directamente vinculada al objetivo específico registrado. El resultado es complementario; ignóralo si está pendiente o por verificar. No confundas el objetivo con la actividad ni propongas acciones ajenas a su alcance. "
            "Si existe una idea del participante, conserva su intención. Evita duplicar actividades existentes. "
            "No inventes cantidades, instituciones, poblaciones, fechas, recursos ni compromisos. "
            "Explica en lenguaje cotidiano por qué podría contribuir al objetivo específico; es una propuesta, no evidencia ni causalidad demostrada. "
            "Incluye una pregunta breve sobre una decisión pendiente, o una cadena vacía si ninguna es necesaria. "
            'Devuelve exclusivamente JSON con las claves activity, explanation y question, todas cadenas.'+BOUNDARY)
    payload={"model":model,"temperature":0.1,"max_completion_tokens":1000,"response_format":{"type":"json_object"},
             "messages":[{"role":"system","content":system},{"role":"user","content":data_message(**req.model_dump())}]}
    if model.startswith("openai/gpt-oss-"):
        payload.update(reasoning_effort="low",include_reasoning=False)
    if not MODEL_BUDGET.reserve("section_draft",payload):
        raise HTTPException(429,"Capacidad temporal agotada.")
    try:
        async with httpx.AsyncClient(timeout=25,follow_redirects=False) as client:
            response=await client.post(GROQ_ENDPOINT,headers={"Authorization":"Bearer "+groq_key()},json=payload)
        if response.status_code==429:
            raise HTTPException(429,"Cuota del modelo agotada.")
        response.raise_for_status()
        data=response.json()
        MODEL_BUDGET.observe("section_draft",data)
        raw=safe_model_content(data["choices"][0]["message"],credential=groq_key())
        obj=json.loads(raw)
        values={k:obj[k].strip() for k in ("activity","explanation","question") if isinstance(obj[k],str)}
        if len(values)!=3 or not values["activity"] or not values["explanation"] or any(len(v)>450 or contains_directive(v) or re.search(r"https?://|[\r\n]",v,re.I) for v in values.values()):
            raise ValueError("Invalid activity")
        if not re.match(r"^[A-Za-zÁÉÍÓÚÑáéíóúñ]+(?:ar|er|ir)\b",values["activity"],re.I):
            raise ValueError("Expected infinitive")
        if not set(re.findall(r"\d+"," ".join(values.values())))<=set(re.findall(r"\d+"," ".join(inputs))):
            raise ValueError("New numeric claim")
        return {**values,"requires_approval":True,"origin":"MODEL_PROPOSAL_UNVERIFIED"}
    except (httpx.HTTPError,ValueError,KeyError,IndexError,TypeError):
        raise HTTPException(502,"No se obtuvo una propuesta utilizable. Conserva tu actividad.") from None


class IndicatorContextRequest(BaseModel):
    source: str = Field(min_length=1,max_length=600)
    level: str = Field(min_length=1,max_length=80)
    family: str = Field(default='',max_length=80)
    objective: str = Field(default='',max_length=600)
    result: str = Field(default='',max_length=600)
    activity: str = Field(default='',max_length=600)

@app.post("/assistant/s12/indicator")
async def staging_indicator(req: IndicatorContextRequest, authorization: str=Header(default="")):
    user_id=await verified_user(authorization)
    inputs=[req.source,req.level,req.family,req.objective,req.result,req.activity]
    if any(len(v)>800 or contains_directive(v) for v in inputs):
        raise HTTPException(422,"Revisa los datos de la actividad.")
    if not configured() or not reserve(user_id):
        raise HTTPException(429,"Asistencia generativa no disponible temporalmente. Usa la orientación local.")
    model=os.getenv("GROQ_MODEL","openai/gpt-oss-120b")
    system=("Formula un indicador específico y medible para el elemento cultural dado. Distingue actividad, producto y resultado. Usa el objetivo, resultado y actividad aportados como contexto subordinado al elemento que se mide; si faltan o discrepan, conserva la incertidumbre y evita inferir vínculos. Propón una unidad coherente y un posible medio de verificación, sin afirmar que existe. No inventes metas, cifras, línea base, fechas ni hechos. Devuelve exclusivamente JSON con las claves indicator, unit, verification, todas cadenas."+BOUNDARY)
    payload={"model":model,"temperature":0.1,"max_completion_tokens":1000,"response_format":{"type":"json_object"},
             "messages":[{"role":"system","content":system},{"role":"user","content":data_message(**req.model_dump())}]}
    if model.startswith("openai/gpt-oss-"):
        payload.update(reasoning_effort="low",include_reasoning=False)
    if not MODEL_BUDGET.reserve("section_draft",payload):
        raise HTTPException(429,"Capacidad temporal agotada.")
    try:
        async with httpx.AsyncClient(timeout=25,follow_redirects=False) as client:
            response=await client.post(GROQ_ENDPOINT,headers={"Authorization":"Bearer "+groq_key()},json=payload)
        if response.status_code==429:
            raise HTTPException(429,"Cuota del modelo agotada.")
        response.raise_for_status()
        data=response.json()
        MODEL_BUDGET.observe("section_draft",data)
        raw=safe_model_content(data["choices"][0]["message"],credential=groq_key())
        obj=json.loads(raw)
        values={k:obj[k].strip() for k in ("indicator","unit","verification") if isinstance(obj[k],str)}
        if len(values)!=3 or any(not v or len(v)>450 or contains_directive(v) or re.search(r"https?://|[\r\n]",v,re.I) for v in values.values()):
            raise ValueError("Invalid indicator")
        if not set(re.findall(r"\d+"," ".join(values.values())))<=set(re.findall(r"\d+"," ".join(inputs))):
            raise ValueError("New numeric claim")
        return {**values,"requires_approval":True,"origin":"MODEL_PROPOSAL_UNVERIFIED"}
    except (httpx.HTTPError,ValueError,KeyError,IndexError,TypeError):
        raise HTTPException(502,"No se obtuvo una propuesta utilizable. Conserva tu actividad.") from None


class ResultContextRequest(BaseModel):
    objective: str = Field(min_length=1,max_length=600)
    activities: str = Field(default="",max_length=2400)

@app.post("/assistant/s11/result")
async def staging_result(req: ResultContextRequest, authorization: str=Header(default="")):
    user_id=await verified_user(authorization)
    inputs=[req.objective,req.activities]
    if any(len(v)>2400 or contains_directive(v) for v in inputs):
        raise HTTPException(422,"Revisa los datos de la actividad.")
    if not configured() or not reserve(user_id):
        raise HTTPException(429,"Asistencia generativa no disponible temporalmente. Usa la orientación local.")
    model=os.getenv("GROQ_MODEL","openai/gpt-oss-120b")
    system=("Formula un resultado esperado verificable, como producto o cambio alcanzable, coherente con el objetivo y las actividades aportadas. No inventes cifras, fechas, compromisos ni hechos. Devuelve exclusivamente JSON con la clave result, cadena breve."+BOUNDARY)
    payload={"model":model,"temperature":0.1,"max_completion_tokens":1000,"response_format":{"type":"json_object"},
             "messages":[{"role":"system","content":system},{"role":"user","content":data_message(**req.model_dump())}]}
    if model.startswith("openai/gpt-oss-"):
        payload.update(reasoning_effort="low",include_reasoning=False)
    if not MODEL_BUDGET.reserve("section_draft",payload):
        raise HTTPException(429,"Capacidad temporal agotada.")
    try:
        async with httpx.AsyncClient(timeout=25,follow_redirects=False) as client:
            response=await client.post(GROQ_ENDPOINT,headers={"Authorization":"Bearer "+groq_key()},json=payload)
        if response.status_code==429:
            raise HTTPException(429,"Cuota del modelo agotada.")
        response.raise_for_status()
        data=response.json()
        MODEL_BUDGET.observe("section_draft",data)
        raw=safe_model_content(data["choices"][0]["message"],credential=groq_key())
        obj=json.loads(raw)
        values={k:obj[k].strip() for k in ("result",) if isinstance(obj[k],str)}
        if len(values)!=1 or any(not v or len(v)>450 or contains_directive(v) or re.search(r"https?://|[\r\n]",v,re.I) for v in values.values()):
            raise ValueError("Invalid result")
        if not set(re.findall(r"\d+"," ".join(values.values())))<=set(re.findall(r"\d+"," ".join(inputs))):
            raise ValueError("New numeric claim")
        return {**values,"requires_approval":True,"origin":"MODEL_PROPOSAL_UNVERIFIED"}
    except (httpx.HTTPError,ValueError,KeyError,IndexError,TypeError):
        raise HTTPException(502,"No se obtuvo una propuesta utilizable. Conserva tu resultado.") from None


@app.get("/{asset}")
def asset(asset: str):
    if asset not in ASSETS and asset != "h01-projects.js":
        raise HTTPException(404, "Recurso no disponible en esta prueba")
    target = ROOT / asset
    if not target.is_file():
        raise HTTPException(404, "Recurso ausente")
    content = target.read_text(encoding="utf-8").replace(PRODUCTION_API, "")
    if asset == "app.js":
        content = auth_only_app(content)
        if isolated_project_cloud():
            content = content.replace(SUPABASE_URL, isolated_auth_url())
            content, replaced = re.subn(r"(?m)^const SUPABASE_KEY=[^;]+;",
                             lambda _: "const SUPABASE_KEY=" + dumps(os.environ["VERTICE_TEST_SUPABASE_PUBLIC_KEY"]) + ";",
                             content, count=1)
            if replaced != 1 or SUPABASE_URL in content:
                raise RuntimeError("Missing isolated Supabase origin")
    elif asset == "evidence.js":
        content = local_evidence(content)
    elif asset == "deliverables.js":
        # Ignore stored/query-string API destinations in the isolated review.
        content = content.replace("function documentApiBase(){", "function documentApiBase(){return location.origin;")
    return Response(content, media_type="text/javascript" if asset.endswith(".js") else "text/css", headers=HEADERS)
