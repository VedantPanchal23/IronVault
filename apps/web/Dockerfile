FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/core/package.json ./packages/core/
COPY packages/i18n/package.json ./packages/i18n/
COPY apps/web/package.json ./apps/web/
COPY packages ./packages
COPY apps/web ./apps/web

RUN npm install --ignore-scripts --no-audit --no-fund --workspace=apps/web --include-workspace-root \
  && npm --workspace=apps/web run build

FROM nginx:alpine

COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

ENV API_UPSTREAM=http://api:3000
EXPOSE 80
