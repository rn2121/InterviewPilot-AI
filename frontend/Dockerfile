# Multi-stage production Dockerfile for InterviewPilot AI React + Vite Frontend
# Build from repository root:
#   docker build -f frontend/Dockerfile -t interviewpilot-frontend .
FROM node:22-alpine AS build
WORKDIR /workspace/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

ARG VITE_API_BASE_URL=""
ARG VITE_GOOGLE_CLIENT_ID=""
ARG VITE_RAZORPAY_KEY_ID=""
ARG VITE_AVATAR_API_BASE_URL="/"
ARG VITE_ALLOW_DEMO_PAYMENT_SIMULATOR="false"

ENV VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID \
    VITE_RAZORPAY_KEY_ID=$VITE_RAZORPAY_KEY_ID \
    VITE_AVATAR_API_BASE_URL=$VITE_AVATAR_API_BASE_URL \
    VITE_ALLOW_DEMO_PAYMENT_SIMULATOR=$VITE_ALLOW_DEMO_PAYMENT_SIMULATOR

COPY frontend/ .
RUN npm run typecheck && npm run build

FROM nginx:1.27-alpine
RUN apk add --no-cache wget && mkdir -p /etc/nginx/snippets && rm -rf /etc/nginx/conf.d/default.conf
COPY deploy/nginx/shared_locations.inc /etc/nginx/snippets/shared_locations.inc
COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/frontend/dist /usr/share/nginx/html

EXPOSE 80 443
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:80/healthz || exit 1
CMD ["nginx", "-g", "daemon off;"]
