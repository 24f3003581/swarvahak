from __future__ import annotations

import asyncio
import json
import secrets
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .audio_bridge import HFPGeminiAudioBridge
from .config import HFPConfig
from .ofono_controller import HFPController, OfonoHFPController, SimulatorHFPController


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_app(config: HFPConfig | None = None) -> FastAPI:
    cfg = config or HFPConfig.from_env()
    cfg.data_dir.mkdir(parents=True, exist_ok=True)
    store_file = cfg.data_dir / "hfp_store.json"

    state: dict[str, Any] = {"tasks": [], "calls": [], "away": {"enabled": False}}
    if store_file.exists():
        try:
            state.update(json.loads(store_file.read_text(encoding="utf-8")))
        except Exception:
            pass

    def save() -> None:
        tmp = store_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(state, indent=2), encoding="utf-8")
        tmp.replace(store_file)

    controller: HFPController = (
        OfonoHFPController(cfg.bluetooth_phone_mac)
        if cfg.backend == "ofono"
        else SimulatorHFPController()
    )
    active_bridges: dict[str, HFPGeminiAudioBridge] = {}

    async def start_hfp_call(body: dict[str, Any], recipient: dict[str, Any]) -> dict[str, Any]:
        call_id = str(uuid.uuid4())
        call_path = await controller.dial(str(recipient.get("phone") or ""))
        call = {
            "id": call_id,
            "providerCallId": call_path,
            "ownerName": str(body.get("ownerName") or cfg.owner_name),
            "recipientName": str(recipient.get("name") or "Contact"),
            "recipientPhone": str(recipient.get("phone") or ""),
            "languageCode": str(body.get("languageCode") or "en-IN"),
            "script": str(body.get("script") or ""),
            "instruction": str(body.get("instruction") or body.get("script") or ""),
            "status": "live",
            "transcript": [],
            "startedAt": utc_now(),
        }
        state["calls"].insert(0, call)
        save()

        async def _run() -> None:
            bridge = HFPGeminiAudioBridge(cfg)
            active_bridges[call_id] = bridge

            async def on_tr(speaker: str, text: str) -> None:
                call["transcript"].append({"speaker": speaker, "text": text, "timestamp": utc_now()})
                save()

            summary = await bridge.run(
                owner_name=call["ownerName"],
                recipient_name=call["recipientName"],
                language_code=call["languageCode"],
                script=call["script"],
                instruction=call["instruction"],
                on_transcript=on_tr,
            )
            call["status"] = "completed"
            call["endedAt"] = utc_now()
            call["summary"] = summary
            save()
            active_bridges.pop(call_id, None)

        asyncio.create_task(_run())
        return call

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        yield
        for b in list(active_bridges.values()):
            b.stop()

    app = FastAPI(title="Mitra Personal Bluetooth HFP Bridge", lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

    def auth(authorization: str | None = Header(default=None)) -> None:
        if not cfg.relay_api_key:
            return
        tok = authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else ""
        if not tok or not secrets.compare_digest(tok, cfg.relay_api_key):
            raise HTTPException(status_code=401, detail="Unauthorized")

    @app.get("/api/health")
    async def health() -> dict[str, Any]:
        st = await controller.status()
        return {
            "ok": st.connected,
            "telephonyProvider": f"bluetooth_hfp_{st.backend}",
            "whatsappState": "disconnected",
            "whatsappPhone": None,
            "hasGeminiKey": bool(cfg.gemini_api_key),
            "uptimeSeconds": None,
        }

    @app.get("/api/hfp/status", dependencies=[Depends(auth)])
    async def hfp_status() -> dict[str, Any]:
        st = await controller.status()
        return st.__dict__

    @app.post("/api/tasks", status_code=201, dependencies=[Depends(auth)])
    async def create_task(body: dict[str, Any]) -> dict[str, Any]:
        task = {
            "id": str(uuid.uuid4()),
            "title": str(body.get("title") or "HFP Scheduled Call"),
            "script": str(body.get("script") or ""),
            "instruction": str(body.get("instruction") or ""),
            "recipients": list(body.get("recipients") or []),
            "languageCode": str(body.get("languageCode") or "en-IN"),
            "scheduledFor": str(body.get("scheduledFor") or utc_now()),
            "status": "scheduled",
        }
        state["tasks"].insert(0, task)
        save()
        return task

    @app.get("/api/tasks", dependencies=[Depends(auth)])
    async def list_tasks() -> dict[str, Any]:
        return {"tasks": state["tasks"]}

    @app.post("/api/calls/start", status_code=201, dependencies=[Depends(auth)])
    async def start_call(body: dict[str, Any]) -> dict[str, Any]:
        return await start_hfp_call(body, {
            "name": str(body.get("recipientName") or "Contact"),
            "phone": str(body.get("recipientPhone") or ""),
        })

    @app.post("/api/calls/{call_id}/whisper", dependencies=[Depends(auth)])
    async def whisper(call_id: str, body: dict[str, Any]) -> dict[str, Any]:
        call = next((c for c in state["calls"] if c["id"] == call_id), None)
        if not call:
            raise HTTPException(status_code=404, detail="Call not found")
        note = str(body.get("instruction") or "").strip()
        call["transcript"].append({"speaker": "whisper", "text": note, "timestamp": utc_now()})
        save()
        bridge = active_bridges.get(call_id)
        injected = await bridge.inject_whisper(call["ownerName"], note) if bridge else False
        return {"ok": True, "injectedLive": injected}

    @app.post("/api/calls/{call_id}/end", dependencies=[Depends(auth)])
    async def end_call(call_id: str) -> dict[str, Any]:
        if call_id in active_bridges:
            active_bridges[call_id].stop()
        await controller.hangup_all()
        call = next((c for c in state["calls"] if c["id"] == call_id), None)
        if call:
            call["status"] = "completed"
            call["endedAt"] = utc_now()
            save()
            return call
        return {"ok": True}

    @app.get("/api/whatsapp/status", dependencies=[Depends(auth)])
    async def wa_status() -> dict[str, Any]:
        return {"state": "disconnected", "qr": None, "phone": None, "lastError": "Pair cloud-relay for QR WhatsApp."}

    @app.put("/api/whatsapp/away", dependencies=[Depends(auth)])
    async def wa_away(body: dict[str, Any]) -> dict[str, Any]:
        state["away"].update(body)
        save()
        return state["away"]

    return app


if __name__ == "__main__":
    import uvicorn

    cfg = HFPConfig.from_env()
    print(f"Mitra Bluetooth HFP Bridge starting on http://{cfg.host}:{cfg.port} (backend={cfg.backend})")
    uvicorn.run(create_app(cfg), host=cfg.host, port=cfg.port)
