# hyperlocal-os

**A standalone, global, 100% Free & Open-Source Voice-First Hyperlocal Commerce OS & AI Agent Skill.**

`hyperlocal-os` empowers neighborhood merchants, micro-retailers, and local delivery networks worldwide with voice-driven inventory (single & multi-item batching), real-time WebSocket order dispatch, digital khata ledgers, regional tax compliance (Saudi ZATCA Phase-1 TLV QR & India GST CGST/SGST), an offline-first multi-language LTR/RTL Next.js PWA, and an interoperable Model Context Protocol (MCP) + Agensi.io Agent Skill package—built strictly on open-source tools with zero vendor lock-in.

---

## Key Capabilities

- **4 Adaptive Role Views (`http://localhost:3002`)**:
  - **Customer Super-App**: Interactive OpenStreetMap (Leaflet), verified & license shop badges, 1-tap Cart & Checkout with regional tax breakdown, *Repeat Last Order*, and 1-click *Order via WhatsApp*.
  - **Merchant Voice OS**: Live Voice-Orb-synced Inventory & Services, real-time WebSocket incoming order chimes + TTS readout, Digital Khata ledger with WhatsApp reminders, Smart Demand-Gap Alerts, and *Printable Counter QR Standee* with ZATCA Phase-1 TLV Base64 / India GST breakdown.
  - **Rider Live Radar**: Real-time delivery queue with pickup shop pins, landmark/short-address drop-offs, delivery + surge fee earnings, and 1-tap *Picked Up → Delivered* progression.
  - **Global Admin HQ**: Live GMV, platform commission revenue, active shops count, *Missed Searches Radar*, and 1-click *Reset Global Demo Data*.
- **Multilingual Voice AI & Offline-First PWA**: Supports **English, Hindi/Hinglish, and Arabic** (single & multi-item batch commands) with 100% offline deterministic fallback, optional Ollama/Groq LLM parsing, Service Worker caching (`/sw.js`), and automatic offline voice-queue sync.
- **Global Multi-Country Presets**: Instant **RTL/LTR** layout switching and native `Intl.NumberFormat` currency/tax formatting across `SA` (SAR / 15% VAT / RTL), `IN` (₹ / 5% GST / LTR), `US` ($ / 8% Sales Tax), `GB` (£ / 20% VAT), `EU` (€ / 19% VAT), and `AE` (AED / 5% VAT / RTL).
- **Security & Agent Interoperability**: Role-based OTP + HS256 JWT auth, IP rate-limiting middleware, HMAC-SHA256 webhook signing, stdio MCP server (`backend/mcp_server.py`), and `agentskills.io`-compliant Agensi.io skill package.

---

## Workspace Structure

```text
hyperlocal-os/
├── backend/                                # FastAPI (:8002), SQLite/PostgreSQL, WebSockets, Auth, ZATCA/GST, MCP Server
│   ├── tests/test_api.py                   # Automated unittest + TestClient suite
│   └── Dockerfile
├── frontend/                               # Next.js App Router PWA (:3002) with LTR/RTL, Leaflet OSM, Voice Orb, SW
│   └── Dockerfile
├── agensi-skill-package/
│   └── hyperlocal-commerce-os/             # Official Agensi.io Agent Skill Package (agentskills.io spec)
│       ├── SKILL.md
│       ├── scripts/                        # Zero-dep stdlib CLI tools
│       ├── references/                     # API & Database docs
│       └── assets/                         # Multilingual sample commands & region presets
├── .github/workflows/ci.yml                # GitHub Actions CI (backend tests + frontend build)
├── .env.example                            # Environment configuration template
├── docker-compose.yml                      # Full-stack FOSS container orchestration (:8002 + :3002 + Postgres + Ollama)
├── start.py                                # Cross-platform launcher (Windows/macOS/Linux)
├── LICENSE                                 # MIT License
└── README.md
```

---

## Quick Start

### 1. Run Locally (Cross-Platform — Backend `:8002` + Frontend `:3002`)

```bash
python start.py
```

Available modes:
- `python start.py` (or `--mode dev`) — Launches FastAPI backend (`http://localhost:8002`) and Next.js PWA (`http://localhost:3002`) together.
- `python start.py --mode backend` — FastAPI + WebSocket backend only (`http://localhost:8002/docs`).
- `python start.py --mode frontend` — Next.js PWA frontend only (`http://localhost:3002`).
- `python start.py --mode mcp` — Starts the MCP JSON-RPC stdio server.
- `python start.py --mode docker` — Launches PostgreSQL, Backend (`:8002`), and Frontend (`:3002`) via Docker Compose (add `--with-ai` for local Ollama).

### 2. Run Backend Tests

```bash
python -m unittest discover -s backend/tests -v
```

### 3. Run Agensi.io Skill CLI

```bash
python agensi-skill-package/hyperlocal-commerce-os/scripts/search_shops.py --region SA
```

---

## License

MIT License — see [LICENSE](LICENSE) for details.
