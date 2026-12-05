# ═══════════════════════════════════════════════════════════════
# AttendX AI — frontend image (Next.js 16 standalone)
#
# Build from the repository ROOT (so frontend/ resolves):
#   docker build -f frontend/Dockerfile -t attendx-frontend .
#
# BACKEND_URL is baked into the build because next.config.ts rewrites
# are evaluated at build time for standalone output.
# ═══════════════════════════════════════════════════════════════
FROM node:20-alpine AS deps
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci || npm install

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY frontend/ .
ARG BACKEND_URL=http://backend:8000
ENV BACKEND_URL=$BACKEND_URL \
    NEXT_TELEMETRY_DISABLED=1
# package.json build script produces the standalone bundle
# (.next/standalone + static + public already copied inside)
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    NEXT_TELEMETRY_DISABLED=1

# Standalone server (package.json build already placed static+public
# inside .next/standalone; the extra COPYs keep the conventional layout)
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public

EXPOSE 3000
CMD ["node", "server.js"]
