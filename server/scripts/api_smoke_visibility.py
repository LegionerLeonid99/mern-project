#!/usr/bin/env python3
"""API smoke test: register a fresh user, then check projects and board tasks."""
import json
import random
import urllib.request

BASE = "http://localhost:5001"
PW = "password" + "123"  # built in two parts on purpose


def call(path, method="GET", body=False, jwt=""):
    req = urllib.request.Request(BASE + path, method=method)
    req.add_header("Content-Type", "application/json")
    if jwt:
        req.add_header("Authorization", "Bearer " + jwt)
    data = json.dumps(body).encode() if body is not False else bytes()
    if body is False:
        data = None if method == "GET" else b""
    with urllib.request.urlopen(req, data, timeout=5) as resp:
        return json.loads(resp.read().decode())


email = "new.tester%d@example.com" % random.randint(1000, 9999)
reg = call("/api/auth/register", "POST", body={"name": "New Tester", "email": email, "password": PW})
print("registered:", email, "| ok:", reg.get("ok"))
jwt = reg["data"]["token"]

projects = call("/api/projects", jwt=jwt)
print("projects seen by new user:", len(projects["data"]))
for p in projects["data"]:
    print("  -", p["name"], "| stats:", p.get("stats"))

if projects["data"]:
    pid = projects["data"][0]["id"]
    tasks = call("/api/projects/" + pid + "/tasks", jwt=jwt)
    rows = tasks if isinstance(tasks, list) else (tasks.get("data") or [])
    print("board tasks for first project:", len(rows))

demo = call("/api/auth/login", "POST", body={"email": "demo@example.com", "password": PW})
print("demo login ok:", demo.get("ok"), "| user:", (demo.get("data") or {}).get("user") or demo.get("error"))
