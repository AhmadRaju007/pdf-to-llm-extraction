# Deploy on one Oracle Cloud VM

Not verified: these steps were written from `docker-compose.prod.yml`, `deploy/Caddyfile`, `deploy/setup-vm.sh` and
`deploy/prod.env.example`, and were not run on a VM. The one thing checked is that the merged compose file parses
(`docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file deploy/prod.env.example config`, with
`DOMAIN` set).

What the override changes: Caddy is the only published service (80 and 443, HTTPS from Let's Encrypt), the web app
calls the API on the same origin under `/api`, the api and web ports are no longer published, and the API trusts the
proxy (`TRUST_PROXY=uniquelocal`) so throttling counts real client addresses.

There is still no auth. Anyone with the URL can upload, review and retry, and every upload spends tokens on the
configured key. `deploy/prod.env.example` therefore sets a strict throttle (20 POSTs per hour per client and route)
and a lower `MAX_DOCUMENT_CHARS`; set a monthly spend limit on the key as well.

## Steps

1. Create the VM: Ubuntu 24.04 on an Ampere A1 shape (arm64), with a public IPv4 address.
2. In the VM's VCN security list, add ingress rules for TCP 80, TCP 443 and UDP 443 from `0.0.0.0/0`.
3. SSH in as `ubuntu`, clone the repository and run the one-time setup, then log out and back in (for the `docker`
   group):

   ```sh
   git clone <repository url> lomi && cd lomi
   bash deploy/setup-vm.sh      # Docker, ports 80/443 in the VM's own firewall, 4 GB swap
   ```

4. Configure and start:

   ```sh
   cp deploy/prod.env.example deploy/prod.env    # gitignored; never commit it
   # set DOMAIN (no domain of your own: 129.1.2.3 -> 129-1-2-3.sslip.io) and LLM_API_KEY
   docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file deploy/prod.env up -d
   ```

   The first `up` builds every image on the VM, then `migrate` seeds the three fixtures and the worker extracts them.

5. Check: `https://<DOMAIN>/api/health` answers 200 and `https://<DOMAIN>/` shows the document list.

## Operating it

- After editing `deploy/prod.env`, run the same `up -d` command again; `restart` does not reload it.
- Update: `git pull`, then the same `up -d` command (`pull_policy: build` rebuilds from source).
- Logs: add `logs -f api worker caddy` to the same `-f ... --env-file ...` prefix.
- Postgres data is in the `pgdata` volume on the VM and is not backed up.
