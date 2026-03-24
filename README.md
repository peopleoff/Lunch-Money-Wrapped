# Lunch Money Wrapped

Spotify Wrapped, but for your monthly spending. Lunch Money Wrapped connects to your [Lunch Money](https://lunchmoney.dev) account and generates full-screen, swipeable recaps that make reviewing your finances actually enjoyable.

Built for couples and households. Self-hosted and private — your data never leaves your network.

**[Live Demo](https://peopleoff.github.io/houseview/)** (sample data)

![Lunch Money Wrapped Preview](.github/preview.gif)

## Features

### Monthly Wrapped-Style Recaps
Each month gets a series of full-screen slides you tap or click through — no spreadsheets, no dashboards.

- **Total spending** with daily averages and transaction counts
- **Per-person breakdown** — see who spent what, with individual top categories and merchants
- **Top 5 categories** ranked with bar charts and most frequent merchants
- **Biggest purchases** per person with date, category, and amount
- **Month-over-month comparison** — trending up or down, with dollar and percentage change
- **Income & savings rate** — net income, expenses, and how much you saved

### Household Support
Assign bank accounts to people in your household. Lunch Money Wrapped attributes every transaction to the right person and shows combined and individual stats side by side.

### Easy Setup
Connect your Lunch Money API key, add your household members, assign accounts — done. A setup wizard walks you through it on first launch.

### Self-Hosted
Runs on your own hardware. Docker image included, works great on a Raspberry Pi. Config persists in a Docker volume.

## Quick Start

```bash
git clone https://github.com/peopleoff/houseview.git
cd houseview
docker compose up -d
```

Open [http://localhost:7280](http://localhost:7280) and follow the setup wizard.

You'll need a [Lunch Money API key](https://my.lunchmoney.app/developers) — paste it in Settings, assign your accounts, and you're ready to go.

> **Note:** Only transactions from accounts you assign to a person will appear in recaps.

### Without Docker

```bash
git clone https://github.com/peopleoff/houseview.git
cd houseview
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Production Build

```bash
npm run build
npm run preview
```

## Tech Stack

- [Nuxt 4](https://nuxt.com) + Vue 3
- [Nuxt UI v4](https://ui.nuxt.com)
- [Tailwind CSS v4](https://tailwindcss.com)
- [Zod](https://zod.dev) for runtime validation
- [Lunch Money API v2](https://lunchmoney.dev)

## License

MIT
