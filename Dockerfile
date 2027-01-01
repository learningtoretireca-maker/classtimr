FROM nginx:alpine

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

# Copy custom config and site files
# security-headers.conf is included by three blocks in nginx.conf — without
# this COPY the container fails to start.
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY index.html /usr/share/nginx/html/timer/index.html
# Brings saved settings from timr.classhelpr.com. carry-over.html is served only
# at that old address, so it sits outside the web root.
COPY carry-over-reader.v1.js /usr/share/nginx/html/timer/carry-over-reader.v1.js
COPY carry-over.html /usr/share/nginx/carry-over/carry-over.html
# The "we've moved" notice, also only at the old address.
COPY moved/ /usr/share/nginx/carry-over/moved/
COPY fonts/ /usr/share/nginx/html/timer/fonts/
# 3D theme files (three.js scenes), fetched only when a teacher picks the theme.
# Only the built file ships; scenes/src/ is the source and stays out.
COPY scenes/northern-lights.v1.js /usr/share/nginx/html/timer/scenes/northern-lights.v1.js
COPY scenes/elf-workshop.v1.js /usr/share/nginx/html/timer/scenes/elf-workshop.v1.js
COPY scenes/santa-sleigh.v1.js /usr/share/nginx/html/timer/scenes/santa-sleigh.v1.js
COPY scenes/nineties-lights.v1.js /usr/share/nginx/html/timer/scenes/nineties-lights.v1.js
COPY scenes/cozy-fireplace.v1.js /usr/share/nginx/html/timer/scenes/cozy-fireplace.v1.js
# Dino Quest, fetched only when a teacher picks it in the Themes menu.
COPY games/quiet-arcade.v1.js /usr/share/nginx/html/timer/games/quiet-arcade.v1.js
# Icons are copied individually like everything else here — this image ships an
# explicit file list rather than the repo, so an icon left out of this block is
# an icon that exists in git and 404s in production.
COPY favicon.ico /usr/share/nginx/html/timer/favicon.ico
COPY icon.png /usr/share/nginx/html/timer/icon.png
COPY apple-touch-icon.png /usr/share/nginx/html/timer/apple-touch-icon.png
# Share picture, same rule: it needs its own line here or it 404s in production
# while working fine under `npm run dev`. robots.txt and the sitemap are
# classhelpr.com's.
COPY og.png /usr/share/nginx/html/timer/og.png

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
