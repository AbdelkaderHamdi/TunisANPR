"""Localhost-only WebSocket broadcaster for CV frames and detections."""
from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

import websockets

logger = logging.getLogger("tunisanpr.cv.server")


class StreamServer:
    def __init__(self) -> None:
        self.clients: set[Any] = set()
        self.latest_messages: dict[str, dict[str, Any]] = {}

    async def handler(self, websocket: Any) -> None:
        self.clients.add(websocket)
        logger.info("Frontend connected (%d client(s))", len(self.clients))
        try:
            await websocket.send(json.dumps({
                "type": "hello",
                "service": "TunisANPR CV Engine",
                "protocol": 1,
            }))
            # Send the latest state immediately when a frontend connects or reconnects.
            for message_type in ("status", "frame", "detection"):
                latest = self.latest_messages.get(message_type)
                if latest is not None:
                    await websocket.send(json.dumps(latest, separators=(",", ":"), ensure_ascii=False))
            async for message in websocket:
                # The current protocol is server-to-client. Ignore client pings/unknown messages.
                if message == "ping":
                    await websocket.send('{"type":"pong"}')
        except websockets.ConnectionClosed:
            pass
        finally:
            self.clients.discard(websocket)
            logger.info("Frontend disconnected (%d client(s))", len(self.clients))

    async def broadcast(self, payload: dict[str, Any]) -> None:
        message_type = payload.get("type")
        if message_type in {"status", "frame", "detection"}:
            self.latest_messages[str(message_type)] = payload
        clients = tuple(self.clients)
        if not clients:
            return
        message = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
        results = await asyncio.gather(
            *(client.send(message) for client in clients),
            return_exceptions=True,
        )
        for client, result in zip(clients, results):
            if isinstance(result, Exception):
                self.clients.discard(client)
