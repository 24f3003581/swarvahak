from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol

from .at_modem import sanitize_dial_number


@dataclass
class HFPModemStatus:
    connected: bool
    backend: str
    modem_path: str | None
    detail: str


class HFPController(Protocol):
    async def status(self) -> HFPModemStatus: ...
    async def dial(self, phone: str) -> str: ...
    async def answer(self, call_path: str | None = None) -> None: ...
    async def hangup_all(self) -> None: ...


class SimulatorHFPController:
    def __init__(self) -> None:
        self.active_call: str | None = None

    async def status(self) -> HFPModemStatus:
        return HFPModemStatus(
            connected=True,
            backend="simulator",
            modem_path="/hfp/simulator",
            detail="HFP simulator ready (set HFP_BACKEND=ofono on Linux/Raspberry Pi).",
        )

    async def dial(self, phone: str) -> str:
        clean = sanitize_dial_number(phone)
        self.active_call = f"/hfp/simulator/call/{clean.replace('+', '')}"
        return self.active_call

    async def answer(self, call_path: str | None = None) -> None:
        self.active_call = call_path or "/hfp/simulator/call/incoming"

    async def hangup_all(self) -> None:
        self.active_call = None


class OfonoHFPController:
    """
    Real Linux / Raspberry Pi Bluetooth Hands-Free controller via oFono D-Bus API.
    Requires: bluez + ofono + pipewire/pulseaudio + dbus-fast.
    """

    def __init__(self, target_mac: str = "") -> None:
        self.target_mac = target_mac.replace(":", "_").upper()

    async def _connect_bus(self):
        try:
            from dbus_fast.aio import MessageBus
            from dbus_fast import BusType
        except ImportError as exc:
            raise RuntimeError(
                "dbus-fast is not installed. Run ./setup_linux.sh on Linux/Raspberry Pi."
            ) from exc
        return await MessageBus(bus_type=BusType.SYSTEM).connect()

    async def _find_modem_path(self, bus) -> str | None:
        intro = await bus.introspect("org.ofono", "/")
        obj = bus.get_proxy_object("org.ofono", "/", intro)
        mgr = obj.get_interface("org.ofono.Manager")
        modems = await mgr.call_get_modems()
        for path, props in modems:
            if not self.target_mac or self.target_mac in str(path).upper():
                return str(path)
        return str(modems[0][0]) if modems else None

    async def status(self) -> HFPModemStatus:
        try:
            bus = await self._connect_bus()
            modem = await self._find_modem_path(bus)
            bus.disconnect()
            if not modem:
                return HFPModemStatus(False, "ofono", None, "No paired HFP phone modem found in oFono.")
            return HFPModemStatus(True, "ofono", modem, f"Connected via {modem}")
        except Exception as exc:
            return HFPModemStatus(False, "ofono", None, str(exc))

    async def dial(self, phone: str) -> str:
        clean = sanitize_dial_number(phone)
        bus = await self._connect_bus()
        try:
            modem = await self._find_modem_path(bus)
            if not modem:
                raise RuntimeError("No Bluetooth HFP phone paired/visible in oFono.")
            intro = await bus.introspect("org.ofono", modem)
            obj = bus.get_proxy_object("org.ofono", modem, intro)
            vcm = obj.get_interface("org.ofono.VoiceCallManager")
            call_path = await vcm.call_dial(clean, "default")
            return str(call_path)
        finally:
            bus.disconnect()

    async def answer(self, call_path: str | None = None) -> None:
        if not call_path:
            raise ValueError("call_path is required for oFono Answer()")
        bus = await self._connect_bus()
        try:
            intro = await bus.introspect("org.ofono", call_path)
            obj = bus.get_proxy_object("org.ofono", call_path, intro)
            vc = obj.get_interface("org.ofono.VoiceCall")
            await vc.call_answer()
        finally:
            bus.disconnect()

    async def hangup_all(self) -> None:
        bus = await self._connect_bus()
        try:
            modem = await self._find_modem_path(bus)
            if not modem:
                return
            intro = await bus.introspect("org.ofono", modem)
            obj = bus.get_proxy_object("org.ofono", modem, intro)
            vcm = obj.get_interface("org.ofono.VoiceCallManager")
            await vcm.call_hangup_all()
        finally:
            bus.disconnect()
