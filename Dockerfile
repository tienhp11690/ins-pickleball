# Multi-stage Dockerfile for deploying the Dart + SQLite backend with zero external DB service.
FROM dart:stable AS build
WORKDIR /app

COPY pubspec.yaml pubspec.lock* ./
RUN dart pub get

COPY lib ./lib
COPY bin ./bin
COPY public ./public

RUN dart compile exe bin/server.dart -o /app/server_bin

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libsqlite3-0 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY --from=build /app/server_bin /app/server_bin
COPY --from=build /app/public /app/public

ENV HOST=0.0.0.0
ENV PORT=8080
ENV DATA_DIR=/data
ENV PUBLIC_DIR=/app/public

VOLUME ["/data"]
EXPOSE 8080

CMD ["/app/server_bin"]
