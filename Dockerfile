# syntax=docker/dockerfile:1
# Build context: the solution root (this directory).

# ---- Stage 1: build the Vite SPA (runs natively on the build host) ----
FROM --platform=$BUILDPLATFORM node:24-slim AS web
WORKDIR /src/RobotManagement.Web
COPY RobotManagement.Web/package.json RobotManagement.Web/package-lock.json ./
RUN npm ci
COPY RobotManagement.Web/ ./
RUN npm run build

# ---- Stage 2: publish the API (cross-targets the image architecture) ----
FROM --platform=$BUILDPLATFORM mcr.microsoft.com/dotnet/sdk:10.0 AS api
ARG TARGETARCH
WORKDIR /src
COPY RobotManagement/RobotManagement.csproj RobotManagement/
RUN dotnet restore RobotManagement/RobotManagement.csproj -a $TARGETARCH
COPY RobotManagement/ RobotManagement/
RUN dotnet publish RobotManagement/RobotManagement.csproj -c Release -a $TARGETARCH --no-restore -o /out
COPY --from=web /src/RobotManagement.Web/dist/ /out/wwwroot/

# ---- Stage 3: runtime ----
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
# /data holds the SQLite database (mounted as a named volume by compose).
RUN mkdir -p /data && chown $APP_UID /data
COPY --from=api /out ./
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "RobotManagement.dll"]
