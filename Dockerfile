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
RUN pip install --no-cache-dir '.[anchor]' && useradd --create-home --uid 1000 oryn
COPY fixtures fixtures
COPY deploy/agents.json deploy/agents.json
COPY README.md ./
COPY --from=web /web/dist frontend/dist
USER oryn
ENV HOST=0.0.0.0 PORT=8080 PYTHONUNBUFFERED=1 \
    FORWARDED_ALLOW_IPS=* \
    ORYN_AGENT_CONFIG=/service/deploy/agents.json \
    ORYN_PROVIDER_LABEL=groq \
    ORYN_MODEL_LABEL=qwen/qwen3.8-27b \
    ORYN_AGENT_MODEL=qwen/qwen3.8-27b \
    ORYN_ANCHOR_CONTRACT=0x5617cA05A778DD09d7181CDF016569036d454c0f \
    ORYN_ANCHOR_RPC=https://sepolia-rollup.arbitrum.io/rpc \
    ORYN_ANCHOR_CHAIN_ID=421614 \
    ORYN_ANCHOR_FROM_BLOCK=334110695
# Secrets come from the host at runtime, never from the image: GROQ_API_KEY and
# (optional, testnet only) ORYN_ANCHOR_PRIVATE_KEY.
EXPOSE 8080
HEALTHCHECK CMD python -c "import urllib.request,os;urllib.request.urlopen('http://127.0.0.1:'+os.getenv('PORT','8080')+'/healthz',timeout=2)"
CMD ["sh", "-c", "exec uvicorn oryn.app:app --host ${HOST} --port ${PORT} --no-access-log --proxy-headers"]
