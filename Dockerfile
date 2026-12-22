# Glama-compatible Dockerfile for the VideoNote MCP server (stdio transport)
FROM node:22-alpine

WORKDIR /app

# Install dependencies (including devDependencies needed for the TypeScript build)
COPY package*.json ./
RUN npm ci

# Copy source and build config, then compile
COPY tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
RUN npm run build

# Drop devDependencies to keep the image lightweight
RUN npm prune --omit=dev

ENV NODE_ENV=production

# Start the MCP server over stdio
ENTRYPOINT ["node", "dist/cli.js", "mcp"]
