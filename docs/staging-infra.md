# Isolated real-FHE staging preparation

**Prepared, not executed.** `tools/staging-prep/infra.ps1` defaults to Plan and
prints command arguments only. It never uses the live keeper, VM or disks.

Create a **new staging-only Secret Manager secret/version** containing the separately
generated staging keeper. Never substitute the live keeper or live backup secret.
The funding/deployment tools and their spending limits are separate responsibilities.

The script creates a dedicated e2-small (2 GB) VM, 20 GB standard boot disk, service
account, custom VPC/subnet and two ingress rules. Only that account gets repository
reader on `ciphex` and Secret Accessor on the named new staging secret. No project
role or live-secret grant is added. IAM `cloud-platform` scope is constrained by
those resource-level permissions. No user is automatically added to Docker group.

The VM has an ephemeral external IPv4 for outbound Debian/Docker, Sepolia and FHE
services. Ingress permits only IAP range `35.235.240.0/20` to TCP22 at priority100;
priority101 denies all other ingress to its unique tag. A dedicated VPC avoids
default-allow-ssh/internal rules. Before use inspect effective hierarchical firewall
policies, which may take precedence. No app port is opened in GCP. [IAP TCP forwarding](https://docs.cloud.google.com/iap/docs/using-tcp-forwarding)

Bootstrap uses Debian12 and Docker's official signed apt repository. It pulls the
exact candidate digest, logs out the temporary registry token, reads only the new
staging secret version into `/run/ciphex-staging/keeper` (tmpfs,0400,UID1000), and
creates separate staging state directories. It does **not** start the app.
No key value is included in metadata, CLI arguments or expected log output.
[Docker Debian installation](https://docs.docker.com/engine/install/debian/)

## Review and create

Resolve an exact official image name and review the plan before applying:

```powershell
gcloud compute images describe-from-family debian-12 --project=debian-cloud --format='value(name)'
pwsh -File tools/staging-prep/infra.ps1 -SecretName ciphex-staging-keeper-release -SecretVersion 1
# Replace DEBIAN_IMAGE with the exact returned debian-12-bookworm-v... name.
pwsh -File tools/staging-prep/infra.ps1 -Action Create -Apply -SecretName ciphex-staging-keeper-release -SecretVersion 1 -DebianImage DEBIAN_IMAGE
```

Create fails on resource-name collisions; it does not silently adopt existing
resources. On partial failure inspect the uniquely named staging resources before
retrying/cleaning up. Operator needs permission to create VM/VPC/firewall/SA, grant
the two resource bindings, act as the new SA, use IAP and OS Login. These operator
permissions are prerequisites; the script does not grant them.

Inspect serial bootstrap output for `STAGING_BOOTSTRAP_READY` (no secret output),
effective firewall rules and the staging keeper's derived public address before
funding. Run the exact candidate app/preview container on **127.0.0.1 only**, with
staging state, staging keeper and independent contracts. Do not copy production
environment/manifests. Keep memory limits below VM capacity; 2 GB requires monitoring
and is not a promise that parallel FHE jobs fit.

```powershell
gcloud compute instances get-effective-firewalls ciphex-staging-release --project=claoo-ciphex-v7 --zone=us-central1-a
gcloud compute ssh ciphex-staging-release --project=claoo-ciphex-v7 --zone=us-central1-a --tunnel-through-iap -- -N -L 18882:127.0.0.1:18869
```

The application still validates its own origin; configure the staging preview to
the tunnel's intended origin, preserving its Host/Origin checks. Do not weaken them
to work around the tunnel. Browser testing uses the tunnel, not the public IP.

## Cost and cleanup

Compute, disk and external IP incur charges; test-chain gas also consumes the
separate funded staging balance. No dollar estimate is asserted. Automatic STOP
after24h bounds a forgotten run but **does not delete the disk or eliminate all
charges**. Stop sooner when idle. Export encrypted state/receipts and handle any
remaining staging funds before deletion; never print the key in this process.

```powershell
pwsh -File tools/staging-prep/infra.ps1 -Action Cleanup -SecretName ciphex-staging-keeper-release -SecretVersion 1
# After reviewing exact resource names and preserving needed evidence:
pwsh -File tools/staging-prep/infra.ps1 -Action Cleanup -Apply -SecretName ciphex-staging-keeper-release -SecretVersion 1
```

Cleanup deletes only the named staging VM/auto-delete boot disk, its two firewall
rules, subnet/VPC, the two IAM bindings and its service account. It intentionally
keeps the staging secret and on-chain contracts; disable/destroy the secret version
separately after funds and evidence are resolved. It never removes live resources.
