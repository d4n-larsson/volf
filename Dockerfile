# voltaire as one static executable, built by the vo that vo.packages pins (checked against its
# release's SHA256SUMS). The CA bundle is only for VOLTAIRE_DB_TLS=true.
FROM alpine:3.24 AS build
WORKDIR /src
COPY src/vo.packages .
RUN set -eu; v=$(awk '$1 == "vo" { print $2 }' vo.packages); a=vo-linux-$(uname -m); \
    cd /tmp; \
    for f in "$a" SHA256SUMS; do \
        for i in 1 2 3 4 5; do \
            wget -q -O "$f" "https://github.com/d4n-larsson/volang/releases/download/v$v/$f" && break; \
            [ "$i" -lt 5 ] || exit 1; sleep 3; \
        done; \
    done; \
    grep " $a\$" SHA256SUMS | sha256sum -c -s; \
    install "$a" /usr/local/bin/vo
COPY src/ .
RUN vo test main.vo && vo build main.vo -o /voltaire

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /voltaire /voltaire
EXPOSE 8090
ENTRYPOINT ["/voltaire"]
