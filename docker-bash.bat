@echo off
echo Stopping all services...
docker-compose -f docker-compose.light.yml down -v

echo Starting zookeeper...
docker-compose -f docker-compose.light.yml up -d zookeeper
timeout /t 10 >nul

echo Starting kafka...
docker-compose -f docker-compose.light.yml up -d kafka
timeout /t 20 >nul

echo Starting remaining services...
docker-compose -f docker-compose.light.yml up -d

echo Done.
