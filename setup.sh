#!/bin/bash
set -e

echo "=== GigaDesk 3D Setup ==="

# Backend
echo "Setting up backend..."
cd backend
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip -q
pip install -r requirements.txt -q
mkdir -p uploads output
cp -n .env.example .env || true
deactivate
cd ..

# Frontend
echo "Setting up frontend..."
cd frontend
npm install --silent
cd ..

echo ""
echo "=== Setup complete ==="
echo ""
echo "Start backend:  cd backend && source venv/bin/activate && uvicorn main:app --reload --port 8000"
echo "Start frontend: cd frontend && npm run dev"
