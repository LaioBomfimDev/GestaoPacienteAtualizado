import requests
import time

LOG_FILE = "verify_middleware_results.txt"

def log(msg):
    with open(LOG_FILE, "a") as f:
        f.write(f"{time.ctime()}: {msg}\n")

log("Starting middleware verification...")

url = "http://localhost:3000/api/salas"
# We expect 401 JSON, NOT 200 HTML
try:
    # Set allow_redirects=False to see the raw response if it redirects
    resp = requests.get(url, allow_redirects=False, timeout=10)
    log(f"Status: {resp.status_code}")
    log(f"Headers: {resp.headers.get('Content-Type')}")
    log(f"Body: {resp.text[:100]}")
    
    if resp.status_code == 401 and "application/json" in resp.headers.get("Content-Type", "").lower():
        log("SUCCESS: Correctly returned 401 JSON.")
    elif resp.status_code == 302:
        log("FAILURE: Still redirecting to " + resp.headers.get("Location", "unknown"))
    else:
        log(f"UNEXPECTED: {resp.status_code}")
except Exception as e:
    log(f"Error: {e}")

log("Verification finished.")
