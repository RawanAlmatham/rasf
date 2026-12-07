# Builds the Linux installers (deb, rpm, AppImage) on Ubuntu 22.04, the same
# system as the Release workflow, from a Windows (or any) machine with Docker.
# Builds the Linux installers on one machine, without GitHub Actions; see docs/releasing.md.
#
#   docker build -t rasf-linux-build apps/desktop/scripts/linux
#   bash apps/desktop/scripts/linux/build.sh <output folder>
#
# certs/: any *.crt placed there is trusted inside the container. Some
# antivirus programs inspect secure connections with their own root
# certificate; export it from the system (public, no key) into certs/.
FROM ubuntu:22.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl git build-essential file wget xz-utils \
      libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev \
      libxdo-dev libssl-dev patchelf rpm desktop-file-utils \
    && rm -rf /var/lib/apt/lists/*
COPY certs/ /usr/local/share/ca-certificates/extra/
RUN update-ca-certificates
ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
# Node 22, the version of .nvmrc
RUN curl -fsSL https://nodejs.org/dist/v22.14.0/node-v22.14.0-linux-x64.tar.xz \
      | tar -xJ -C /usr/local --strip-components=1
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable
ENV PATH=/root/.cargo/bin:$PATH
# linuxdeploy (the AppImage tool) needs FUSE; in a container it unpacks itself instead.
ENV APPIMAGE_EXTRACT_AND_RUN=1
RUN git config --global --add safe.directory '*'
