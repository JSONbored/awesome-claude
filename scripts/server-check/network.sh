#!/usr/bin/env bash
# Makes the network for the containers of check.mjs. It leads to the internet and nowhere else.
set -euo pipefail

# Not to each other.
docker network create --subnet 172.30.0.0/24 -o com.docker.network.bridge.enable_icc=false server-check
# Not to the machines around this one, not to its cloud's own addresses, and not to this one.
for range in 10.0.0.0/8 100.64.0.0/10 168.63.129.16/32 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16; do
  sudo iptables -I DOCKER-USER -s 172.30.0.0/24 -d "$range" -j DROP
done
sudo iptables -I INPUT -s 172.30.0.0/24 -j DROP
