FROM nginx:alpine

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

# Copy custom config and site files
# security-headers.conf is included by three blocks in nginx.conf — without
# this COPY the container fails to start.
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY index.html /usr/share/nginx/html/index.html
COPY fonts/ /usr/share/nginx/html/fonts/
# 3D theme files (three.js scenes), fetched only when a teacher picks the theme.
# Only the built file ships; scenes/src/ is the source and stays out.
COPY scenes/northern-lights.v1.js /usr/share/nginx/html/scenes/northern-lights.v1.js
COPY scenes/elf-workshop.v1.js /usr/share/nginx/html/scenes/elf-workshop.v1.js
COPY scenes/santa-sleigh.v1.js /usr/share/nginx/html/scenes/santa-sleigh.v1.js
COPY scenes/nineties-lights.v1.js /usr/share/nginx/html/scenes/nineties-lights.v1.js
COPY scenes/cozy-fireplace.v1.js /usr/share/nginx/html/scenes/cozy-fireplace.v1.js
# Dino Quest, fetched only when a teacher picks it in the Themes menu.
COPY games/quiet-arcade.v1.js /usr/share/nginx/html/games/quiet-arcade.v1.js
# Icons are copied individually like everything else here — this image ships an
# explicit file list rather than the repo, so an icon left out of this block is
# an icon that exists in git and 404s in production.
COPY favicon.ico /usr/share/nginx/html/favicon.ico
COPY icon.png /usr/share/nginx/html/icon.png
COPY apple-touch-icon.png /usr/share/nginx/html/apple-touch-icon.png
# Search and share files, same rule: each one needs its own line here or it
# 404s in production while working fine under `npm run dev`.
COPY og.png /usr/share/nginx/html/og.png
COPY robots.txt /usr/share/nginx/html/robots.txt
COPY sitemap.xml /usr/share/nginx/html/sitemap.xml

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
