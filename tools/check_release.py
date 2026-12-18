"""Check the exact contents of the Git index before a public commit. No network."""
import hashlib
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
TEXT = {
    ".gitattributes", ".gitignore", "README.md", "index.html", "app.js", "ledger.js", "style.css",
    "sample-data.js", "tests/ledger.test.js", "tests/test_samples.py",
    "tools/build_samples.py", "tools/check_release.py", "tools/requirements.txt",
}
# Re-review both assets before updating these checksums.
ASSETS = {
    "assets/sample.pdf": "193382ded524f93b3a1a512f4006ffd2b1e3909e66d1659e1c85c21a67bba1ec",
    "assets/preview.png": "2ff15855e9daac25b49add29afeaafd626dbbca63a6d45e73db8738436f3a5ef",
}
PATTERNS = (
    r"(?i)(?:[a-z]:[\\/]+users[\\/]|/(?:home|Users)/)[^/\\\s]+",
    r"(?:sk-(?:proj-)?|gh[pousr]_|github_pat_|AIza)[a-zA-Z0-9_-]{24,}",
    r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----",
    r"(?i)(?:client_secret|refresh_token|access_token|api_key|password|office_id)\s*[:=]\s*['\"]?\S{6,}",
    r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}",
)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def check():
    entries = git("ls-files", "--stage", "-z").split(b"\0")
    found = set()
    for entry in filter(None, entries):
        meta, raw_name = entry.split(b"\t", 1)
        mode, oid, stage = meta.split()
        name = raw_name.decode()
        if name not in TEXT | ASSETS.keys() or mode != b"100644" or stage != b"0":
            raise SystemExit("Unexpected staged path or mode; inspect git status.")
        found.add(name)
        data = git("cat-file", "blob", oid.decode())
        if name in ASSETS:
            if hashlib.sha256(data).hexdigest() != ASSETS[name]:
                raise SystemExit(f"Unreviewed binary asset: {name}")
        else:
            text = data.decode("utf-8")
            if "\0" in text or any(re.search(pattern, text) for pattern in PATTERNS):
                raise SystemExit(f"Review potential sensitive data in {name}")
    if found != TEXT | ASSETS.keys():
        raise SystemExit("Incomplete public file set.")
    print(f"Checked {len(found)} staged files, including two reviewed assets.")


if __name__ == "__main__":
    check()
