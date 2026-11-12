FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY dist ./dist
COPY contracts ./contracts
COPY skills ./skills
COPY plugin.json mcp.json README.md LICENSE AGENTS.md ./
ENV TUBEALFRED_MVP_PORT=3000
EXPOSE 3000
CMD ["node", "dist/index.js", "serve"]
