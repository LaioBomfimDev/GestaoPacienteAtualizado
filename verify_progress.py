import requests
import time
import os

LOG_FILE = "api_test_progress.txt"

def log(msg):
    with open(LOG_FILE, "a") as f:
        f.write(f"{time.ctime()}: {msg}\n")

if os.path.exists(LOG_FILE):
    os.remove(LOG_FILE)

log("Starting validation...")

url = "http://localhost:3000/api/auth/login"
# Testing both 'senha' and 'password' fields
payloads = [
    {"username": "admMaster", "password": "L@iolindo10*", "test": "alias_password"},
    {"username": "admMaster", "senha": "L@iolindo10*", "test": "origin_senha"}
]
headers = {"Content-Type": "application/json"}

for payload in payloads:
    test_name = payload.pop("test")
    log(f"Test [{test_name}]: Hitting {url}...")
    try:
        resp = requests.post(url, json=payload, headers=headers, timeout=10)
        log(f"Test [{test_name}]: Status: {resp.status_code}")
        log(f"Test [{test_name}]: Body: {resp.text}")
        
        if resp.status_code == 200:
            log(f"Test [{test_name}]: SUCCESS")
        else:
            log(f"Test [{test_name}]: FAILURE")
    except Exception as e:
        log(f"Test [{test_name}]: Error: {e}")

log("Validation finished.")
