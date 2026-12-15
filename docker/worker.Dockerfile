# ScanLantern scan worker: Node plus naabu, testssl.sh and nuclei at pinned versions
FROM node:22-bookworm-slim

ARG NAABU_VERSION=2.8.0
ARG NUCLEI_VERSION=3.11.1
ARG TESTSSL_VERSION=v3.2.5

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl unzip git bash dnsutils procps bsdextrautils openssl libpcap0.8 iptables util-linux \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL -o /tmp/naabu.zip "https://github.com/projectdiscovery/naabu/releases/download/v${NAABU_VERSION}/naabu_${NAABU_VERSION}_linux_amd64.zip" \
    && unzip -o /tmp/naabu.zip naabu -d /usr/local/bin && rm /tmp/naabu.zip \
    && curl -fsSL -o /tmp/nuclei.zip "https://github.com/projectdiscovery/nuclei/releases/download/v${NUCLEI_VERSION}/nuclei_${NUCLEI_VERSION}_linux_amd64.zip" \
    && unzip -o /tmp/nuclei.zip nuclei -d /usr/local/bin && rm /tmp/nuclei.zip \
    && git clone --depth 1 --branch "${TESTSSL_VERSION}" https://github.com/testssl/testssl.sh.git /opt/testssl \
    && ln -s /opt/testssl/testssl.sh /usr/local/bin/testssl.sh \
    && naabu -version && nuclei -version

RUN useradd --create-home --uid 10002 scanner
USER scanner
RUN nuclei -update-templates -silent -disable-update-check || true
USER root

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY tsconfig.json ./
COPY src/lib ./src/lib
COPY worker ./worker
COPY scripts ./scripts
COPY db ./db
COPY docker/worker-entrypoint.sh /usr/local/bin/worker-entrypoint.sh
RUN chmod 755 /usr/local/bin/worker-entrypoint.sh

ENV NODE_ENV=production
ENTRYPOINT ["/usr/local/bin/worker-entrypoint.sh"]
CMD ["node_modules/.bin/tsx", "worker/index.ts"]
