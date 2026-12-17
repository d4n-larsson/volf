# The web client: static files from public/, and voltaire's API proxied (nginx.conf).
FROM nginx:1.31.10-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY public/ /usr/share/nginx/html/
