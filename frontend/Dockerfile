# Shared Node stage for development and production builds.
FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .

FROM base AS dev
ENV NODE_ENV=development
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]

FROM base AS builder
ARG VITE_API_BASE_URL=/api
ARG VITE_AUTH_REFRESH=storage
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_AUTH_REFRESH=${VITE_AUTH_REFRESH}
RUN npm run build

FROM nginx:1.27-alpine AS prod
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=builder /app/dist /usr/share/nginx/html
# Backend origin for /api and /files. Override at run time, e.g. -e API_UPSTREAM=http://api:8000.
ENV API_UPSTREAM=http://api:8000
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
