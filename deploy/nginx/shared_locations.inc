# Shared Nginx locations & security headers included by both HTTP (LB TLS) and direct HTTPS servers
root /usr/share/nginx/html;
index index.html;

client_max_body_size 6m;

# Security Headers
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(self), microphone=(self), geolocation=()" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;

# Compression
gzip on;
gzip_types text/plain text/css application/json application/javascript text/xml application/xml image/svg+xml;
gzip_min_length 1024;

# Immutable cache for hashed Vite build assets
location /assets/ {
    expires 365d;
    add_header Cache-Control "public, immutable";
}

# REST API Reverse Proxy -> Spring Boot Backend
location /api/ {
    proxy_pass http://interviewpilot_backend;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 60s;
    proxy_send_timeout 60s;
}

# WebSocket Proxy -> Spring Boot /ws/interviews
location /ws/ {
    proxy_pass http://interviewpilot_backend;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $connection_upgrade;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
}

# React Router SPA fallback
location / {
    try_files $uri $uri/ /index.html;
}
