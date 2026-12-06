#!/usr/bin/env python3
"""Send a build task to the local model and save the code it writes.

Usage:
  python3 build.py <task>                    run tasks/<task>.md
  python3 build.py fix <file> "<problem>"    send a file back with a problem to fix
"""
import json, os, re, shutil, subprocess, sys, time, urllib.request

OLLAMA = os.environ.get("OLLAMA_URL", "http://localhost:11434")
MODEL = os.environ.get("MODEL", "qwen3:8b")
NUM_CTX = 8192
ROOT = os.path.dirname(os.path.abspath(__file__))

SYSTEM = (
    "You write plain browser JavaScript for an existing game. "
    "Follow the contract exactly and use only the globals it lists. "
    "Reply with ONLY the complete file inside one ```javascript code block. "
    "No explanation before or after it."
)


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def ask(prompt):
    est = (len(SYSTEM) + len(prompt)) // 3
    print(f"Prompt is about {est} tokens (context {NUM_CTX}).")
    if est > NUM_CTX - 2500:
        print("Warning: little room left for the answer. Shorten the task.")
    body = json.dumps({
        "model": MODEL,
        "messages": [{"role": "system", "content": SYSTEM},
                     {"role": "user", "content": prompt}],
        "think": False,
        "stream": True,
        "options": {"num_ctx": NUM_CTX, "temperature": 0.3},
    }).encode()
    req = urllib.request.Request(OLLAMA + "/api/chat", body, {"Content-Type": "application/json"})
    out, start = [], time.time()
    with urllib.request.urlopen(req, timeout=900) as resp:
        for line in resp:
            if not line.strip():
                continue
            chunk = json.loads(line)
            piece = chunk.get("message", {}).get("content", "")
            out.append(piece)
            print(piece, end="", flush=True)
            if chunk.get("done"):
                break
    print(f"\n\nDone in {time.time() - start:.0f}s.")
    return "".join(out)


def extract(reply):
    m = re.search(r"```(?:javascript|js)?\s*\n(.*?)```", reply, re.S)
    return (m.group(1) if m else reply).strip() + "\n"


def save(rel, code):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if os.path.exists(path):
        shutil.copy(path, path + ".bak")
        print(f"Backed up old version to {rel}.bak")
    with open(path, "w", encoding="utf-8") as f:
        f.write(code)
    print(f"Saved {rel} ({len(code.splitlines())} lines).")
    if shutil.which("node"):
        r = subprocess.run(["node", "--check", path], capture_output=True, text=True)
        print("Syntax check: OK" if r.returncode == 0 else "Syntax check FAILED:\n" + r.stderr)


def run_task(name):
    text = read(f"tasks/{name}.md")
    header, _, body = text.partition("\n---\n")
    output = re.search(r"output:\s*(\S+)", header).group(1)
    prompt = f"# Contract\n{read('CONTRACT.md')}\n\n# Task\n{body.strip()}"
    save(output, extract(ask(prompt)))


def run_fix(rel, problem):
    prompt = (f"# Contract\n{read('CONTRACT.md')}\n\n# Current file: {rel}\n"
              f"```javascript\n{read(rel)}\n```\n\n# Problem\n{problem}\n\n"
              "Return the complete corrected file.")
    save(rel, extract(ask(prompt)))


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) == 1:
        run_task(a[0])
    elif len(a) == 3 and a[0] == "fix":
        run_fix(a[1], a[2])
    else:
        print(__doc__)
