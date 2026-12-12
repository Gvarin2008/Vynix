"""Convenience root entrypoint for the ChronosCSP Academic Scheduling Platform."""
from __future__ import annotations
import os
from backend.server import run_server
if __name__ == "__main__":
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8765"))
    run_server(host=host, port=port)