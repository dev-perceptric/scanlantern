# ScanLantern web app (Next.js standalone). Also builds the internal agent for download from /downloads/agent.
FROM golang:1.24-bookworm AS agent
ARG AGENT_VERSION=0.1.0
WORKDIR /src
COPY agent/ ./
RUN go vet ./... && go test ./... \
    && mkdir -p /out && for target in linux/amd64 linux/arm64 windows/amd64 darwin/arm64 darwin/amd64; do \
      os="${target%/*}"; arch="${target#*/}"; ext=""; [ "$os" = windows ] && ext=".exe"; \
      CGO_ENABLED=0 GOOS="$os" GOARCH="$arch" go build -trimpath -ldflags "-s -w -X main.version=${AGENT_VERSION}" -o "/out/scanlantern-agent-$os-$arch$ext" . || exit 1; \
    done && cd /out && sha256sum scanlantern-agent-* > SHA256SUMS

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN useradd --system --uid 10001 app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=agent /out ./public/downloads/agent
USER app
EXPOSE 3000
CMD ["node", "server.js"]
