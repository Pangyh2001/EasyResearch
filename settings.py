"""Model settings for the web process and the LangGraph worker."""

import os
import tomllib
from pathlib import Path
from urllib.parse import urlsplit

path = Path("config.toml")
config = tomllib.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else {}


def setting(name):
    return os.getenv("EASYRESEARCH_" + name.upper(), config.get(name, "")).strip()


URL = setting("api_url")
MODEL = setting("model")


def model_key():
    key = setting("api_key")
    target = urlsplit(URL)
    if (
        not key
        or not MODEL
        or target.scheme != "https"
        or not target.hostname
        or target.username
        or target.password
    ):
        raise RuntimeError(
            "Set an HTTPS chat completions endpoint, model and API key in config.toml."
        )
    return key


def model_options():
    return {"enable_thinking": False} if config.get("disable_thinking", False) else {}


if __name__ == "__main__":
    model_key()
    print("Configuration validated locally. No request was sent.")
