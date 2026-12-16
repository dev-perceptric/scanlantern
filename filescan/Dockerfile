# Internal file scan service. Talks to clamd; holds YARA rules and the adult image model.
FROM python:3.12-slim-bookworm
ARG MODEL_URL=https://huggingface.co/AdamCodd/vit-base-nsfw-detector/resolve/8587de998f441aac03fdd57a85d2e4cb808c7d64/onnx/model_quantized.onnx
RUN apt-get update && apt-get install -y --no-install-recommends libmagic1 curl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
RUN mkdir -p /models /rules && curl -fsSL --retry 3 -o /models/nsfw.onnx "$MODEL_URL"
COPY *.py ./
RUN python -m unittest -q test_checks \
    && python -c "import yara; yara.compile(source='import \"pe\" import \"hash\" import \"dotnet\" rule t { condition: true }')"
RUN useradd --system --uid 10002 scan && chown -R scan /rules
USER scan
ENV PYTHONUNBUFFERED=1
EXPOSE 8080
CMD ["python", "server.py"]
