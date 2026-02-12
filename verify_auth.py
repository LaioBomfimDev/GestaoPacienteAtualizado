import requests
import json
import sys

url = "http://localhost:3000/api/auth/login"
payload = {"username": "admMaster", "password": "L@iolindo10*"}
headers = {"Content-Type": "application/json"}

try:
    resp = requests.post(url, json=payload, headers=headers, timeout=10)
    with open("auth_test_result.txt", "w") as f:
        f.write(f"Status: {resp.status_code}\n")
        f.write(f"Response: {resp.text}\n")
        if resp.status_code == 200:
            f.write("RESULT: SUCCESS")
        else:
            f.write("RESULT: FAILURE")
except Exception as e:
    with open("auth_test_result.txt", "w") as f:
        f.write(f"Error: {e}")
