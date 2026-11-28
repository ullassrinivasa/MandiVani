# MandiVani (ಮಂಡಿವಾಣಿ)

**MandiVani** is a voice-first APMC mandi patti (settlement bill) generator built for Karnataka commission agents and wholesale agricultural yards. It supports English, Kannada, and Hindi code-switched voice or text commands, performs all settlement math deterministically in code, tracks farmer advances and buyer ledgers, and exports bills to PDF, Excel (CSV), and WhatsApp receipts.

## Quick Start

Run with Docker: `docker compose up`, then open http://localhost:3000

No `.env` file or `GEMINI_API_KEY` is required to boot and use the app.

## Features

- **Code-Switched Voice & Text Entry**: Understands English, Kannada, and Hindi mandi terms (`avara`, `ge hogide`, `mattu`, `cut maadu`, `kat`, `jama`, `hamali`, `tulai`, `dalali`, `quintal`, `kg`) plus digits with commas and multilingual number words.
- **Instant Field Corrections**: Edit individual bill fields via voice/text (e.g., `"make hamali 450"`, `"rate 1900"`) or the inline bill editor without re-entering the lot.
- **Deterministic Settlement Engine**: Computes Gross = `quantity × rate`, then subtracts Dallali (including APMC Cess), Hamali (optional farmer or buyer payer), Tulai/Tuka, other deductions, and advances — always rounded to 2 decimal places in TypeScript, never by an LLM.
- **Buyer Ledger & Not-Sold Tracking**: Register buyers, switch companies or Sold/Not-Sold status anytime, track bags/quintals/amounts per buyer, and finalize Not-Sold lots.
- **Offline-First Exports**: Download single pattis, date-range farmer ledgers, buyer summaries, and per-buyer statements as **PDF** or **Excel (CSV)**, plus formatted WhatsApp receipts.

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Vite, Lucide Icons, jsPDF + AutoTable
- **Backend**: Node.js 22, Express (`server.ts` + `/api/index.ts`)
- **AI (Optional)**: `@google/genai` (server-side only in `/api/index.ts`)
- **Testing**: `tsx --test` with Node built-in `node:test` & `node:assert`

## How Voice Works Without Keys

MandiVani runs 100% locally with zero API keys:

1. **Speech Input**: Uses the browser's built-in Chrome Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) when available, a configurable **Wispr Flow AI** launch link, or the **text input box** right beside the mic button (including a **Load sample** button for instant testing).
2. **Offline Rule-Based Parser (`src/lib/offlineParser.ts`)**: When `GEMINI_API_KEY` is not set (or Gemini is unreachable), `/api/index.ts` returns `{ keyMissing: true, message: "Gemini key not set, using offline parser" }` cleanly without errors, and the app automatically switches to the local rule-based parser while showing a small `"Gemini key not set, using offline parser"` banner.

## Optional Gemini Key Setup

To enable server-side Gemini multimodal parsing:

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Add your key in `.env` (or pass `GEMINI_API_KEY=...` when running `docker compose up`):
   ```env
   GEMINI_API_KEY=your_key_here
   ```
3. Restart the server. `GEMINI_API_KEY` stays strictly on the server (`/api/index.ts`) and is never bundled into browser code.

## Dependencies and Fallbacks

| Capability | Primary | Fallback (Zero Cost / Offline) | Paid Service Required? |
| :--- | :--- | :--- | :--- |
| **Speech-to-Text** | Chrome Web Speech API (`SpeechRecognition`) / Wispr Flow AI link | Text input box directly beside the mic button + **Load sample** | No |
| **Command Extraction** | Server-side Gemini (`@google/genai` in `/api/index.ts`) | Rule-based offline parser (`src/lib/offlineParser.ts`) | No |
| **Settlement Math** | Deterministic TypeScript engine (`src/utils/calculations.ts`) | Always deterministic local code (never AI) | No |
| **Storage & Exports** | Browser `localStorage` + `jsPDF` / CSV downloads | Always local offline-capable | No |
