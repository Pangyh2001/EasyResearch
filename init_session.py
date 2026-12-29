"""Create a shared signing secret once, without replacing an existing secret."""

import os
import secrets
from pathlib import Path

if __name__ == "__main__":
    try:
        fd = os.open(".session", os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        if Path(".session").stat().st_size < 32:
            raise RuntimeError("Check .session before starting")
        print("Keeping the existing session secret.")
    else:
        with os.fdopen(fd, "wb") as f:
            f.write(secrets.token_bytes(48))
        print("Session secret created.")
