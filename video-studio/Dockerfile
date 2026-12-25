FROM node:22-bookworm

# Install FFmpeg, Python edge-tts, and Chromium runtime dependencies for Remotion
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    libnss3 \
    libatk1.0-0 \
    libatk-bridge2.0-0 \
    libcups2 \
    libdrm2 \
    libxkbcommon0 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxrandr2 \
    libgbm1 \
    libasound2 \
    fonts-inter \
  && pip3 install --no-cache-dir --break-system-packages edge-tts \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY video-studio/package*.json ./video-studio/
RUN cd video-studio && npm ci

COPY skills/remotion-3d-course ./skills/remotion-3d-course
COPY video-studio ./video-studio

WORKDIR /app/video-studio
CMD ["npx", "tsx", "src/worker.ts"]
