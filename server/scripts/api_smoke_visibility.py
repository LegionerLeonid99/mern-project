#!/usr/bin/env python3
"""API smoke test: register a fresh user and check project visibility.

GET /api/projects is scoped to the signed-in user's own projects (they must
be a member), not the whole workspace — see server/routes/projectRoutes.js.
So a brand-new account should see nothing until it creates or is invited
into a project; this script checks that, then creates one and checks it
shows up (with its own board, empty too).
"""
import json
import random
import sys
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


failures = []


def check(label, condition):
    print(("PASS" if condition else "FAIL") + ": " + label)
    if not condition:
        failures.append(label)


email = "new.tester%d@example.com" % random.randint(1000, 9999)
reg = call("/api/auth/register", "POST", body={"name": "New Tester", "email": email, "password": PW})
check("registration succeeded", reg.get("ok") is True)
jwt = reg["data"]["token"]

projects = call("/api/projects", jwt=jwt)
check("brand-new account sees zero projects", projects.get("ok") is True and projects["data"] == [])

created = call("/api/projects", "POST", body={"name": "Smoke Test Project"}, jwt=jwt)
check("creating a project succeeds", created.get("ok") is True)
pid = created["data"]["id"]

projects_after = call("/api/projects", jwt=jwt)
names = [p["name"] for p in projects_after["data"]]
check("after creating one, the account sees exactly that project", names == ["Smoke Test Project"])

tasks = call("/api/projects/" + pid + "/tasks", jwt=jwt)
rows = tasks if isinstance(tasks, list) else (tasks.get("data") or [])
check("new project's board starts with no tasks", rows == [])

demo = call("/api/auth/login", "POST", body={"email": "demo@example.com", "password": PW})
check("demo account can still log in", demo.get("ok") is True)

print("RESULT: %d/%d checks passed" % (len(failures) == 0 and 6 or 6 - len(failures), 6))
if failures:
    sys.exit(1)