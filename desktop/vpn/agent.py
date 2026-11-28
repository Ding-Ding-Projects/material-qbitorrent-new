#!/usr/bin/env python3
"""NordVPN control agent for the Material qBittorrent hosted forms.

Runs inside the NordVPN sidecar and listens on 127.0.0.1 only. The web app
shares this container's network namespace, so it reaches the agent at
http://127.0.0.1:8090 while nothing outside the pod can. Every call maps to a
fixed `nordvpn` CLI invocation; arguments are validated against allow-lists
and passed as an argv list (never through a shell). Secrets are never logged.
"""
import json
import os
import re
import subprocess
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("VPN_AGENT_PORT", "8090"))
TOKEN_FILE = os.environ.get("VPN_TOKEN_FILE", "/run/secrets/nordvpn_token")

SETTINGS = {
    "technology": {"NORDLYNX", "OPENVPN"},
    "protocol": {"UDP", "TCP"},
    "killswitch": {"on", "off"},
    "threatprotectionlite": {"on", "off"},
    "obfuscate": {"on", "off"},
    "autoconnect": {"on", "off"},
    "notify": {"on", "off"},
    "lan-discovery": {"on", "off"},
    "analytics": {"on", "off"},
    "firewall": {"on", "off"},
    "routing": {"on", "off"},
    "meshnet": {"on", "off"},
    "post-quantum": {"on", "off"},
    "virtual-location": {"on", "off"},
    "ipv6": {"on", "off"},
    "tray": {"on", "off"},
}
NAME = re.compile(r"^[A-Za-z][A-Za-z0-9_]{1,40}$")
SUBNET = re.compile(r"^(\d{1,3}\.){3}\d{1,3}/\d{1,2}$")
DNS = re.compile(r"^(\d{1,3}\.){3}\d{1,3}$")
CALLBACK = re.compile(r"^nordvpn://login\?[A-Za-z0-9=&%._~-]{10,2000}$")
TOKEN = re.compile(r"^[A-Za-z0-9]{20,200}$")
ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]|\r|[-\\|/]\s*\r")


def nord(*args, timeout=60):
    try:
        p = subprocess.run(["nordvpn", *args], capture_output=True, text=True, timeout=timeout)
        out = ANSI.sub("", (p.stdout or "") + (p.stderr or "")).strip()
        lines = [l.strip(" -\\|/") for l in out.splitlines() if l.strip(" -\\|/")]
        return p.returncode == 0, "\n".join(lines)
    except subprocess.TimeoutExpired:
        return False, "NordVPN did not answer in time."
    except FileNotFoundError:
        return False, "The NordVPN client is not installed in this container."


def parse_kv(text):
    out = {}
    for line in text.splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            out[k.strip().lower().replace(" ", "_")] = v.strip()
    return out


def split_list(text):
    items = re.split(r"[\s,]+", text)
    return sorted({i for i in items if NAME.match(i)})


def status():
    ok, s = nord("status", timeout=15)
    st = parse_kv(s)
    _, acct = nord("account", timeout=15)
    acc = parse_kv(acct)
    logged_in = "email_address" in acc or "account_information" in acct.lower()
    email = acc.get("email_address", "")
    if "@" in email:
        user, dom = email.split("@", 1)
        email = (user[:2] + "***@" + dom) if user else email
    _, sett = nord("settings", timeout=15)
    return {
        "ok": ok,
        "installed": "not installed" not in s,
        "loggedIn": logged_in,
        "account": email,
        "expires": acc.get("vpn_service", ""),
        "connected": st.get("status", "").lower() == "connected",
        "state": st.get("status", "Unknown"),
        "server": st.get("server", "") or st.get("hostname", ""),
        "country": st.get("country", ""),
        "city": st.get("city", ""),
        "ip": st.get("ip", "") or st.get("server_ip", ""),
        "technology": st.get("current_technology", ""),
        "protocol": st.get("current_protocol", ""),
        "transfer": st.get("transfer", ""),
        "uptime": st.get("uptime", ""),
        "settings": parse_kv(sett),
        "at": int(time.time()),
    }


def handle(path, body):
    if path == "/status":
        return status()
    if path == "/login/url":
        ok, out = nord("login", timeout=30)
        url = re.search(r"https://\S+", out)
        if not url:
            return {"ok": False, "error": "Already signed in." if "already logged in" in out.lower() else out[-300:]}
        return {"ok": True, "url": url.group(0)}
    if path == "/login/callback":
        cb = str(body.get("callback", "")).strip()
        if not CALLBACK.match(cb):
            return {"ok": False, "error": 'Paste the link from NordVPN\'s Continue button. It starts with "nordvpn://login?".'}
        ok, out = nord("login", "--callback", cb)
        return {"ok": ok, "message": "Signed in." if ok else out[-300:]}
    if path == "/login/token":
        tok = str(body.get("token", "")).strip()
        if not TOKEN.match(tok):
            return {"ok": False, "error": "That does not look like a NordVPN access token."}
        ok, out = nord("login", "--token", tok)
        return {"ok": ok, "message": "Signed in." if ok else "NordVPN rejected the token."}
    if path == "/logout":
        ok, out = nord("logout", "--persist-token") if False else nord("logout")
        return {"ok": ok, "message": out[-200:]}
    if path == "/connect":
        target = [str(x) for x in body.get("target", []) if NAME.match(str(x))][:2]
        group = str(body.get("group", ""))
        args = ["connect"]
        if group and NAME.match(group):
            args += ["--group", group]
        ok, out = nord(*args, *target, timeout=90)
        return {"ok": ok, "message": out[-300:]}
    if path == "/rotate":
        before = parse_kv(nord("status", timeout=15)[1])
        old = before.get("hostname") or before.get("server", "")
        country = before.get("country", "").replace(" ", "_") if body.get("sameCountry", True) else ""
        target = [country] if country and NAME.match(country) else []
        for _ in range(3):
            ok, out = nord("connect", "--group", "P2P", *target, timeout=90)
            st = parse_kv(nord("status", timeout=15)[1])
            new = st.get("hostname") or st.get("server", "")
            if ok and new and new != old:
                return {"ok": True, "server": new, "ip": st.get("ip", ""), "previous": old}
        return {"ok": False, "error": "NordVPN kept the same server. Try again later.", "server": old}
    if path == "/disconnect":
        ok, out = nord("disconnect")
        return {"ok": ok, "message": out[-200:]}
    if path == "/set":
        key = str(body.get("key", ""))
        val = str(body.get("value", ""))
        if key == "dns":
            vals = [v for v in val.split() if DNS.match(v)][:3]
            ok, out = nord("set", "dns", *(vals or ["off"]))
            return {"ok": ok, "message": out[-200:]}
        if key not in SETTINGS or val not in SETTINGS[key]:
            return {"ok": False, "error": "That setting or value is not allowed."}
        ok, out = nord("set", key, val)
        return {"ok": ok, "message": out[-200:]}
    if path == "/allowlist":
        sub = str(body.get("subnet", ""))
        if not SUBNET.match(sub):
            return {"ok": False, "error": "Use a subnet like 192.168.1.0/24."}
        verb = "remove" if body.get("remove") else "add"
        ok, out = nord("allowlist", verb, "subnet", sub)
        if not ok:
            ok, out = nord("whitelist", verb, "subnet", sub)
        return {"ok": ok, "message": out[-200:]}
    if path == "/allowlist-port":
        try:
            port = int(body.get("port", 0))
        except (TypeError, ValueError):
            port = 0
        proto = str(body.get("protocol", "")).upper()
        if not 1 <= port <= 65535:
            return {"ok": False, "error": "Use a port between 1 and 65535."}
        verb = "remove" if body.get("remove") else "add"
        args = ["allowlist", verb, "port", str(port)] + (["protocol", proto] if proto in ("TCP", "UDP") else [])
        ok, out = nord(*args)
        return {"ok": ok, "message": out[-200:]}
    if path == "/defaults":
        ok, out = nord("set", "defaults")
        return {"ok": ok, "message": out[-200:]}
    if path == "/meshnet/peers":
        ok, out = nord("meshnet", "peer", "list", timeout=20)
        return {"ok": ok, "text": out[-4000:]}
    if path == "/countries":
        ok, out = nord("countries")
        return {"ok": ok, "items": split_list(out)}
    if path == "/cities":
        c = str(body.get("country", ""))
        if not NAME.match(c):
            return {"ok": False, "items": []}
        ok, out = nord("cities", c)
        return {"ok": ok, "items": split_list(out)}
    if path == "/groups":
        ok, out = nord("groups")
        return {"ok": ok, "items": split_list(out)}
    return None


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # never log request bodies (tokens)
        pass

    def _reply(self, code, data):
        raw = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        out = handle(self.path, {})
        self._reply(200 if out is not None else 404, out or {"error": "not found"})

    def do_POST(self):
        n = min(int(self.headers.get("Content-Length", "0") or 0), 8192)
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            body = {}
        out = handle(self.path, body if isinstance(body, dict) else {})
        self._reply(200 if out is not None else 404, out or {"error": "not found"})


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
