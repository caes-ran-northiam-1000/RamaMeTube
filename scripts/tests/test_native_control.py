import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import native_control


class NativeControlDashboardTests(unittest.TestCase):
    def test_parse_memory_bytes_handles_binary_and_decimal_units(self):
        self.assertEqual(native_control.parse_memory_bytes("1.5GiB"), int(1.5 * 1024**3))
        self.assertEqual(native_control.parse_memory_bytes("2MB"), 2_000_000)
        self.assertEqual(native_control.parse_memory_bytes("unknown"), 0)

    def test_parse_docker_stats_maps_containers_to_compose_services(self):
        containers = [{"name": "ramametube-api-1", "service": "api"}]
        output = (
            '{"Name":"ramametube-api-1","CPUPerc":"1.25%","MemUsage":"32MiB / 1GiB",'
            '"MemPerc":"3.12%","PIDs":"4"}\n'
        )

        result = native_control.parse_docker_stats(output, containers)

        self.assertEqual(result, [{
            "service": "api",
            "name": "ramametube-api-1",
            "cpu_percent": 1.25,
            "memory_used_bytes": 32 * 1024**2,
            "memory_limit_bytes": 1024**3,
            "memory_percent": 3.12,
            "pids": 4,
        }])

    def test_log_redaction_hides_credentials_and_signed_tokens(self):
        log = (
            "MINIO_ROOT_PASSWORD=hunter2 Authorization: Bearer abc123 "
            "https://local/file?X-Amz-Signature=deadbeef"
        )

        result = native_control.redact_log(log)

        self.assertNotIn("hunter2", result)
        self.assertNotIn("abc123", result)
        self.assertNotIn("deadbeef", result)

    def test_database_identifiers_reject_sql_syntax(self):
        self.assertEqual(native_control.quote_database_name("ramametube"), '"ramametube"')
        with self.assertRaises(RuntimeError):
            native_control.quote_database_name('safe"; DROP DATABASE users;--')

    def test_backup_listing_only_returns_regular_encrypted_archives(self):
        with tempfile.TemporaryDirectory() as temporary:
            backup_dir = Path(temporary) / "db"
            backup_dir.mkdir()
            encrypted = backup_dir / "db-20261214.sql.gz.age"
            encrypted.write_bytes(b"encrypted")
            (backup_dir / "untrusted.sql").write_text("not encrypted", encoding="utf-8")
            with patch.dict(os.environ, {"BACKUP_DIR": temporary}):
                result = native_control.list_backups()

        self.assertEqual([item["name"] for item in result], ["db-20261214.sql.gz.age"])
        self.assertTrue(result[0]["encrypted"])

    def test_restore_refuses_native_mode_before_touching_a_file(self):
        with self.assertRaisesRegex(RuntimeError, "only for Docker-backed"):
            native_control.restore_database_backup("native", "/does/not/exist.age")

    def test_backup_refuses_to_create_unencrypted_output(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "No unencrypted backup"):
                native_control.create_database_backup("docker")


if __name__ == "__main__":
    unittest.main()
