# HumaveliOS — AWS EC2 + RDS PostgreSQL Deployment Guide

This directory contains production configuration templates for hosting HumaveliOS on a single Amazon EC2 instance (Ubuntu 22.04/24.04) backed by Amazon RDS for PostgreSQL, Nginx, HTTPS, and GitHub Actions CI/CD.

## 1. AWS Infrastructure Checklist
1. **Amazon RDS for PostgreSQL**:
   - Create a PostgreSQL instance in the same VPC as EC2 (private subnets recommended).
   - Security Group inbound rule: allow TCP `5432` **only** from the EC2 Security Group.
   - Create database `humavelios` and a dedicated least-privilege application user.
2. **Amazon EC2 (Ubuntu)**:
   - Security Group inbound rules: TCP `80` and `443` from `0.0.0.0/0`; TCP `22` restricted to your admin IP / GitHub Actions runner IP (or use AWS SSM). Keep port `8000` closed publicly.
   - Install system packages:
     ```bash
     sudo apt-get update
     sudo apt-get install -y python3-venv python3-pip nginx certbot python3-certbot-nginx curl
     ```

## 2. One-Time EC2 Server Setup
1. Create directories and permissions:
   ```bash
   sudo mkdir -p /opt/humavelios/releases /etc/humavelios /var/www/certbot
   sudo chown -R ubuntu:www-data /opt/humavelios
   ```
2. Create `/etc/humavelios/backend.env` from `backend/.env.example` with your real RDS `DATABASE_URL` (`?sslmode=require`), strong `PEOPLEOS_JWT_SECRET`, and initial `PEOPLEOS_ADMIN_EMAIL` / `PEOPLEOS_ADMIN_PASSWORD`:
   ```bash
   sudo chmod 640 /etc/humavelios/backend.env
   sudo chown root:www-data /etc/humavelios/backend.env
   ```
3. Install the `systemd` service:
   ```bash
   sudo cp deploy/systemd/humavelios-backend.service /etc/systemd/system/humavelios-backend.service
   sudo systemctl daemon-reload
   sudo systemctl enable humavelios-backend
   ```
4. Allow passwordless `sudo` for the deploy user (`ubuntu`) on the specific deploy commands (e.g., `/etc/sudoers.d/humavelios-deploy`):
   ```text
   ubuntu ALL=(ALL) NOPASSWD: /bin/ln, /bin/chown, /bin/rm, /usr/bin/systemctl restart humavelios-backend, /usr/bin/systemctl reload nginx, /usr/sbin/nginx -t
   ```
5. Configure Nginx and HTTPS:
   - Copy `deploy/nginx/humavelios.conf` to `/etc/nginx/sites-available/humavelios.conf`, replace `YOUR_DOMAIN`, and enable it:
     ```bash
     sudo ln -sfn /etc/nginx/sites-available/humavelios.conf /etc/nginx/sites-enabled/humavelios.conf
     sudo rm -f /etc/nginx/sites-enabled/default
     ```
   - Issue a TLS certificate with Certbot (`sudo certbot --nginx -d YOUR_DOMAIN`), then verify `sudo nginx -t && sudo systemctl reload nginx`.

## 3. GitHub Actions Secrets
Configure these repository/environment secrets in GitHub (**Settings → Environments → `production`**):
- `EC2_HOST`: EC2 public IP or hostname
- `EC2_USER`: SSH user (e.g., `ubuntu`)
- `EC2_SSH_KEY`: Private SSH key for the deploy user
- `EC2_PORT`: Optional SSH port (defaults to `22`)
- `HEALTHCHECK_URL`: Optional external check URL (e.g., `https://your-domain.com/api/health/ready`)

Merging into `main` runs the CI verification suite first (`pytest`, `oxlint`, `vite build`) and deploys only if all checks pass.
