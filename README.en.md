<div align="center">

<img src="web/public/icon.svg" alt="" width="72" height="72">

# CRM Studio

**An open-source, self-hosted CRM with a built-in AI assistant, for B2B service companies that sell by project.**

[![AI: Claude, OpenAI, Gemini, DeepSeek, Ollama](https://img.shields.io/badge/AI-Claude%20%7C%20OpenAI%20%7C%20Gemini%20%7C%20DeepSeek%20%7C%20Ollama-6b4fbb)](#ai-assistant)

[Tiếng Việt](README.md) · **English**

</div>

![Overview page: monthly target progress, six months of won deals, and deals that need attention](docs/images/tong-quan.webp)

> [!NOTE]
> The interface and most documentation are in Vietnamese. Version 0.3.0 has not been formally released, so test it, including restoring from a backup, before you store real data.

## AI assistant

- **Summarize a record**, with every point linked to the note, quote, or task it came from.
- **Suggest next steps** with a reason and a time, for you to review and turn into tasks.
- **Draft a call or message script** for a given purpose and channel.
- **Turn pasted chats, emails, and meeting notes into CRM data** that you approve item by item.

Bring your own key for Claude, OpenAI, Gemini, DeepSeek, or OpenRouter, run models locally with Ollama, or use any OpenAI-compatible server.

The assistant is off by default and saves nothing until a person approves it. It sends only what the current user may see, and masks phone numbers, email addresses, and tax codes. Customer names and conversation text are still sent. You can exclude individual customers, set a monthly budget and per-user limits, and review the cost of each run.

> [!IMPORTANT]
> The AI features are tested automatically against a mock server and have not been verified with each real provider. Use the **Kiểm tra** (Test) button after you enter a key.

### Ask your CRM from Claude Code (MCP)

CRM Studio includes an MCP server at `/mcp`. Each user creates a personal token under **Kết nối công cụ AI** in the account menu, then connects:

```sh
claude mcp add --transport http crm-studio https://crm.example.com/mcp --header "Authorization: Bearer <your token>"
```

Access is read-only and limited to what that user may see. Phone numbers, email addresses, and tax codes are masked; names and conversation text are not. It is off by default. Administrators can turn it on, set a daily row limit, review the call log, and revoke tokens.

## Features

- **Today**: overdue and upcoming tasks, quotes awaiting a reply, and customers with nothing scheduled.
- **Deals at risk**: rule-based alerts for quiet deals, unanswered quotes, passed close dates, and stalled stages, with the reason shown. No AI needed.
- **Overview and monthly targets**: progress per person, team, and company, limited to what each user may see.
- **Deals**: Kanban board and list, stage history, quote versions, win and loss reasons.
- **Leads and customers**: duplicate warnings, assignment, sharing, files, and handover when someone leaves.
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
