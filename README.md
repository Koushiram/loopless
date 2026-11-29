<div align="center">
  <img src="public/logo.png" alt="LoopLess Logo" width="140" />
  <h1>LoopLess</h1>
  <p><strong>AI-Powered Social Expense Splitting & Global Debt Simplification</strong></p>
  <p>
    <a href="https://loopless-snowy.vercel.app"><strong>Open Live App »</strong></a>
  </p>
</div>

---

## Overview

**LoopLess** eliminates the friction and circular IOUs of shared expenses. Built for roommates, travelers, and friend groups, LoopLess combines AI receipt scanning, natural-voice expense entry, real-time multi-currency conversion, and automated debt simplification into a fast, installable web application.

---

## Key Features

### AI-Powered Expense Entry
- **AI Receipt Scanner (`/api/scan-receipt`)**: Snap or upload a receipt to automatically extract merchant details, line items, taxes, and totals using Google Gemini.
- **Speak-to-Split (`/api/speak-to-split`)**: Log shared expenses naturally with voice or plain text (e.g., *"Split $84 for dinner with Alex and Sam"*), automatically parsing participants, amounts, and split ratios.

### Smart Group & Friend Balances
- **Global Debt Simplification (`/api/global-debts`)**: Minimizes the number of transactions needed to settle up across friends and groups—breaking circular debt loops.
- **Groups & Friends Management**: Create dedicated expense groups (`/dashboard/groups`), track 1-on-1 friend balances (`/dashboard/friends`), and monitor a real-time chronological ledger (`/dashboard/activity`).
- **Multi-Currency & Live FX Rates (`/api/fx-rates`)**: Log expenses in any currency with live exchange-rate conversion for international trips.

### Financial Insights & Automated Nudges
- **Dashboard & Category Spend Analytics (`/api/dashboard-insights`, `/api/category-spend`)**: Visual breakdowns of monthly spending habits, top categories, and net owed/owing balances.
- **Automated Settlement Reminders (`/api/settlements-reminders`)**: Send timely email nudges via Resend for pending balances.
- **Spend Digests & Notifications (`/api/spend-digest`, `/api/notifications`)**: Receive periodic spending summaries and in-app activity updates.

### Security & Mobile PWA Experience
- **Verified Authentication**: Secure sign-up, login, and email verification powered by Supabase Auth (`/login`, `/signup`, `/verify`).
- **Installable Mobile App (PWA)**: Configured with a Web App Manifest and custom mobile icons so users can add LoopLess directly to their iOS or Android Home Screen.

---

## Tech Stack

- **Framework**: Next.js (App Router, React, TypeScript)
- **Styling**: Tailwind CSS
- **Database & Auth**: Supabase (PostgreSQL, Row-Level Security, Auth)
- **AI Engine**: Google Gemini API (Receipt OCR & Natural Language Parsing)
- **Transactional Email**: Resend
- **Hosting & CI/CD**: Vercel

---

## Architecture

```text
src/app/
├── (auth)/                    # Login, signup, and verification flows
├── auth/callback/             # OAuth & magic-link callback handler
├── dashboard/
│   ├── activity/              # Unified expense & settlement feed
│   ├── friends/               # 1-on-1 friend balances & history
│   ├── groups/                # Shared group ledgers & member splits
│   └── settings/              # User profile & preferences
└── api/
    ├── scan-receipt/          # Gemini Vision receipt extraction
    ├── speak-to-split/        # Natural language / voice expense parser
    ├── global-debts/          # Debt graph simplification engine
    ├── fx-rates/              # Live currency exchange rates
    ├── category-spend/        # Category-level expense aggregation
    ├── dashboard-insights/    # AI spending insights
    ├── spend-digest/          # Scheduled email summaries
    ├── settlements-reminders/ # Automated payment reminders
    └── notifications/           # In-app notification feed
