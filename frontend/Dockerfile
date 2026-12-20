# syntax=docker/dockerfile:1

# ---- deps ----
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# NEXT_PUBLIC_* values are inlined at build time. No localhost defaults: every compose file must
# pass the public API URL explicitly, so a missing value is noticed instead of shipping localhost.
ARG NEXT_PUBLIC_API_BASE_URL=""
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL
ARG NEXT_PUBLIC_AUTH_API_URL=""
ENV NEXT_PUBLIC_AUTH_API_URL=$NEXT_PUBLIC_AUTH_API_URL
ARG MEDIA_PROXY_ORIGIN="http://backend:8000"
ENV MEDIA_PROXY_ORIGIN=$MEDIA_PROXY_ORIGIN
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json next.config.ts tsconfig.json postcss.config.mjs ./
COPY messages ./messages
COPY src ./src
RUN test -n "$NEXT_PUBLIC_API_BASE_URL$NEXT_PUBLIC_AUTH_API_URL" \
      || (echo "NEXT_PUBLIC_API_BASE_URL (or NEXT_PUBLIC_AUTH_API_URL) build arg is required" && exit 1)
RUN npm run build

# ---- runtime ----
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
USER app
EXPOSE 3000
CMD ["node", "server.js"]
