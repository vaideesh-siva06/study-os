# StudyOS production image (Next.js standalone server). Built for Cloudflare Containers (linux/amd64), but runs anywhere Docker does:
#   docker build -t studyos .
#   docker run -p 8080:8080 -e JWT_SECRET=$(openssl rand -hex 32) studyos
#
# Public (NEXT_PUBLIC_*) settings are baked in at build time from .env.production; secrets are passed at run time.

FROM --platform=linux/amd64 node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
RUN npm ci

FROM --platform=linux/amd64 node:22-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM --platform=linux/amd64 node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=8080 \
    HOSTNAME=0.0.0.0
# The standalone output contains the server and only the node_modules it needs.
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# Uploaded files and the search index live in Supabase, not on this disk (only generated videos would use ./storage).
RUN mkdir -p storage/videos && chown -R node:node /app
USER node
EXPOSE 8080
CMD ["node", "server.js"]
