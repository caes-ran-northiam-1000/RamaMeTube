"""Create an administrator, or promote an existing user.

Run from the backend folder, or inside the API container with `make admin`:

    python scripts/create_admin.py                       # prompts for email and password
    python scripts/create_admin.py --email you@x.com --promote

The password is always read with a hidden prompt. It is never accepted as an argument,
so it does not end up in shell history.
"""

import argparse
import getpass
import sys
from pathlib import Path

# Allow `python scripts/create_admin.py` from the backend folder or from /app in the container.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select  # noqa: E402

from app.core.security import hash_password  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models.user import User  # noqa: E402

MIN_PASSWORD_LENGTH = 12


def _prompt_password() -> str:
    while True:
        first = getpass.getpass("Password: ")
        if len(first) < MIN_PASSWORD_LENGTH:
            print(f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")
            continue
        if getpass.getpass("Repeat password: ") != first:
            print("Passwords do not match. Try again.")
            continue
        return first


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Create or promote a RamaMETube administrator.")
    parser.add_argument("--email", help="Account email. Asked for if omitted.")
    parser.add_argument("--name", default="", help="Display name for a new account.")
    parser.add_argument(
        "--promote",
        action="store_true",
        help="Make an existing account an administrator instead of creating one.",
    )
    args = parser.parse_args(argv)

    email = (args.email or input("Email: ")).strip().lower()
    if not email or "@" not in email:
        print("error: a valid email is required", file=sys.stderr)
        return 2

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))

        if user is None:
            if args.promote:
                print(f"error: no account for {email}", file=sys.stderr)
                return 1
            password = _prompt_password()
            user = User(
                email=email,
                password_hash=hash_password(password),
                display_name=args.name,
                is_admin=True,
            )
            db.add(user)
            action = "created"
        else:
            if user.deleted_at is not None:
                print(f"error: {email} is scheduled for deletion; restore it first", file=sys.stderr)
                return 1
            if not args.promote:
                print(f"error: {email} already exists. Use --promote to make it an administrator.",
                      file=sys.stderr)
                return 1
            if user.is_admin:
                print(f"{email} is already an administrator.")
                return 0
            user.is_admin = True
            action = "promoted"

        db.commit()

    print(f"Administrator {action}: {email}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
