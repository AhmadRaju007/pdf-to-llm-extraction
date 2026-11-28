#!/usr/bin/env bash
# One-time setup of a fresh Oracle Cloud Ubuntu 24.04 VM (Ampere A1, arm64). Run as the default "ubuntu" user:
#   curl -fsSL https://raw.githubusercontent.com/<you>/<repo>/<branch>/deploy/setup-vm.sh | bash
# or after cloning: bash deploy/setup-vm.sh
set -euo pipefail

echo "==> Docker Engine + Compose plugin"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

echo "==> Open 80/443 in the VM's own firewall"
# Oracle's Ubuntu images ship iptables rules that REJECT everything except SSH, independent of the VCN security list.
for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null \
    || sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport "$port" -j ACCEPT
done
sudo iptables -C INPUT -p udp --dport 443 -j ACCEPT 2>/dev/null \
  || sudo iptables -I INPUT 6 -p udp --dport 443 -j ACCEPT
sudo apt-get install -y iptables-persistent >/dev/null 2>&1 || true
sudo netfilter-persistent save

echo "==> Swap (builds are memory-hungry on small shapes)"
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo
echo "Done. Log out and back in (for the docker group), then follow docs/deploy-oracle.md step 4."
