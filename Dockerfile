# --- build the React app -------------------------------------------------------------
FROM node:24-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# --- Python service --------------------------------------------------------------------
FROM python:3.13-slim
WORKDIR /service
COPY pyproject.toml ./
COPY oryn oryn
RUN pip install --no-cache-dir '.[anchor]' && useradd --create-home oryn
COPY fixtures fixtures
COPY README.md ./
COPY --from=web /web/dist frontend/dist
USER oryn
ENV HOST=0.0.0.0 PORT=8080 PYTHONUNBUFFERED=1
EXPOSE 8080
HEALTHCHECK CMD python -c "import urllib.request,os;urllib.request.urlopen('http://127.0.0.1:'+os.getenv('PORT','8080')+'/healthz',timeout=2)"
CMD ["sh", "-c", "exec uvicorn oryn.app:app --host ${HOST} --port ${PORT} --no-access-log --proxy-headers"]
