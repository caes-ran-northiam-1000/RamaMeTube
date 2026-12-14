#!/usr/bin/env python3
"""macOS native app controller with optional Docker infrastructure/full-stack modes."""
from __future__ import annotations
import argparse
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
SCRIPTS = ROOT / "scripts"
STATE = ROOT / ".ramametube-dev"
PIDS = STATE / "pids"
LOGS = STATE / "logs"
ENV_FILE = ROOT / ".env"
COMPOSE = ["docker", "compose", "-f", "docker-compose.yml", "-f", "docker-compose.dev.yml"]
APP_SERVICES = ("api", "worker", "beat", "web")
COMMANDS = {
    "api": ["uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000", "--reload"],
    "worker": ["celery", "-A", "workers.celery_app", "worker", "-l", "info", "-Q", "default,celery,transcode,thumbnails", "--concurrency=1"],
    "beat": ["celery", "-A", "workers.celery_app", "beat", "-l", "info"],
    "web": ["npm", "run", "dev", "--", "--host", "127.0.0.1", "--port", "7000", "--strictPort"],
}
ALLOWED_LOG_SERVICES = set(APP_SERVICES) | {"controller"}
BREW_PACKAGES = ["python@3.12", "node@22", "postgresql@16", "redis", "ffmpeg"]

def emit(value: Any) -> None:
    print(json.dumps(value, ensure_ascii=False))

def host_env() -> dict[str, str]:
    env = os.environ.copy()
    paths = ["/opt/homebrew/bin", "/usr/local/bin", "/opt/homebrew/sbin", "/usr/local/sbin"]
    for package in ("python@3.12", "node@22", "postgresql@16", "redis"):
        for prefix in (Path("/opt/homebrew"), Path("/usr/local")):
            paths.append(str(prefix / "opt" / package / "bin"))
    env["PATH"] = os.pathsep.join(paths + [env.get("PATH", "")])
    return env

def run(args: list[str], *, cwd: Path = ROOT, env: dict[str, str] | None = None,
        check: bool = True, capture: bool = False, timeout: int = 120) -> subprocess.CompletedProcess[str]:
    if capture:
        result = subprocess.run(args, cwd=cwd, env=env or host_env(), text=True,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
    else:
        # Keep stdout reserved for the controller's final JSON response so the
        # Electron Control Center can reliably parse it.
        ensure_state()
        with (LOGS / "controller.log").open("a", encoding="utf-8") as log:
            log.write(f"\\n[{time.strftime('%Y-%m-%d %H:%M:%S')}] {' '.join(args)}\\n")
            result = subprocess.run(args, cwd=cwd, env=env or host_env(), text=True,
                                    stdout=log, stderr=subprocess.STDOUT, timeout=timeout)
    if check and result.returncode:
        detail = (result.stderr or result.stdout or "").strip() if capture else (
            f"See {LOGS / 'controller.log'} for command output."
        )
        raise RuntimeError(f"Command failed ({result.returncode}): {' '.join(args)} {detail}")
    return result

def ensure_state() -> None:
    PIDS.mkdir(parents=True, exist_ok=True)
    LOGS.mkdir(parents=True, exist_ok=True)

def load_env() -> dict[str, str]:
    values: dict[str, str] = {}
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            values[key.strip()] = value.split(" #", 1)[0].strip().strip("\"'")
    return values

def process_alive(
    pid: int,
    expected: str = "",
    expected_pgid: int | None = None,
) -> bool:
    try:
        os.kill(pid, 0)
        if expected_pgid is not None and os.getpgid(pid) != expected_pgid:
            return False
    except (ProcessLookupError, PermissionError):
        return False
    if expected and sys.platform == "darwin":
        result = subprocess.run(["ps", "-p", str(pid), "-o", "command="],
                                text=True, capture_output=True, check=False)
        actual = (result.stdout or "").strip()
        # npm is a Node CLI process on macOS; ps commonly prints node/npm-cli.js
        # instead of the shell-facing "npm" executable name. Match the arguments.
        expected_args = " ".join(expected.split()[1:])
        if result.returncode or (expected_args and expected_args not in actual):
            return False
    return True

def read_pid(service: str) -> dict[str, Any] | None:
    path = PIDS / f"{service}.json"
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None

def start_process(service: str, command: list[str], cwd: Path, env: dict[str, str]) -> dict[str, Any]:
    ensure_state()
    previous = read_pid(service)
    if previous and process_alive(
        int(previous.get("pid", -1)),
        str(previous.get("command", "")),
        int(previous["pgid"]) if previous.get("pgid") is not None else None,
    ):
        return {"service": service, "state": "running", "pid": previous["pid"], "already_running": True}
    log_path = LOGS / f"{service}.log"
    with log_path.open("a", encoding="utf-8") as log:
        child = subprocess.Popen(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                                 stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    info = {
        "pid": child.pid,
        "pgid": os.getpgid(child.pid),
        "command": " ".join(command),
        "started_at": int(time.time()),
    }
    (PIDS / f"{service}.json").write_text(json.dumps(info) + "\n", encoding="utf-8")
    return {"service": service, "state": "starting", "pid": child.pid}

def stop_process(service: str) -> dict[str, Any]:
    path = PIDS / f"{service}.json"
    info = read_pid(service)
    if not info:
        return {"service": service, "state": "stopped"}
    pid = int(info.get("pid", -1))
    expected_pgid = int(info["pgid"]) if info.get("pgid") is not None else None
    if not process_alive(pid, str(info.get("command", "")), expected_pgid):
        path.unlink(missing_ok=True)
        return {"service": service, "state": "stopped"}
    try:
        group = os.getpgid(pid)
        os.killpg(group, signal.SIGTERM) if group == pid else os.kill(pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    deadline = time.time() + 8
    while time.time() < deadline and process_alive(pid, str(info.get("command", "")), expected_pgid):
        time.sleep(0.25)
    if process_alive(pid, str(info.get("command", "")), expected_pgid):
        try:
            group = os.getpgid(pid)
            os.killpg(group, signal.SIGKILL) if group == pid else os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    path.unlink(missing_ok=True)
    return {"service": service, "state": "stopped"}

def require_macos() -> None:
    if sys.platform != "darwin":
        raise RuntimeError("Native app mode is supported on macOS. Use Docker mode elsewhere.")

def docker_compose(*args: str, check: bool = True, capture: bool = False) -> subprocess.CompletedProcess[str]:
    if not shutil.which("docker", path=host_env()["PATH"]):
        raise RuntimeError("Docker Desktop is not installed. Install it or choose native mode.")
    return run(COMPOSE + list(args), env=host_env(), check=check, capture=capture, timeout=1800)

def install_native(mode: str) -> dict[str, Any]:
    require_macos()
    brew = shutil.which("brew", path=host_env()["PATH"])
    if not brew:
        raise RuntimeError("Homebrew is required. Install it from https://brew.sh, then retry.")
    packages = ["python@3.12", "node@22", "ffmpeg"]
    if mode == "native":
        packages.extend(["postgresql@16", "redis"])
    for package in packages:
        result = run([brew, "list", "--versions", package], capture=True, check=False)
        if result.returncode:
            run([brew, "install", package], timeout=1800)
    return {"installed": packages, "next": "Hybrid mode additionally needs Docker Desktop."}

def configure(mode: str) -> dict[str, Any]:
    run([sys.executable, str(SCRIPTS / "native_configure.py"), "--mode", mode])
    return {"mode": mode, "configured": True, "frontend": "http://127.0.0.1:7000"}

def http_check(url: str) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=2) as response:
            return 200 <= response.status < 400
    except (urllib.error.URLError, TimeoutError, OSError):
        return False

def tcp_check(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=1):
            return True
    except OSError:
        return False

def wait_for_infrastructure(mode: str) -> None:
    if mode == "native":
        brew = shutil.which("brew", path=host_env()["PATH"])
        if not brew:
            raise RuntimeError("Homebrew not found. Run native installation first.")
        for package in ("postgresql@16", "redis"):
            run([brew, "services", "start", package], check=False, capture=True, timeout=90)
    else:
        docker_compose("up", "-d", "postgres", "redis", "minio", "minio-init")
        init_result = docker_compose("wait", "minio-init", capture=True, check=False)
        if init_result.returncode:
            raise RuntimeError("MinIO bucket/user initialization failed: " + (init_result.stderr or init_result.stdout or "").strip())
    deadline = time.time() + 90
    while time.time() < deadline:
        ready = tcp_check(5432) and tcp_check(6379)
        if mode == "hybrid":
            ready = ready and http_check("http://127.0.0.1:9000/minio/health/live")
        if ready:
            return
        time.sleep(1)
    raise RuntimeError("Database/cache/object store not ready. Check Docker Desktop or Homebrew logs.")

def prepare_python(env: dict[str, str]) -> Path:
    venv = BACKEND / ".venv"
    python = venv / "bin" / "python"
    if not python.exists():
        interpreter = shutil.which("python3.12", path=env["PATH"]) or shutil.which("python3", path=env["PATH"])
        if not interpreter:
            raise RuntimeError("Python 3.12 is required. Run native installation first.")
        run([interpreter, "-m", "venv", str(venv)], env=env)
    run([str(python), "-m", "pip", "install", "--upgrade", "pip"], cwd=BACKEND, env=env, timeout=900)
    run([str(python), "-m", "pip", "install", "-e", ".[dev]"], cwd=BACKEND, env=env, timeout=1800)
    return python

def prepare_frontend(env: dict[str, str]) -> None:
    if not (FRONTEND / "node_modules").exists():
        run(["npm", "ci", "--no-audit", "--no-fund"], cwd=FRONTEND, env=env, timeout=1800)

def stop_app_services() -> list[dict[str, Any]]:
    return [stop_process(service) for service in ("web", "beat", "worker", "api")]

def start_app_services(mode: str) -> dict[str, Any]:
    require_macos()
    configure(mode)
    env = host_env()
    env.update(load_env())
    if not env.get("DATABASE_URL"):
        raise RuntimeError("DATABASE_URL is missing. Re-run configuration.")
    if mode == "native":
        wait_for_infrastructure("native")
        db = run(["psql", "-d", "postgres", "-tAc",
                  "SELECT 1 FROM pg_database WHERE datname = 'ramametube'"],
                 capture=True, check=False)
        if db.returncode:
            raise RuntimeError("Could not connect to local PostgreSQL using your macOS account.")
        if "1" not in (db.stdout or ""):
            run(["createdb", "ramametube"])
    else:
        wait_for_infrastructure("hybrid")
    python = prepare_python(env)
    prepare_frontend(env)
    run([str(python), "-m", "alembic", "upgrade", "head"], cwd=BACKEND, env=env, timeout=300)
    commands = {
        "api": [str(python), "-m", "uvicorn", *COMMANDS["api"][1:]],
        "worker": [str(python), "-m", "celery", *COMMANDS["worker"][1:]],
        "beat": [str(python), "-m", "celery", *COMMANDS["beat"][1:]],
        "web": COMMANDS["web"],
    }
    started = []
    try:
        for service in APP_SERVICES:
            started.append(start_process(service, commands[service],
                                         FRONTEND if service == "web" else BACKEND, env))
    except Exception:
        stop_app_services()
        raise
    deadline = time.time() + 60
    current_health = health(mode)
    while not current_health["ok"] and time.time() < deadline:
        time.sleep(1)
        current_health = health(mode)
    if not current_health["ok"]:
        stop_app_services()
        raise RuntimeError(
            "The application services did not all become healthy within 60 seconds. "
            "Inspect .ramametube-dev/logs/ for api, worker, beat and web startup errors."
        )
    return {"mode": mode, "services": started, "health": current_health}

def stop(mode: str) -> dict[str, Any]:
    stopped = stop_app_services()
    if mode == "hybrid":
        docker_compose("stop", "postgres", "redis", "minio", check=False)
        infra = "Docker data services stopped; named volumes and media are retained."
    elif mode == "docker":
        docker_compose("stop", check=False)
        infra = "Docker containers stopped; named volumes and media are retained."
    else:
        infra = "Homebrew PostgreSQL and Redis remain running as shared services."
    return {"mode": mode, "app_services": stopped, "infrastructure": infra}

def health(mode: str) -> dict[str, Any]:
    services: dict[str, Any] = {}
    for service in APP_SERVICES:
        info = read_pid(service)
        alive = bool(
            info and process_alive(
                int(info.get("pid", -1)),
                str(info.get("command", "")),
                int(info["pgid"]) if info.get("pgid") is not None else None,
            )
        )
        services[service] = {"running": alive, "pid": info.get("pid") if alive and info else None}
    services["frontend_http"] = http_check("http://127.0.0.1:7000")
    services["api_http"] = http_check("http://127.0.0.1:8000/health")
    services["postgres_tcp"] = tcp_check(5432)
    services["redis_tcp"] = tcp_check(6379)
    if mode == "hybrid":
        services["minio_http"] = http_check("http://127.0.0.1:9000/minio/health/live")
    required = ["frontend_http", "api_http", "postgres_tcp", "redis_tcp", *APP_SERVICES]
    if mode == "hybrid":
        required.append("minio_http")
    ok = all(
        bool(services[key]) if isinstance(services.get(key), bool)
        else bool(services.get(key, {}).get("running"))
        for key in required
    )
    return {"mode": mode, "ok": ok, "services": services,
            "urls": {"app": "http://127.0.0.1:7000", "api_docs": "http://127.0.0.1:8000/docs",
                     "minio_console": "http://127.0.0.1:9001" if mode == "hybrid" else None}}

def health_docker() -> dict[str, Any]:
    result = docker_compose("ps", "--format", "json", check=False, capture=True)
    containers = []
    service_states: dict[str, Any] = {}
    for line in (result.stdout or "").splitlines():
        try:
            item = json.loads(line)
            service = item.get("Service") or item.get("Name")
            state = str(item.get("State") or "").lower()
            containers.append({"name": service, "state": state, "status": item.get("Status")})
            if service:
                service_states[service] = {
                    "running": state == "running",
                    "status": item.get("Status") or state or "unknown",
                }
        except json.JSONDecodeError:
            continue
    services = {
        **service_states,
        "frontend_http": http_check("http://127.0.0.1:7000"),
        "api_http": http_check("http://127.0.0.1:8000/health"),
        "minio_http": http_check("http://127.0.0.1:9000/minio/health/live"),
    }
    required = ["frontend_http", "api_http", "postgres", "redis", "minio", "worker", "beat", "minio_http"]
    ok = all(
        bool(services.get(key)) if isinstance(services.get(key), bool)
        else bool(services.get(key, {}).get("running"))
        for key in required
    )
    return {
        "mode": "docker",
        "ok": ok,
        "services": services,
        "containers": containers,
        "urls": {
            "app": "http://localhost:7000",
            "api_docs": "http://localhost:8000/docs",
            "minio_console": "http://localhost:9001",
        },
    }


def wait_for_docker_health(timeout: int = 90) -> dict[str, Any]:
    deadline = time.time() + timeout
    current = health_docker()
    while not current["ok"] and time.time() < deadline:
        time.sleep(2)
        current = health_docker()
    if not current["ok"]:
        raise RuntimeError(
            f"Docker services did not become healthy within {timeout} seconds. "
            "Inspect docker compose logs for the failed service."
        )
    return current


def tail_log(service: str) -> dict[str, Any]:
    if service not in ALLOWED_LOG_SERVICES:
        raise RuntimeError("Unknown service. Select api, worker, beat, web, or controller.")
    path = LOGS / f"{service}.log"
    if not path.exists():
        return {"service": service, "log": "", "message": "No local log file yet."}
    return {"service": service, "log": "\n".join(path.read_text(encoding="utf-8", errors="replace").splitlines()[-100:])}

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("install", "configure", "start", "stop", "restart", "status", "logs"))
    parser.add_argument("--mode", choices=("native", "hybrid", "docker"), default="hybrid")
    parser.add_argument("--service", default="api")
    args = parser.parse_args()
    try:
        if args.action == "logs":
            result = tail_log(args.service)
        elif args.action == "install":
            if args.mode == "docker":
                docker_compose("version", capture=True)
                configure("docker")
                result = {"mode": "docker", "docker_compose": "available"}
            else:
                result = install_native(args.mode)
                if args.mode == "hybrid":
                    docker_compose("version", capture=True)
                    result["docker_compose"] = "available"
        elif args.action == "configure":
            result = configure(args.mode)
        elif args.mode == "docker":
            if args.action == "start":
                configure("docker")
                docker_compose("up", "-d", "--build", "postgres", "redis", "minio", "minio-init",
                               "migrate", "api", "worker", "beat", "web")
                result = wait_for_docker_health()
            elif args.action == "stop":
                docker_compose("stop", check=False)
                result = {"mode": "docker", "stopped": True, "data": "Named volumes retained; no volumes removed."}
            elif args.action == "restart":
                docker_compose("stop", check=False)
                configure("docker")
                docker_compose("up", "-d", "--build", "postgres", "redis", "minio", "minio-init",
                               "migrate", "api", "worker", "beat", "web")
                result = wait_for_docker_health()
            else:
                result = health_docker()
        else:
            if args.action == "start":
                result = start_app_services(args.mode)
            elif args.action == "stop":
                result = stop(args.mode)
            elif args.action == "restart":
                stop(args.mode)
                result = start_app_services(args.mode)
            else:
                result = health(args.mode)
        emit({"ok": True, "result": result})
    except Exception as exc:
        emit({"ok": False, "error": str(exc)})
        raise SystemExit(1)

if __name__ == "__main__":
    main()
