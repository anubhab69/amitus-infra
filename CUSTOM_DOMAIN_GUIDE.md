# ☁️ Cloud Database, Automated Backups & Custom Domain Setup Guide

This guide covers permanent **Supabase Cloud PostgreSQL persistence**, **automated rolling backups**, and **Custom Domain + HTTPS** for **Amitus Construction**.

---

## 1. Enable Permanent Cloud Database (Zero-Cost Supabase PostgreSQL)
Without a cloud database or persistent disk, Render's free tier resets local JSON files whenever the container restarts or sleeps. Linking **Supabase** keeps every inventory entry, geo-attendance punch, worker salary, flat booking, and cash flow record 100% permanent — with **zero external npm packages**.

### Steps:
1. Sign up / log in at [supabase.com](https://supabase.com) and create a new project (region: **Mumbai `ap-south-1`** recommended for fast Agartala access).
2. Open **SQL Editor → New Query**, paste the contents of [scripts/supabase_schema.sql](scripts/supabase_schema.sql), and click **Run**.
3. Go to **Project Settings → API** and copy:
   - **Project URL** (`https://<your-ref>.supabase.co`)
   - **`service_role` secret key** *(never share or put in frontend JS)*
4. Open **Render Dashboard → `amitus-infra` → Environment** and add:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = your Supabase `service_role` key
5. Click **Save Changes & Redeploy**.
   - On startup, the server automatically seeds your clean DB structure into Supabase (or hydrates from Supabase if data already exists).
   - You can confirm status or force a sync anytime inside **Owner Portal → 💾 Backups & Cloud → ☁️ Cloud Database**.

---

## 2. Automated Scheduled Backups & One-Click Restore
The server includes a built-in backup manager ([lib/backupManager.js](lib/backupManager.js)):
- **Automatic Schedule**:
  - **Startup Snapshot**: Created automatically on boot if the latest snapshot is older than 6 hours.
  - **Daily Scheduled Snapshots**: Automatically runs at **02:00 AM IST** and **09:05 PM IST** (retaining the latest **30 local snapshots** and **7 daily cloud snapshots** when Supabase is configured).
  - **Pre-Edit Safety Point**: Automatically snapshots before database changes (throttled to max 1 per hour) and right before any **Restore** action.
- **Owner Controls**: Click **💾 Backups & Cloud** in the Owner header to:
  - Create an instant manual snapshot (`📸 Snapshot Now`)
  - Download the full sanitized JSON (`⬇ Download JSON`)
  - Restore from any historical snapshot or upload a saved `.json` file (`↩ Restore` / `📤 Restore JSON`)

---

## 3. Connect Your Custom Domain with Free HTTPS (SSL)
Point a domain such as `portal.amitusinfra.com` or `amitusinfra.com` to your Render service:

### A. DNS Records (GoDaddy / Namecheap / Cloudflare)
| Type | Name / Host | Target / Value | Notes |
|------|-------------|----------------|-------|
| **CNAME** | `portal` (or `www`) | `amitus-infra.onrender.com` | Recommended subdomain (`portal.amitusinfra.com`) |
| **A** | `@` (Apex / Root) | `216.24.57.1` | Root domain (`amitusinfra.com`) |

> **If using Cloudflare DNS:** Either set proxy status to **DNS Only (grey cloud)** while Render provisions SSL, or keep **Proxied** with SSL/TLS set to **Full (Strict)**.

### B. Render & Google Sign-In Configuration
1. In **Render Dashboard → `amitus-infra` → Settings → Custom Domains**, click **+ Add Custom Domain** and enter `portal.amitusinfra.com` (and/or `amitusinfra.com`).
2. Wait ~1–5 minutes for DNS verification and automatic **Let's Encrypt HTTPS certificate** issuance.
3. *(Optional)* In Render **Environment**, set:
   - `PORTAL_ORIGIN` = `https://portal.amitusinfra.com` (ensures WhatsApp Daily Brief links use your custom domain)
   - `CANONICAL_HOST` = `portal.amitusinfra.com`
   - `REDIRECT_TO_CANONICAL` = `true` *(enable only after SSL certificate shows "Verified" in Render)*
4. **If using Google Sign-In**, add `https://portal.amitusinfra.com` to **Authorized JavaScript origins** in Google Cloud Console → OAuth 2.0 Client ID.
