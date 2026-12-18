"""Package the bundled Node tool for Anna Agents and derive draft URLs from its hash."""
import gzip
import hashlib
import io
import json
import tarfile
from pathlib import Path

root = Path(__file__).resolve().parent
dist = root / "dist"
config_path = root / "executa.json"
config = json.loads(config_path.read_text(encoding="utf-8"))
identity = root / ".anna/executa.json"
tool = json.loads(identity.read_text(encoding="utf-8"))["tool_id"] if identity.exists() else None
profiles = config["distribution"]["profiles"]
upload = profiles["upload"]
name = upload["executable_name"]
plugin = (dist / "plugin.mjs").read_bytes()
if json.loads((dist / "manifest.json").read_bytes())["version"] != config["version"]:
    raise ValueError("Rebuild plugin with matching version")
launch = b'''#!/bin/sh
set -eu
exec "${ANNA_NODE_EXECUTABLE:?Node runtime missing}" "$EXECUTA_HOME/plugin.mjs" "$@"
'''
windows = b'''@echo off
if "%ANNA_NODE_EXECUTABLE%"=="" exit /b 2
"%ANNA_NODE_EXECUTABLE%" "%EXECUTA_HOME%\\plugin.mjs" %*
'''.replace(b"\n", b"\r\n")
entry = "bin/" + name
manifest = {
    "name": name,
    "version": config["version"],
    "runtime": {"binary": {
        "entrypoint": {"default": entry, "windows-x86_64": entry + ".cmd", "windows-arm64": entry + ".cmd"},
        "permissions": {entry: "0o755"},
    }},
}
target = dist / "fitness.tar.gz"
with target.open("wb") as output:
    with gzip.GzipFile(filename="", mode="wb", fileobj=output, mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode="w") as archive:
            for path, content in [("manifest.json", json.dumps(manifest).encode()),
                                  (entry, launch), (entry + ".cmd", windows), ("plugin.mjs", plugin)]:
                info = tarfile.TarInfo(path)
                info.size = len(content)
                info.mode = 0o755 if path.startswith("bin/") else 0o644
                archive.addfile(info, io.BytesIO(content))

# The CLI's upload and draft profiles must refer to exactly the same bytes.
sha = hashlib.sha256(target.read_bytes()).hexdigest()
if tool:
    urls = {}
    for platform, artifact in upload["binary_artifacts"].items():
        urls[platform] = {
            "url": f"https://apps.anna.partners/production/executas/{tool}/{platform}/{sha}/{target.name}",
            "sha256": sha, "size": target.stat().st_size, "entrypoint": artifact["entrypoint"], "format": "tar.gz",
        }
    profiles["draft"]["binary_urls"] = urls
    config_path.write_bytes((json.dumps(config, ensure_ascii=False, indent=2) + "\n").encode())
