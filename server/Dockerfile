# The Depths relay (home network only). Build and run from the repo folder:
#   docker build -t depths-relay server
#   docker run -d --name depths-relay --restart unless-stopped -p <this machine's home network IP>:8097:8097 depths-relay
# Publishing on the home network IP keeps it off every other network. Never forward this port on your router.
FROM node:22-alpine
WORKDIR /app
COPY relay.js .
USER node
EXPOSE 8097
CMD ["node", "relay.js"]
