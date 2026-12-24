"""Create a private, local Compose configuration without replacing any existing file."""

import os
import secrets
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SECRETS = (
    "TD_ADMIN_PASSWORD",
    "TD_DB_PASSWORD",
    "TD_REDIS_PASSWORD",
    "TD_S3_SECRET_KEY",
)


def create(root: Path) -> None:
    template = (root / ".env.example").read_text(encoding="utf-8")
    for key in SECRETS:
        if template.count(f"{key}=\n") != 1:
            raise ValueError(f"Expected an empty {key} in .env.example")
        template = template.replace(f"{key}=\n", f"{key}={secrets.token_hex(32)}\n")
    fd = os.open(root / ".env", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as output:
        output.write(template)


if __name__ == "__main__":
    try:
        create(ROOT)
        print("Created .env. Keep it private and back it up with your database.")
    except FileExistsError:
        raise SystemExit(
            "Existing .env left unchanged. Reuse it with docker compose up --build."
        )
