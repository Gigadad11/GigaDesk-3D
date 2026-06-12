FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc libffi-dev && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN mkdir -p /data/uploads /data/output

ENV DATABASE_PATH=/data/gigadesk.db
ENV UPLOAD_DIR=/data/uploads
ENV OUTPUT_DIR=/data/output
ENV MAX_UPLOAD_MB=500

EXPOSE 8080
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8080"]
