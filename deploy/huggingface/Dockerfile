# Hugging Face Space: builds Oryn from GitHub so the Space repo holds only this file and README.md.
# --- fetch the source ------------------------------------------------------------------
FROM debian:bookworm-slim AS src
ARG ORYN_REPO=https://github.com/SannyDermawan/Oryn.git
ARG ORYN_REF=main
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
 && git clone --depth 1 --branch "$ORYN_REF" "$ORYN_REPO" /src

# --- build the React app -----------------------------------------------------------------
FROM node:24-slim AS web
WORKDIR /web
COPY --from=src /src/frontend/package.json /src/frontend/package-lock.json ./
RUN npm ci
COPY --from=src /src/frontend/ ./
RUN npm run build

# --- Python service (Spaces run the container as uid 1000) --------------------------------
FROM python:3.13-slim
WORKDIR /service
COPY --from=src /src/pyproject.toml ./
COPY --from=src /src/oryn oryn
RUN pip install --no-cache-dir '.[anchor]' && useradd --create-home --uid 1000 oryn
COPY --from=src /src/fixtures fixtures
COPY --from=src /src/deploy/agents.json deploy/agents.json
COPY --from=src /src/README.md ./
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
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn oryn.app:app --host ${HOST} --port ${PORT} --no-access-log --proxy-headers"]
