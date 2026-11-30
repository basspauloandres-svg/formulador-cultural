"""Verify snapshot persistence through Auth and REST on disposable Supabase."""
from concurrent.futures import ThreadPoolExecutor
import json
from time import monotonic
from uuid import uuid4

import httpx
from s01_isolation import check, deny, req, signup

TABLE = "staging_project_snapshots"


def main():
    with httpx.Client(timeout=15, trust_env=False) as client:
        owner_a, a = signup(client)
        owner_b, b = signup(client)
        check(owner_a != owner_b, "identidades distintas")
        payloads = [
            {"id": str(uuid4()), "title": name, "revision": str(uuid4()), "records": {
                "formulador-cultural-prototipo-v1": json.dumps({
                    f"S{n:02d}": {"synthetic": n} for n in range(1, 17)
                }),
                "fc_active": "S13",
                "vt-staging-evidence-v1": json.dumps([{"id": "QA-EVIDENCE", "verified": False}]),
            }}
            for name in ("Tumaco sintético", "Ensayo sintético")
        ]
        for item in payloads:
            response = req(client, a, "POST", TABLE, data=item)
            check(response.status_code == 201, "crear proyecto con ID original")
        with httpx.Client(timeout=15, trust_env=False) as second_device:
            visible = req(second_device, a, "GET", TABLE)
            check(visible.status_code == 200, "recuperación desde cliente HTTP independiente")
            by_id = {row["id"]: row["records"] for row in visible.json()}
            check(by_id == {item["id"]: item["records"] for item in payloads},
                  "integridad de las 16 secciones, evidencia y última sección")
        first = payloads[0]
        filters = {"id": "eq." + first["id"], "revision": "eq." + first["revision"]}
        change = {"revision": str(uuid4()), "title": "Tumaco sintético actualizado"}
        deny(req(client, b, "GET", TABLE, {"id": filters["id"]}), "lectura cruzada rechazada")
        deny(req(client, b, "PATCH", TABLE, filters, change), "escritura cruzada rechazada")
        forged = {**first, "id": str(uuid4()), "user_id": owner_a}
        deny(req(client, b, "POST", TABLE, data=forged), "suplantación rechazada")
        changed = req(client, a, "PATCH", TABLE, filters, change)
        check(changed.status_code == 200 and len(changed.json()) == 1, "escritura con revisión vigente")
        outdated = req(client, a, "PATCH", TABLE, filters, change)
        check(outdated.status_code == 200 and outdated.json() == [], "versión anterior sin sobreescritura")
        def read_cloud(_):
            start = monotonic()
            result = req(client, a, "GET", TABLE, {"select": "id,revision"})
            return result.status_code, (monotonic()-start)*1000
        with ThreadPoolExecutor(max_workers=45) as executor:
            burst = list(executor.map(read_cloud, range(45)))
        check(all(code == 200 for code, _ in burst), "ráfaga de 45 lecturas autenticadas locales")
        timings = sorted(ms for _, ms in burst)
        print(f"45 lecturas en Supabase efímero, ms p50={timings[22]:.1f} p95={timings[42]:.1f}")


if __name__ == "__main__":
    main()
