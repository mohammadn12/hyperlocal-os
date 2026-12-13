#!/usr/bin/env python3
"""Cross-platform launcher for hyperlocal-os (Windows, macOS, Linux).

Running `python start.py` launches both:
  - FastAPI backend on port 8002 (http://localhost:8002)
  - Next.js PWA frontend on port 3002 (http://localhost:3002)

Uses only the Python standard library.
"""

from __future__ import annotations

import argparse
import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = ROOT_DIR / "backend"
FRONTEND_DIR = ROOT_DIR / "frontend"
ENV_FILE = ROOT_DIR / ".env"
ENV_EXAMPLE = ROOT_DIR / ".env.example"


def log(message: str) -> None:
    print(f"[hyperlocal-os] {message}", flush=True)


def ensure_env_file() -> None:
    if not ENV_FILE.exists() and ENV_EXAMPLE.exists():
        shutil.copyfile(ENV_EXAMPLE, ENV_FILE)
        log("Created .env from .env.example")


def resolve_python() -> str:
    """Prefer the backend virtual environment if present."""
    candidates = [
        BACKEND_DIR / ".venv" / "Scripts" / "python.exe",
        BACKEND_DIR / ".venv" / "bin" / "python",
        ROOT_DIR / ".venv" / "Scripts" / "python.exe",
        ROOT_DIR / ".venv" / "bin" / "python",
    ]
    for candidate in candidates:
        if candidate.exists():
            return str(candidate)
    return sys.executable


def resolve_npm() -> str | None:
    return shutil.which("npm.cmd" if os.name == "nt" else "npm")


def start_backend(processes: list[subprocess.Popen]) -> None:
    main_py = BACKEND_DIR / "main.py"
    if not main_py.exists():
        log("backend/main.py not found. Skipping FastAPI startup.")
        return

    python_bin = resolve_python()
    host = os.environ.get("BACKEND_HOST", "0.0.0.0")
    port = os.environ.get("BACKEND_PORT", "8002")
    cmd = [
        python_bin,
        "-m",
        "uvicorn",
        "main:app",
        "--host",
        host,
        "--port",
        port,
        "--reload",
    ]
    log(f"Starting FastAPI backend on http://localhost:{port}")
    processes.append(subprocess.Popen(cmd, cwd=str(BACKEND_DIR)))


def start_mcp(processes: list[subprocess.Popen]) -> None:
    mcp_entry = BACKEND_DIR / "mcp_server.py"
    if not mcp_entry.exists():
        log(f"MCP server entrypoint not found at {mcp_entry}. Skipping MCP startup.")
        return

    python_bin = resolve_python()
    cmd = [python_bin, str(mcp_entry)]
    log(f"Starting MCP server: {' '.join(cmd)}")
    processes.append(subprocess.Popen(cmd, cwd=str(BACKEND_DIR)))


def start_frontend(processes: list[subprocess.Popen]) -> None:
    package_json = FRONTEND_DIR / "package.json"
    if not package_json.exists():
        log("frontend/package.json not found. Skipping Next.js PWA startup.")
        return

    npm_bin = resolve_npm()
    if not npm_bin:
        log("npm not found in PATH. Install Node.js LTS to run the frontend.")
        return

    cmd = [npm_bin, "run", "dev"]
    log("Starting Next.js PWA frontend on http://localhost:3002")
    processes.append(subprocess.Popen(cmd, cwd=str(FRONTEND_DIR)))


def run_docker(with_ai: bool) -> int:
    docker_bin = shutil.which("docker")
    if not docker_bin:
        log("Docker not found in PATH. Please install Docker to use --mode docker.")
        return 1

    cmd = [docker_bin, "compose"]
    if with_ai:
        cmd.extend(["--profile", "ai"])
    cmd.extend(["up", "--build"])
    log(f"Running: {' '.join(cmd)}")
    return subprocess.call(cmd, cwd=str(ROOT_DIR))


def terminate_all(processes: list[subprocess.Popen]) -> None:
    for proc in processes:
        if proc.poll() is None:
            try:
                proc.terminate()
            except OSError:
                pass
    deadline = time.time() + 5
    for proc in processes:
        while proc.poll() is None and time.time() < deadline:
            time.sleep(0.1)
        if proc.poll() is None:
            try:
                proc.kill()
            except OSError:
                pass


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Cross-platform runner for hyperlocal-os (Backend :8002 + Frontend :3002)."
    )
    parser.add_argument(
        "--mode",
        choices=["dev", "backend", "frontend", "mcp", "docker"],
        default="dev",
        help="Execution mode (default: dev — runs Backend :8002 and Frontend :3002 together).",
    )
    parser.add_argument(
        "--with-ai",
        action="store_true",
        help="Include local Ollama service when running in docker mode.",
    )
    args = parser.parse_args()

    ensure_env_file()

    if args.mode == "docker":
        return run_docker(with_ai=args.with_ai)

    processes: list[subprocess.Popen] = []

    def handle_signal(_signum: int, _frame: object) -> None:
        log("Shutting down services...")
        terminate_all(processes)
        sys.exit(0)

    signal.signal(signal.SIGINT, handle_signal)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, handle_signal)

    if args.mode in ("dev", "backend"):
        start_backend(processes)
    if args.mode in ("dev", "frontend"):
        start_frontend(processes)
    if args.mode == "mcp":
        start_mcp(processes)

    if not processes:
        log("No services were started. Initialize backend/ or frontend/ first.")
        return 0

    log("Both services launching: Backend http://localhost:8002 | Frontend http://localhost:3002")
    log("Press Ctrl+C to stop.")
    try:
        while True:
            for proc in processes:
                code = proc.poll()
                if code is not None:
                    log(f"A child process exited with code {code}. Stopping remaining services.")
                    terminate_all(processes)
                    return code
            time.sleep(0.5)
    except KeyboardInterrupt:
        log("Interrupted. Shutting down services...")
        terminate_all(processes)
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
