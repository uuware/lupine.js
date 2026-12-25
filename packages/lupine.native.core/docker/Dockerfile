# Everything to build Android and Windows apps, on any computer with Docker: `npx lupine-native docker <platform> ...`.
# Building this image accepts the licenses of the Android SDK (https://developer.android.com/studio/terms).
FROM node:22-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends cmake openjdk-17-jdk-headless \
  && rm -rf /var/lib/apt/lists/*

ENV ANDROID_HOME=/opt/android
ARG TOOLS=commandlinetools-linux-16111833_latest.zip
# another version: its SHA-256 is on https://developer.android.com/studio#command-line-tools-only
ARG TOOLS_SHA256=0877a1d048fe4a24efe2eff536ca4223f7adeb58648bb81909d33c446918cfa8
RUN mkdir -p $ANDROID_HOME/cmdline-tools && cd $ANDROID_HOME \
  && curl -sSfLo tools.zip https://dl.google.com/android/repository/$TOOLS && echo "$TOOLS_SHA256  tools.zip" | sha256sum -c - && unzip -q tools.zip && rm tools.zip \
  && mv cmdline-tools latest && mkdir cmdline-tools && mv latest cmdline-tools/ \
  && yes | cmdline-tools/latest/bin/sdkmanager --licenses > /dev/null \
  && cmdline-tools/latest/bin/sdkmanager "ndk;27.1.12297006" "cmake;3.22.1" "platforms;android-36" "build-tools;36.0.0" "platform-tools" > /dev/null

# engines, compilers and Gradle's cache: in a volume, built and downloaded once
ENV LUPINE_DEPS=/cache/lupine-native HOME=/cache/home GRADLE_USER_HOME=/cache/gradle
COPY entry.sh /usr/local/bin/lupine-entry
ENTRYPOINT ["bash", "/usr/local/bin/lupine-entry"]
