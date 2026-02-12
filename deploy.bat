@echo off
echo "Starting deployment process..." > deploy.log
echo "--- GIT STATUS ---" >> deploy.log
git status >> deploy.log 2>&1

echo "--- GIT ADD ---" >> deploy.log
git add . >> deploy.log 2>&1

echo "--- GIT COMMIT ---" >> deploy.log
git commit -m "security: hide passwords in logs and add helmet headers" >> deploy.log 2>&1

echo "--- GIT PUSH ---" >> deploy.log
git push origin main >> deploy.log 2>&1

echo "Deployment finished." >> deploy.log
