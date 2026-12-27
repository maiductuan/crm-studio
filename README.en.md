<div align="center">

<img src="web/public/icon.svg" alt="" width="72" height="72">

# CRM Studio

**An open-source, self-hosted CRM for B2B service companies that sell by project.**

[Tiếng Việt](README.md) · **English**

</div>

![Overview page: monthly target progress, six months of won deals, and deals that need attention](docs/images/tong-quan.webp)

> [!NOTE]
> The interface and most documentation are in Vietnamese. Version 0.2.0 has not been formally released, so test it, including restoring from a backup, before you store real data.

## Features

- **Today**: overdue and upcoming tasks, quotes awaiting a reply, and customers with nothing scheduled.
- **Overview and monthly targets**: progress per person, team, and company, limited to what each user may see.
- **Deals**: Kanban board and list, stage history, quote versions, win and loss reasons.
- **Leads and customers**: duplicate warnings, assignment, sharing, files, and handover when someone leaves.
- **Optional AI assistant**: summaries with sources, next steps, call scripts, and data entry from pasted text. It is off by default, uses your own API key, and saves nothing until a person approves it. Works with Claude, OpenAI, Gemini, DeepSeek, OpenRouter, Ollama, and compatible servers.
- **Access control**: every API route must declare who may call it, or the server will not start.
- **Data**: CSV import with preview, CSV export by permission, verified backup and restore, and a signed `deal.won` webhook.

No telemetry, license key, or vendor account.

| Deals | Deal details with the AI assistant |
|---|---|
| ![Deals board](docs/images/co-hoi.webp) | ![Deal details](docs/images/chi-tiet.webp) |

<sub>Screenshots use fictional demo data. The AI text shown is a sample reply, not output from a real model.</sub>

## Quick start

Requires Node.js 24 or later. PostgreSQL and Docker are not needed.

```sh
git clone https://github.com/maiductuan/crm-studio.git
cd crm-studio
npm ci
npm run dev -- --seed
```

Open http://localhost:5173 and sign in with an account from `.data/demo-accounts.txt`.

## Production

Requires Docker Compose and a domain pointing to your server.

```sh
cp .env.example .env      # set POSTGRES_PASSWORD, APP_URL, APP_DOMAIN
docker compose --profile https up -d --build
docker compose run --rm tools node server/cli/create-admin.ts --email you@company.com --name "Your Name" --business
```

See the [operations guide](docs/VAN-HANH.md) (Vietnamese) for backups, upgrades, AI setup, and permissions.

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), and report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License

[Apache-2.0 with additional conditions](LICENSE). You may use, modify, sell and host it, and you do not have to publish your changes, provided that you:

- keep the visible "Xây dựng từ CRM Studio" (Built with CRM Studio) link to this repository, on the sign-in page and inside the app;
- include `LICENSE` and `NOTICE` when you redistribute it.

Because of the attribution condition, this is not plain Apache-2.0 and is not an OSI-approved license.
