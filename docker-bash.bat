@echo off
echo Stopping all services...
docker-compose -f docker-compose-light.yml down -v

@REM echo Starting zookeeper...
@REM docker-compose -f docker-compose-light.yml up -d zookeeper
@REM timeout /t 10 >nul

@REM echo Starting kafka...
@REM docker-compose -f docker-compose-light.yml up -d kafka
@REM timeout /t 20 >nul

echo Starting remaining services...
docker-compose -f docker-compose-light.yml up -d

echo Done.
