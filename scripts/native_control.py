#!/usr/bin/env python3
"""macOS native app controller with optional Docker infrastructure/full-stack modes."""
from __future__ import annotations
import argparse
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import uuid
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
INFRA_SERVICES = ("postgres", "redis", "minio")
ALLOWED_LOG_SERVICES = set(APP_SERVICES) | set(INFRA_SERVICES) | {"controller"}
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
        "argv": command,
        "cwd": str(cwd),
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

def docker_containers() -> tuple[list[dict[str, Any]], str | None]:
    try:
        result = docker_compose("ps", "--format", "json", check=False, capture=True)
    except RuntimeError as exc:
        return [], str(exc)
    if result.returncode:
        return [], (result.stderr or result.stdout or "Could not read Compose status.").strip()
    containers = []
    for line in (result.stdout or "").splitlines():
        try:
            item = json.loads(line)
        except json.JSONDecodeError:
            continue
        service = item.get("Service") or item.get("Name")
        if service:
            containers.append({
                "id": item.get("ID"),
                "name": item.get("Name") or item.get("Names"),
                "service": service,
                "state": str(item.get("State") or "").lower(),
                "status": item.get("Status") or item.get("State") or "unknown",
                "health": item.get("Health") or "",
            })
    return containers, None

def parse_memory_bytes(value: str) -> int:
    match = re.fullmatch(r"\s*([\d.]+)\s*([KMGT]?i?B)\s*", value, re.IGNORECASE)
    if not match:
        return 0
    amount = float(match.group(1))
    unit = match.group(2).upper()
    powers = {"B": 0, "KB": 1, "KIB": 1, "MB": 2, "MIB": 2,
              "GB": 3, "GIB": 3, "TB": 4, "TIB": 4}
    base = 1024 if unit.endswith("IB") else 1000
    return int(amount * base ** powers.get(unit, 0))

def parse_docker_stats(output: str, containers: list[dict[str, Any]]) -> list[dict[str, Any]]:
    services_by_name = {
        str(container["name"]): str(container["service"])
        for container in containers if container.get("name")
    }
    results = []
    for line in output.splitlines():
        try:
            item = json.loads(line)
            memory_used, _, memory_limit = str(item.get("MemUsage", "")).partition("/")
            results.append({
                "service": services_by_name.get(str(item.get("Name")), str(item.get("Name", "container"))),
                "name": str(item.get("Name", "container")),
                "cpu_percent": float(str(item.get("CPUPerc", "0")).rstrip("%") or 0),
                "memory_used_bytes": parse_memory_bytes(memory_used),
                "memory_limit_bytes": parse_memory_bytes(memory_limit),
                "memory_percent": float(str(item.get("MemPerc", "0")).rstrip("%") or 0),
                "pids": int(item.get("PIDs", 0) or 0),
            })
        except (json.JSONDecodeError, TypeError, ValueError):
            continue
    return results

def process_stats() -> list[dict[str, Any]]:
    results = []
    for service in APP_SERVICES:
        info = read_pid(service)
        if not info or not process_alive(
            int(info.get("pid", -1)),
            str(info.get("command", "")),
            int(info["pgid"]) if info.get("pgid") is not None else None,
        ):
            continue
        result = run(
            ["ps", "-p", str(info["pid"]), "-o", "%cpu=,%mem=,rss="],
            check=False,
            capture=True,
        )
        try:
            cpu, memory, rss_kb = (float(part) for part in result.stdout.split())
        except (AttributeError, ValueError):
            continue
        results.append({
            "service": service,
            "name": service,
            "cpu_percent": cpu,
            "memory_used_bytes": int(rss_kb * 1024),
            "memory_limit_bytes": 0,
            "memory_percent": memory,
            "uptime_seconds": max(0, int(time.time()) - int(info.get("started_at", time.time()))),
            "pids": 1,
        })
    return results

def dashboard_stats(mode: str) -> dict[str, Any]:
    usage = shutil.disk_usage(ROOT)
    resources: list[dict[str, Any]]
    unavailable = None
    if mode == "native":
        resources = process_stats()
        source = "native processes"
    else:
        local_resources = process_stats() if mode == "hybrid" else []
        containers, error = docker_containers()
        running = [item for item in containers if item["state"] == "running" and item.get("id")]
        if error:
            resources, unavailable = local_resources, error
        elif not running:
            resources, unavailable = local_resources, "No running project containers."
        else:
            result = run(
                ["docker", "stats", "--no-stream", "--format", "{{json .}}",
                 *(str(item["id"]) for item in running)],
                env=host_env(),
                check=False,
                capture=True,
                timeout=30,
            )
            if result.returncode:
                resources = local_resources
                unavailable = (result.stderr or result.stdout or "Docker resource metrics are unavailable.").strip()
            else:
                container_resources = parse_docker_stats(result.stdout or "", running)
                resources = local_resources + container_resources
                if not container_resources:
                    unavailable = "Docker returned no resource samples."
        source = "native processes + Docker containers" if mode == "hybrid" else "Docker containers"
    return {
        "updated_at": int(time.time()),
        "source": source,
        "unavailable_reason": unavailable,
        "resources": resources,
        "host_disk": {
            "total_bytes": usage.total,
            "used_bytes": usage.used,
            "free_bytes": usage.free,
            "used_percent": round(usage.used / usage.total * 100, 1) if usage.total else 0,
        },
    }

def detect_active_mode() -> str | None:
    containers, _ = docker_containers()
    running_services = {item["service"] for item in containers if item["state"] == "running"}
    if running_services.intersection(APP_SERVICES):
        return "docker"
    local_services = []
    for service in APP_SERVICES:
        info = read_pid(service)
        if info and process_alive(
            int(info.get("pid", -1)),
            str(info.get("command", "")),
            int(info["pgid"]) if info.get("pgid") is not None else None,
        ):
            local_services.append(service)
    if local_services:
        return "hybrid" if http_check("http://127.0.0.1:9000/minio/health/live") else "native"
    return None

def backup_directory() -> Path:
    configured = Path(os.environ.get("BACKUP_DIR", str(ROOT / "backups" / "ramametube")))
    return configured if configured.is_absolute() else ROOT / configured

def list_backups() -> list[dict[str, Any]]:
    directory = backup_directory() / "db"
    if not directory.is_dir():
        return []
    backups = []
    for path in directory.glob("db-*.sql.gz.*"):
        try:
            stat = path.stat()
        except OSError:
            continue
        if path.is_file():
            backups.append({
                "name": path.name,
                "size_bytes": stat.st_size,
                "modified_at": int(stat.st_mtime),
                "encrypted": path.suffix in {".age", ".gpg"},
            })
    return sorted(backups, key=lambda item: item["modified_at"], reverse=True)[:20]

def create_database_backup(mode: str) -> dict[str, Any]:
    if mode == "native":
        raise RuntimeError("Encrypted backup currently supports Docker-backed PostgreSQL only. Switch to Hybrid or Docker mode.")
    env = host_env()
    env.update(os.environ)
    if not env.get("AGE_RECIPIENT") and not env.get("GPG_PASSPHRASE_FILE"):
        raise RuntimeError("Encrypted backup requires AGE_RECIPIENT or GPG_PASSPHRASE_FILE. No unencrypted backup was created.")
    env["BACKUP_DIR"] = str(backup_directory())
    env["SKIP_RETENTION"] = "yes"
    result = run(
        ["bash", str(ROOT / "infra" / "backup" / "backup.sh")],
        cwd=ROOT,
        env=env,
        capture=True,
        timeout=1800,
    )
    backups = list_backups()
    return {
        "created": backups[0] if backups else None,
        "directory": str(backup_directory()),
        "message": "Encrypted database backup completed.",
        "output": (result.stdout or "").splitlines()[-4:],
    }

def quote_database_name(value: str) -> str:
    if not re.fullmatch(r"[a-zA-Z_][a-zA-Z0-9_$]{0,62}", value):
        raise RuntimeError("The configured PostgreSQL database name is not safe to use for restore.")
    return f'"{value}"'

def run_psql(database: str, user: str, sql: str, *, check: bool = True) -> subprocess.CompletedProcess[str]:
    return docker_compose(
        "exec", "-T", "postgres", "psql", "-X", "-v", "ON_ERROR_STOP=1",
        "-U", user, "-d", database, "-Atc", sql, check=check, capture=True,
    )

def restore_decrypt_command(backup: Path, env: dict[str, str]) -> list[str]:
    if backup.suffix == ".age":
        identity = env.get("AGE_IDENTITY_FILE")
        if not identity or not Path(identity).is_file():
            raise RuntimeError("Set AGE_IDENTITY_FILE to a readable age private-key file before restoring this backup.")
        if not shutil.which("age", path=env.get("PATH")):
            raise RuntimeError("The age command is required to decrypt this backup.")
        return ["age", "--decrypt", "--identity", identity, str(backup)]
    if backup.suffix == ".gpg":
        passphrase_file = env.get("GPG_PASSPHRASE_FILE")
        if not passphrase_file or not Path(passphrase_file).is_file():
            raise RuntimeError("Set GPG_PASSPHRASE_FILE to a readable passphrase file before restoring this backup.")
        if not shutil.which("gpg", path=env.get("PATH")):
            raise RuntimeError("The gpg command is required to decrypt this backup.")
        return [
            "gpg", "--batch", "--pinentry-mode", "loopback",
            "--passphrase-file", passphrase_file, "--decrypt", str(backup),
        ]
    raise RuntimeError("Select an encrypted .age or .gpg database backup.")

def restore_archive_to_database(backup: Path, database: str, user: str, env: dict[str, str]) -> None:
    decrypt_command = restore_decrypt_command(backup, env)
    if not shutil.which("gzip", path=env.get("PATH")):
        raise RuntimeError("The gzip command is required to restore database backups.")

    with (
        tempfile.TemporaryFile() as decrypt_errors,
        tempfile.TemporaryFile() as gzip_errors,
        tempfile.TemporaryFile() as psql_errors,
    ):
        decrypt = subprocess.Popen(decrypt_command, stdout=subprocess.PIPE, stderr=decrypt_errors, env=env)
        assert decrypt.stdout is not None
        decompress = subprocess.Popen(
            ["gzip", "-dc"], stdin=decrypt.stdout, stdout=subprocess.PIPE, stderr=gzip_errors, env=env
        )
        decrypt.stdout.close()
        assert decompress.stdout is not None
        psql = subprocess.Popen(
            COMPOSE + ["exec", "-T", "postgres", "psql", "-X", "-v", "ON_ERROR_STOP=1",
                       "-U", user, "-d", database],
            stdin=decompress.stdout, stdout=subprocess.DEVNULL, stderr=psql_errors, env=env,
        )
        decompress.stdout.close()
        try:
            psql_code = psql.wait(timeout=1800)
            gzip_code = decompress.wait(timeout=1800)
            decrypt_code = decrypt.wait(timeout=1800)
        except subprocess.TimeoutExpired:
            for process in (psql, decompress, decrypt):
                process.kill()
            for process in (psql, decompress, decrypt):
                process.wait()
            raise RuntimeError("Restore exceeded 30 minutes and was stopped; the active database was not changed.")
        if decrypt_code or gzip_code or psql_code:
            messages = []
            for code, stream in ((decrypt_code, decrypt_errors), (gzip_code, gzip_errors), (psql_code, psql_errors)):
                if code:
                    stream.seek(0)
                    messages.append(stream.read().decode("utf-8", "replace")[-2000:])
            raise RuntimeError("Backup restore validation failed: " + " ".join(message.strip() for message in messages if message.strip()))

def restore_database_backup(mode: str, backup_path: str) -> dict[str, Any]:
    if mode not in {"hybrid", "docker"}:
        raise RuntimeError("Restore is available only for Docker-backed Hybrid or Docker mode.")
    backup = Path(backup_path).expanduser().resolve()
    if not backup.is_file() or backup.suffix not in {".age", ".gpg"}:
        raise RuntimeError("Select an existing encrypted .age or .gpg database backup.")
    credentials = load_env()
    database = quote_database_name(credentials.get("POSTGRES_DB", "ramametube"))
    user = credentials.get("POSTGRES_USER", "ramametube")
    quote_database_name(user)
    if not os.environ.get("AGE_RECIPIENT") and not os.environ.get("GPG_PASSPHRASE_FILE"):
        raise RuntimeError("Restore requires an encrypted pre-restore backup key (AGE_RECIPIENT or GPG_PASSPHRASE_FILE). The database was not changed.")

    env = host_env()
    restore_decrypt_command(backup, env)
    safety_backup = create_database_backup(mode)
    stage_name = f"rmt_restore_{uuid.uuid4().hex[:16]}"
    previous_name = f"rmt_previous_{time.strftime('%Y%m%d%H%M%S')}"
    stage_identifier = quote_database_name(stage_name)
    previous_identifier = quote_database_name(previous_name)
    original_name = credentials.get("POSTGRES_DB", "ramametube")
    try:
        run_psql("postgres", user, f"CREATE DATABASE {stage_identifier} TEMPLATE template0;")
        restore_archive_to_database(backup, stage_name, user, env)
        valid = run_psql(
            stage_name,
            user,
            "SELECT to_regclass('public.users') IS NOT NULL AND "
            "to_regclass('public.alembic_version') IS NOT NULL;",
        )
        if (valid.stdout or "").strip().lower() != "t":
            raise RuntimeError("The decrypted archive is valid SQL but does not contain a RamaMeTube database schema.")
    except Exception:
        run_psql("postgres", user, f"DROP DATABASE IF EXISTS {stage_identifier};", check=False)
        raise

    def stop_services() -> None:
        if mode == "docker":
            docker_compose("stop", "api", "worker", "beat", "web", check=False)
        else:
            stop_app_services()

    def start_services() -> None:
        if mode == "docker":
            docker_compose("up", "-d", "api", "worker", "beat", "web")
            wait_for_docker_health()
        else:
            start_app_services("hybrid")

    swapped = False
    original_renamed = False
    services_stopped = False
    original_literal = "'" + original_name.replace("'", "''") + "'"
    try:
        stop_services()
        services_stopped = True
        run_psql("postgres", user, f"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = {original_literal} AND pid <> pg_backend_pid();")
        run_psql("postgres", user, f"ALTER DATABASE {database} RENAME TO {previous_name};")
        original_renamed = True
        try:
            run_psql("postgres", user, f"ALTER DATABASE {stage_identifier} RENAME TO {original_name};")
        except Exception:
            run_psql("postgres", user, f"ALTER DATABASE {previous_identifier} RENAME TO {original_name};", check=False)
            original_renamed = False
            raise
        swapped = True
        docker_compose("run", "--rm", "--no-deps", "migrate")
        start_services()
    except Exception as exc:
        try:
            if swapped:
                stop_services()
                failed_name = quote_database_name(f"rmt_failed_{time.strftime('%Y%m%d%H%M%S')}")
                run_psql(
                    "postgres",
                    user,
                    f"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = {original_literal} AND pid <> pg_backend_pid();"
                )
                run_psql(
                    "postgres",
                    user,
                    f"ALTER DATABASE {database} RENAME TO {failed_name[1:-1]}; "
                    f"ALTER DATABASE {previous_identifier} RENAME TO {original_name};",
                )
                original_renamed = False
            elif original_renamed:
                run_psql("postgres", user, f"ALTER DATABASE {previous_identifier} RENAME TO {original_name};")
                original_renamed = False
            if services_stopped:
                start_services()
        except Exception as rollback_error:
            raise RuntimeError(
                f"Restore failed ({exc}); automatic rollback or service restart also failed "
                f"({rollback_error}). Preserved databases: {previous_name} and the pre-restore "
                "encrypted backup."
            ) from rollback_error
        raise RuntimeError(
            f"Restore failed and the previous database was preserved; details: {exc}"
        ) from exc
    return {
        "restored_from": backup.name,
        "safety_backup": (safety_backup.get("created") or {}).get("name"),
        "previous_database": previous_name,
        "mode": mode,
        "message": "Restore completed. The previous database and encrypted safety backup were retained.",
    }

def overview(mode: str) -> dict[str, Any]:
    active_mode = detect_active_mode()
    observed_mode = active_mode or mode
    health_data = health_docker() if observed_mode == "docker" else health(observed_mode)
    return {
        "active_mode": active_mode,
        "health": health_data,
        "stats": dashboard_stats(observed_mode),
        "backups": list_backups(),
        "backup_directory": str(backup_directory()),
    }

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

def app_commands(python: Path) -> dict[str, list[str]]:
    return {
        "api": [str(python), "-m", "uvicorn", *COMMANDS["api"][1:]],
        "worker": [str(python), "-m", "celery", *COMMANDS["worker"][1:]],
        "beat": [str(python), "-m", "celery", *COMMANDS["beat"][1:]],
        "web": COMMANDS["web"],
    }

def stop_app_services() -> list[dict[str, Any]]:
    return [stop_process(service) for service in ("web", "beat", "worker", "api")]

def restart_service(mode: str, service: str) -> dict[str, Any]:
    if service not in set(APP_SERVICES) | set(INFRA_SERVICES):
        raise RuntimeError("Select an application or infrastructure service to restart.")
    if mode == "docker":
        docker_compose("restart", service)
        deadline = time.time() + 60
        while time.time() < deadline:
            current = health_docker()
            status = current["services"].get(service, {})
            endpoint_ok = (
                current["services"].get("api_http") if service == "api"
                else current["services"].get("frontend_http") if service == "web"
                else True
            )
            if status.get("running") and endpoint_ok:
                return {"service": service, "mode": mode, "restarted": True, "health": current}
            time.sleep(1)
        raise RuntimeError(f"{service} did not become healthy after restart.")

    if service in INFRA_SERVICES:
        if mode == "hybrid":
            docker_compose("restart", service)
            deadline = time.time() + 60
            while time.time() < deadline:
                healthy = (
                    http_check("http://127.0.0.1:9000/minio/health/live") if service == "minio"
                    else tcp_check(5432 if service == "postgres" else 6379)
                )
                if healthy:
                    return {"service": service, "mode": mode, "restarted": True}
                time.sleep(1)
            raise RuntimeError(f"{service} did not become available after restart.")
        if service == "minio":
            raise RuntimeError("Native mode uses local file storage; there is no MinIO service to restart.")
        brew = shutil.which("brew", path=host_env()["PATH"])
        if not brew:
            raise RuntimeError("Homebrew is required to restart native data services.")
        package = "postgresql@16" if service == "postgres" else "redis"
        run([brew, "services", "restart", package], capture=True, timeout=90)
        port = 5432 if service == "postgres" else 6379
        deadline = time.time() + 60
        while time.time() < deadline:
            if tcp_check(port):
                return {"service": service, "mode": mode, "restarted": True}
            time.sleep(1)
        raise RuntimeError(f"{service} did not become available after restart.")

    info = read_pid(service)
    if not info or not process_alive(
        int(info.get("pid", -1)),
        str(info.get("command", "")),
        int(info["pgid"]) if info.get("pgid") is not None else None,
    ):
        raise RuntimeError(f"{service} is not running as a managed native process.")
    python = BACKEND / ".venv" / "bin" / "python"
    if service != "web" and not python.is_file():
        raise RuntimeError("The backend virtual environment is missing; configure the workspace first.")
    command = app_commands(python)[service]
    cwd = FRONTEND if service == "web" else BACKEND
    env = host_env()
    env.update(load_env())
    stop_process(service)
    started = start_process(service, command, cwd, env)
    deadline = time.time() + 60
    while time.time() < deadline:
        current = read_pid(service)
        alive = bool(
            current and process_alive(
                int(current.get("pid", -1)),
                str(current.get("command", "")),
                int(current["pgid"]) if current.get("pgid") is not None else None,
            )
        )
        endpoint_ok = (
            http_check("http://127.0.0.1:8000/health") if service == "api"
            else http_check("http://127.0.0.1:7000") if service == "web"
            else True
        )
        if alive and endpoint_ok:
            return {"service": service, "mode": mode, "restarted": True, "pid": started["pid"]}
        time.sleep(1)
    raise RuntimeError(f"{service} did not become available after restart; inspect its logs.")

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
    commands = app_commands(python)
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
    containers, error = docker_containers()
    service_states: dict[str, Any] = {}
    for item in containers:
        service_states[item["service"]] = {
            "running": item["state"] == "running",
            "status": item["status"],
        }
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
        "error": error,
        "urls": {
            "app": "http://127.0.0.1:7000",
            "api_docs": "http://127.0.0.1:8000/docs",
            "minio_console": "http://127.0.0.1:9001",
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


def redact_log(value: str) -> str:
    value = re.sub(r"(?i)\bBearer\s+\S+", "Bearer [REDACTED]", value)
    value = re.sub(
        r"(?i)\b([A-Z0-9_.-]*(?:PASSWORD|PASSWD|PASSPHRASE|SECRET|TOKEN|API[_-]?KEY|ACCESS[_-]?KEY|AUTHORIZATION|JWT)[A-Z0-9_.-]*)(\s*[:=]\s*)(\"[^\"]*\"|'[^']*'|[^\s,;]+)",
        r"\1\2[REDACTED]",
        value,
    )
    value = re.sub(
        r"(?i)([?&](?:X-Amz-Signature|X-Amz-Credential|token|access_token|refresh_token)=)[^&\s]+",
        r"\1[REDACTED]",
        value,
    )
    return re.sub(
        r"(?i)\b(postgres(?:ql)?://[^:\s]+:)[^@\s]+(@)",
        r"\1[REDACTED]\2",
        value,
    )

def tail_log(service: str, mode: str) -> dict[str, Any]:
    if service not in ALLOWED_LOG_SERVICES:
        raise RuntimeError("Unknown service.")
    if service in INFRA_SERVICES:
        if mode == "native":
            raise RuntimeError("Native database/cache logs are managed by Homebrew; use the service diagnostics instead.")
        result = docker_compose("logs", "--no-color", "--tail=100", service, check=False, capture=True)
        if result.returncode:
            raise RuntimeError((result.stderr or result.stdout or f"Could not read {service} logs.").strip())
        return {"service": service, "log": redact_log(result.stdout or "")}
    if mode == "docker" and service != "controller":
        result = docker_compose("logs", "--no-color", "--tail=100", service, check=False, capture=True)
        if result.returncode:
            raise RuntimeError((result.stderr or result.stdout or f"Could not read {service} logs.").strip())
        return {"service": service, "log": redact_log(result.stdout or "")}
    path = LOGS / f"{service}.log"
    if not path.exists():
        return {"service": service, "log": "", "message": "No local log file yet."}
    contents = "\n".join(path.read_text(encoding="utf-8", errors="replace").splitlines()[-100:])
    return {"service": service, "log": redact_log(contents)}

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "action",
        choices=("install", "configure", "start", "stop", "restart", "restart-service",
                 "status", "overview", "logs", "backup", "restore"),
    )
    parser.add_argument("--mode", choices=("native", "hybrid", "docker"), default="hybrid")
    parser.add_argument("--service", default="api")
    parser.add_argument("--backup", default="")
    args = parser.parse_args()
    try:
        if args.action == "logs":
            result = tail_log(args.service, args.mode)
        elif args.action == "overview":
            result = overview(args.mode)
        elif args.action == "backup":
            result = create_database_backup(args.mode)
        elif args.action == "restore":
            if not args.backup:
                raise RuntimeError("Choose an encrypted database backup to restore.")
            result = restore_database_backup(args.mode, args.backup)
        elif args.action == "restart-service":
            result = restart_service(args.mode, args.service)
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
