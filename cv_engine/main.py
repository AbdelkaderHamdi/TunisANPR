"""TunisANPR CV sidecar entry point."""
from __future__ import annotations

import asyncio
import logging

import websockets

from config import settings
from pipeline import CvPipeline
from server import StreamServer


def configure_logging() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )


async def main() -> None:
    configure_logging()
    logger = logging.getLogger("tunisanpr.cv")
    stream = StreamServer()
    pipeline = CvPipeline(settings)

    logger.info("Starting TunisANPR CV Engine at ws://%s:%s", settings.host, settings.port)
    logger.info("Mode: %s", pipeline.mode.upper())
    async with websockets.serve(
        stream.handler,
        settings.host,
        settings.port,
        max_size=8 * 1024 * 1024,
        ping_interval=20,
        ping_timeout=20,
    ):
        await pipeline.run(stream)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nTunisANPR CV Engine stopped.")
