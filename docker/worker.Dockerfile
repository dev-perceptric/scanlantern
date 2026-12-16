# ScanLantern scan worker: Node plus subfinder, naabu, nmap, OWASP ZAP, testssl.sh and nuclei at pinned versions,
# and Chromium for PDF reports
FROM node:22-bookworm-slim

ARG NAABU_VERSION=2.8.0
ARG NUCLEI_VERSION=3.11.1
ARG SUBFINDER_VERSION=2.17.0
ARG TESTSSL_VERSION=v3.2.5
ARG ZAP_VERSION=2.17.1

RUN mkdir -p /usr/share/man/man1 && apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl unzip git bash dnsutils procps bsdextrautils openssl libpcap0.8 iptables iproute2 util-linux nmap openjdk-17-jre-headless \
      chromium fonts-liberation fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL -o /tmp/naabu.zip "https://github.com/projectdiscovery/naabu/releases/download/v${NAABU_VERSION}/naabu_${NAABU_VERSION}_linux_amd64.zip" \
    && unzip -o /tmp/naabu.zip naabu -d /usr/local/bin && rm /tmp/naabu.zip \
    && curl -fsSL -o /tmp/nuclei.zip "https://github.com/projectdiscovery/nuclei/releases/download/v${NUCLEI_VERSION}/nuclei_${NUCLEI_VERSION}_linux_amd64.zip" \
    && unzip -o /tmp/nuclei.zip nuclei -d /usr/local/bin && rm /tmp/nuclei.zip \
    && curl -fsSL -o /tmp/subfinder.zip "https://github.com/projectdiscovery/subfinder/releases/download/v${SUBFINDER_VERSION}/subfinder_${SUBFINDER_VERSION}_linux_amd64.zip" \
    && unzip -o /tmp/subfinder.zip subfinder -d /usr/local/bin && rm /tmp/subfinder.zip \
    && git clone --depth 1 --branch "${TESTSSL_VERSION}" https://github.com/testssl/testssl.sh.git /opt/testssl \
    && ln -s /opt/testssl/testssl.sh /usr/local/bin/testssl.sh \
    && naabu -version && nuclei -version && subfinder -version && nmap --version

RUN curl -fsSL -o /tmp/zap.zip "https://github.com/zaproxy/zaproxy/releases/download/v${ZAP_VERSION}/ZAP_${ZAP_VERSION}_Crossplatform.zip" \
    && unzip -q /tmp/zap.zip -d /opt && rm /tmp/zap.zip \
    && mv "/opt/ZAP_${ZAP_VERSION}" /opt/zap && ln -s "/opt/zap/zap-${ZAP_VERSION}.jar" /opt/zap/zap.jar \
    && java -version 2>&1 | head -1 && test -f /opt/zap/zap.jar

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
COPY docker/gvm-egress.sh /usr/local/bin/gvm-egress.sh
RUN chmod 755 /usr/local/bin/worker-entrypoint.sh /usr/local/bin/gvm-egress.sh

ENV NODE_ENV=production CHROMIUM_PATH=/usr/bin/chromium
ENTRYPOINT ["/usr/local/bin/worker-entrypoint.sh"]
CMD ["node_modules/.bin/tsx", "worker/index.ts"]
