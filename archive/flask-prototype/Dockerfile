FROM python:3.13-slim
WORKDIR /service
COPY requirements.txt requirements.lock ./
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home oryn
COPY server.py evaluator.py agent_worker.py ./
COPY fixtures fixtures
COPY web web
USER oryn
ENV PORT=8080
EXPOSE 8080
HEALTHCHECK CMD python -c "import urllib.request,os;urllib.request.urlopen('http://127.0.0.1:'+os.getenv('PORT','8080')+'/healthz',timeout=2)"
CMD ["sh","-c","exec waitress-serve --listen=0.0.0.0:${PORT} --threads=8 --max-request-body-size=307200 server:app"]