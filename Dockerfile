FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=8000 \
    WIMO_HOST=0.0.0.0 \
    WIMO_DB=/data/wimo.sqlite3

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server.py index.html account.html dashboard.html support.html help.html admin.html ./
COPY assets ./assets
RUN mkdir -p /data

VOLUME ["/data"]
EXPOSE 8000
CMD ["python", "server.py"]
