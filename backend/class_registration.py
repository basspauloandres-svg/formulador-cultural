"""Enrollment interest form for the isolated VÉRTICE classroom."""
import os
import re
from urllib.parse import parse_qs

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse

from assistant_pilot import STAGING_SUPABASE_URL, isolated_auth_url

router = APIRouter()
PATH = "/registro-diplomado"
EMAIL = r"[^\s@]+@[^\s@]+\.[^\s@]+"
HEADERS = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
}


def registration_config():
    secret = os.getenv("VERTICE_REGISTRATION_SECRET", "")
    key = os.getenv("VERTICE_TEST_SUPABASE_PUBLIC_KEY", "")
    if isolated_auth_url() == STAGING_SUPABASE_URL and re.fullmatch(r"[a-f0-9]{64}", secret) and key.startswith("sb_publishable_"):
        return secret, key
    return None


def render_form(message="", status=200, submitted=False):
    feedback = f'<p class="feedback" role="status">{message}</p>' if message else ""
    form = "" if submitted else f"""
<form method="post" action="{PATH}">
<label for="name">Nombre completo</label>
<input id="name" name="name" required minlength="2" maxlength="120" autocomplete="name">
<label for="email">Correo electrónico</label>
<input id="email" name="email" type="email" required maxlength="254" autocomplete="email" autocapitalize="none">
<div hidden><label for="website">Sitio web</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div>
<p class="note">Usaremos tus datos para preparar tu acceso a VÉRTICE en el diplomado.</p>
<button type="submit">Enviar mis datos</button>
</form>"""
    return HTMLResponse(f"""<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Registro de acceso a VÉRTICE — Diplomado en Gestión Cultural</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;padding:clamp(16px,5vw,60px);background:#eff6f1;color:#173a31;font:16px/1.5 system-ui}}
main{{max-width:550px;margin:0 auto;padding:clamp(24px,6vw,48px);background:white;border:1px solid #cadbd1;border-radius:18px}}
h1{{font-size:clamp(30px,7vw,43px);line-height:1.08;margin:0 0 14px;letter-spacing:-.035em}}
.subtitle{{margin:0 0 28px;color:#395549}}label{{display:block;font-weight:650;margin:16px 0 6px}}
input{{display:block;width:100%;min-height:48px;padding:10px 12px;border:1px solid #7d998b;border-radius:8px;font:inherit}}
button{{width:100%;min-height:48px;border:0;border-radius:8px;background:#176445;color:white;font:650 16px system-ui;cursor:pointer}}
.note{{font-size:14px;color:#395549}}.feedback{{background:#e9f4ec;padding:12px;border-radius:8px}}
:focus-visible{{outline:3px solid #a05e00;outline-offset:3px}}
</style>
<main><h1>Registro de acceso a VÉRTICE</h1><p class="subtitle">Diplomado en Gestión Cultural</p>{feedback}{form}</main>
</html>""", status_code=status, headers=HEADERS)


@router.get(PATH)
async def form_page():
    if not registration_config():
        return render_form("El formulario aún no está habilitado.", 503, submitted=True)
    return render_form()


@router.post(PATH)
async def send_response(request: Request):
    config = registration_config()
    if not config:
        return render_form("El formulario aún no está habilitado.", 503, submitted=True)
    content_type = request.headers.get("content-type", "").split(";")[0]
    if content_type != "application/x-www-form-urlencoded":
        return render_form("Abre el formulario para volver a enviarlo.", 415)
    try:
        data = parse_qs((await request.body()).decode(), max_num_fields=6)
    except (UnicodeError, ValueError):
        return render_form("Revisa el nombre y el correo.", 400)
    name = " ".join(data.get("name", [""])[0].split())
    email = data.get("email", [""])[0].strip().lower()
    if not 2 <= len(name) <= 120 or len(email) > 254 or not re.fullmatch(EMAIL, email):
        return render_form("Escribe tu nombre completo y un correo válido.", 400)
    if not data.get("website"):
        secret, key = config
        try:
            async with httpx.AsyncClient(timeout=9, follow_redirects=False) as client:
                response = await client.post(
                    STAGING_SUPABASE_URL + "/rest/v1/rpc/register_vertice_class",
                    headers={"apikey": key},
                    json={"registration_secret": secret, "full_name": name, "email_address": email},
                )
                response.raise_for_status()
        except httpx.HTTPError:
            return render_form("No pudimos guardar tus datos. Intenta nuevamente.", 503)
    return render_form("Recibimos tus datos. El equipo del diplomado te indicará cuándo podrás activar tu cuenta.", submitted=True)
