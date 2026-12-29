from __future__ import annotations

import asyncio
import json
import secrets
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse

from .audio_devices import preflight_report
from .config import BridgeConfig
from .voice_agent import ContinuityVoiceAgent


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class BridgeStore:
    def __init__(self, data_dir: Path) -> None:
        data_dir.mkdir(parents=True, exist_ok=True)
        self.path = data_dir / "bridge_store.json"
        self.tasks: list[dict[str, Any]] = []
        self.calls: list[dict[str, Any]] = []
        self.whatsapp_logs: list[dict[str, Any]] = []
        self.away: dict[str, Any] = {
            "enabled": False,
            "customStatus": "I am currently away in a meeting.",
            "defaultLanguageCode": "en-IN",
            "discloseAI": True,
            "replyToGroups": False,
            "allowedNumbers": [],
            "blockedNumbers": [],
        }
        self._load()

    def _load(self) -> None:
        if self.path.exists():
            try:
                raw = json.loads(self.path.read_text(encoding="utf-8"))
                self.tasks = list(raw.get("tasks", []))
                self.calls = list(raw.get("calls", []))
                self.whatsapp_logs = list(raw.get("whatsappLogs", []))
                self.away.update(raw.get("away", {}))
            except Exception:
                pass

    def save(self) -> None:
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(
            json.dumps(
                {
                    "tasks": self.tasks,
                    "calls": self.calls,
                    "whatsappLogs": self.whatsapp_logs,
                    "away": self.away,
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        tmp.replace(self.path)

    def get_call(self, call_id: str) -> dict[str, Any] | None:
        return next((c for c in self.calls if c["id"] == call_id), None)

    def due_tasks(self, now: datetime | None = None) -> list[dict[str, Any]]:
        ref = now or datetime.now(timezone.utc)
        out: list[dict[str, Any]] = []
        for t in self.tasks:
            if t.get("status") != "scheduled":
                continue
            raw_dt = str(t.get("scheduledFor", "")).replace("Z", "+00:00")
            try:
                dt = datetime.fromisoformat(raw_dt)
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                if dt <= ref:
                    out.append(t)
            except ValueError:
                continue
        return out


def create_app(config: BridgeConfig | None = None) -> FastAPI:
    cfg = config or BridgeConfig.from_env()
    store = BridgeStore(cfg.data_dir)
    monitors: set[WebSocket] = set()
    scheduler_task: asyncio.Task | None = None

    async def broadcast(event_type: str, payload: Any) -> None:
        if not monitors:
            return
        msg = json.dumps({"type": event_type, "payload": payload, "timestamp": utc_now_iso()})
        stale: list[WebSocket] = []
        for ws in list(monitors):
            try:
                await ws.send_text(msg)
            except Exception:
                stale.append(ws)
        for ws in stale:
            monitors.discard(ws)

    async def append_transcript(call_id: str, speaker: str, text: str) -> None:
        call = store.get_call(call_id)
        if not call:
            return
        entry = {"speaker": speaker, "text": text, "timestamp": utc_now_iso()}
        call["transcript"].append(entry)
        store.save()
        await broadcast("transcript", {"callId": call_id, "entry": entry})

    agent = ContinuityVoiceAgent(cfg, append_transcript)

    async def launch_call_task(body: dict[str, Any], recipient: dict[str, Any], task_id: str | None = None) -> dict[str, Any]:
        call_id = str(uuid.uuid4())
        call = {
            "id": call_id,
            "taskId": task_id,
            "ownerName": str(body.get("ownerName") or cfg.owner_name),
            "recipientName": str(recipient.get("name") or recipient.get("phone") or "Contact"),
            "recipientPhone": str(recipient.get("phone") or ""),
            "languageCode": str(body.get("languageCode") or "en-IN"),
            "script": str(body.get("script") or ""),
            "instruction": str(body.get("instruction") or body.get("script") or ""),
            "status": "live",
            "transcript": [],
            "startedAt": utc_now_iso(),
            "endedAt": None,
            "summary": None,
        }
        store.calls.insert(0, call)
        store.save()
        await broadcast("call_update", call)

        async def _runner() -> None:
            summary = await agent.run_call(
                call_id=call_id,
                owner_name=call["ownerName"],
                recipient_name=call["recipientName"],
                recipient_phone=call["recipientPhone"],
                language_code=call["languageCode"],
                script=call["script"],
                instruction=call["instruction"],
            )
            call["status"] = "completed"
            call["endedAt"] = utc_now_iso()
            call["summary"] = summary
            store.save()
            await broadcast("call_update", call)

        asyncio.create_task(_runner())
        return call

    async def run_due_tasks() -> int:
        due = store.due_tasks()
        processed = 0
        for t in due:
            t["status"] = "in_progress"
            store.save()
            try:
                for rec in t.get("recipients") or []:
                    if t.get("channel") == "whatsapp" and cfg.whatsapp_relay_url:
                        async with httpx.AsyncClient(timeout=15) as hc:
                            headers = {"Authorization": f"Bearer {cfg.whatsapp_relay_token}"} if cfg.whatsapp_relay_token else {}
                            await hc.post(
                                f"{cfg.whatsapp_relay_url}/api/whatsapp/send",
                                headers=headers,
                                json={
                                    "phone": rec.get("phone", ""),
                                    "name": rec.get("name", ""),
                                    "text": t.get("whatsappMessage", t.get("script", "")),
                                    "languageCode": t.get("languageCode", "en-IN"),
                                },
                            )
                    else:
                        await launch_call_task(t, rec, task_id=t["id"])
                t["status"] = "completed"
                processed += 1
            except Exception as exc:
                t["status"] = "failed"
                t["lastError"] = str(exc)
            t["executedAt"] = utc_now_iso()
            store.save()
            await broadcast("task_update", t)
        return processed

    async def scheduler_loop() -> None:
        while True:
            try:
                await run_due_tasks()
            except Exception:
                pass
            await asyncio.sleep(10)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        nonlocal scheduler_task
        scheduler_task = asyncio.create_task(scheduler_loop())
        yield
        if scheduler_task:
            scheduler_task.cancel()

    app = FastAPI(title="Mitra Personal Mac Continuity Bridge", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.state.config = cfg
    app.state.store = store
    app.state.run_due_tasks = run_due_tasks

    def verify_bearer(authorization: str | None = Header(default=None)) -> None:
        if not cfg.relay_api_key:
            return
        token = authorization[7:].strip() if authorization and authorization.startswith("Bearer ") else ""
        if not token or not secrets.compare_digest(token, cfg.relay_api_key):
            raise HTTPException(status_code=401, detail="Unauthorized: invalid or missing Bearer token")

    @app.get("/", response_class=HTMLResponse)
    async def index() -> str:
        report = preflight_report(
            cfg.ft_output_to_ai_input_device,
            cfg.ai_output_to_ft_mic_device,
            cfg.monitor_output_device,
        )
        badge = "DUAL-BUS READY" if report["dualBusReady"] else "NEEDS 2ND BLACKHOLE BUS"
        return f"""<!doctype html>
<html><head><meta charset="utf-8"><title>Mitra Mac Continuity Bridge</title>
<style>body{{font-family:-apple-system,system-ui,sans-serif;background:#0a1412;color:#f3f7f5;max-width:700px;margin:48px auto;padding:0 20px;}}
.card{{background:#12211e;border:1px solid #1f3b34;border-radius:16px;padding:20px;margin-bottom:16px;}}
.pill{{display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(36,197,139,0.18);color:#24c58b;font-size:12px;font-weight:600;}}
code{{background:rgba(255,255,255,0.08);padding:2px 6px;border-radius:6px;}}</style></head>
<body>
<div class="card"><span class="pill">{badge}</span>
<h1>Mitra Mac Continuity Bridge</h1>
<p>Routes your iPhone 13 SIM calls through macOS FaceTime Continuity + BlackHole audio to Gemini Live / free macOS TTS.</p></div>
<div class="card">
<p><strong>Call Mode:</strong> <code>{cfg.call_mode}</code> | <strong>Voice Engine:</strong> <code>{cfg.ai_voice_engine}</code></p>
<p><strong>Bus A (FT Output → AI Input):</strong> <code>{cfg.ft_output_to_ai_input_device}</code> (idx: {report['busA_inputIndex']})</p>
<p><strong>Bus B (AI Output → FT Mic):</strong> <code>{cfg.ai_output_to_ft_mic_device}</code> (idx: {report['busB_outputIndex']})</p>
<p><strong>Warnings:</strong> {"; ".join(report["warnings"]) or "None!"}</p>
</div></body></html>"""

    @app.get("/api/health")
    async def health() -> dict[str, Any]:
        return {
            "ok": True,
            "telephonyProvider": f"mac_continuity_{cfg.call_mode}",
            "whatsappState": "forwarded" if cfg.whatsapp_relay_url else "disconnected",
            "whatsappPhone": None,
            "hasGeminiKey": bool(cfg.gemini_api_key),
            "uptimeSeconds": None,
        }

    @app.get("/api/preflight", dependencies=[Depends(verify_bearer)])
    async def preflight() -> dict[str, Any]:
        return preflight_report(
            cfg.ft_output_to_ai_input_device,
            cfg.ai_output_to_ft_mic_device,
            cfg.monitor_output_device,
        )

    @app.get("/api/tasks", dependencies=[Depends(verify_bearer)])
    async def list_tasks() -> dict[str, Any]:
        return {"tasks": store.tasks}

    @app.post("/api/tasks", status_code=201, dependencies=[Depends(verify_bearer)])
    async def create_task(body: dict[str, Any]) -> dict[str, Any]:
        script = str(body.get("script") or "").strip()
        wa_msg = str(body.get("whatsappMessage") or script).strip()
        if not script and not wa_msg:
            raise HTTPException(status_code=400, detail="Provide script or whatsappMessage")
        task = {
            "id": str(uuid.uuid4()),
            "clientId": body.get("clientId"),
            "ownerName": str(body.get("ownerName") or cfg.owner_name),
            "title": str(body.get("title") or "Scheduled Continuity Call"),
            "instruction": str(body.get("instruction") or script),
            "script": script,
            "whatsappMessage": wa_msg,
            "recipients": list(body.get("recipients") or []),
            "languageCode": str(body.get("languageCode") or "en-IN"),
            "channel": str(body.get("channel") or "call"),
            "scheduledFor": str(body.get("scheduledFor") or utc_now_iso()),
            "discloseAI": body.get("discloseAI", True) is not False,
            "sendFollowUpOnWhatsApp": body.get("sendFollowUpOnWhatsApp", True) is not False,
            "status": "scheduled",
            "createdAt": utc_now_iso(),
        }
        store.tasks.insert(0, task)
        store.save()
        await broadcast("task_update", task)
        return task

    @app.delete("/api/tasks/{task_id}", dependencies=[Depends(verify_bearer)])
    async def delete_task(task_id: str) -> dict[str, bool]:
        prev = len(store.tasks)
        store.tasks = [t for t in store.tasks if t["id"] != task_id]
        if len(store.tasks) == prev:
            raise HTTPException(status_code=404, detail="Task not found")
        store.save()
        return {"ok": True}

    @app.get("/api/calls", dependencies=[Depends(verify_bearer)])
    async def list_calls() -> dict[str, Any]:
        return {"calls": store.calls}

    @app.post("/api/calls/start", status_code=201, dependencies=[Depends(verify_bearer)])
    async def start_call(body: dict[str, Any]) -> dict[str, Any]:
        recipient = {
            "name": str(body.get("recipientName") or "Contact"),
            "phone": str(body.get("recipientPhone") or ""),
        }
        return await launch_call_task(body, recipient)

    @app.post("/api/calls/{call_id}/whisper", dependencies=[Depends(verify_bearer)])
    async def whisper_call(call_id: str, body: dict[str, Any]) -> dict[str, Any]:
        call = store.get_call(call_id)
        if not call:
            raise HTTPException(status_code=404, detail="Call not found")
        instruction = str(body.get("instruction") or "").strip()
        if not instruction:
            raise HTTPException(status_code=400, detail="instruction is required")
        await append_transcript(call_id, "whisper", instruction)
        injected = agent.inject_whisper(call_id, call["ownerName"], instruction)
        return {"ok": True, "injectedLive": injected}

    @app.post("/api/calls/{call_id}/end", dependencies=[Depends(verify_bearer)])
    async def end_call(call_id: str) -> dict[str, Any]:
        call = store.get_call(call_id)
        if not call:
            raise HTTPException(status_code=404, detail="Call not found")
        agent.stop_call(call_id)
        call["status"] = "completed"
        call["endedAt"] = utc_now_iso()
        store.save()
        return call

    @app.get("/api/whatsapp/status", dependencies=[Depends(verify_bearer)])
    async def wa_status() -> dict[str, Any]:
        if cfg.whatsapp_relay_url:
            headers = {"Authorization": f"Bearer {cfg.whatsapp_relay_token}"} if cfg.whatsapp_relay_token else {}
            async with httpx.AsyncClient(timeout=10) as hc:
                r = await hc.get(f"{cfg.whatsapp_relay_url}/api/whatsapp/status", headers=headers)
                return r.json()
        return {"state": "disconnected", "qr": None, "phone": None, "lastError": "No WHATSAPP_RELAY_URL configured (use iPhone 1-tap WA or point to cloud-relay)."}

    @app.put("/api/whatsapp/away", dependencies=[Depends(verify_bearer)])
    async def update_away(body: dict[str, Any]) -> dict[str, Any]:
        store.away.update({k: v for k, v in body.items() if k in store.away})
        store.save()
        return store.away

    @app.websocket("/ws/monitor")
    async def ws_monitor(ws: WebSocket) -> None:
        token = ws.query_params.get("token", "")
        if cfg.relay_api_key and not secrets.compare_digest(token, cfg.relay_api_key):
            await ws.close(code=1008)
            return
        await ws.accept()
        monitors.add(ws)
        try:
            while True:
                await ws.receive_text()
        except WebSocketDisconnect:
            monitors.discard(ws)

    return app


if __name__ == "__main__":
    import uvicorn

    cfg = BridgeConfig.from_env()
    print(f"Mitra Mac Continuity Bridge starting on http://{cfg.host}:{cfg.port}")
    print(f"Mode: {cfg.call_mode} | Voice Engine: {cfg.ai_voice_engine}")
    uvicorn.run(create_app(cfg), host=cfg.host, port=cfg.port)
