# Etihad Town — One Inbox (AI Operations & Registry Portal)

An agentic AI operations inbox built for **Etihad Town** that ingests WhatsApp messages (English & Roman Urdu), voice notes, receipt/deposit slip images, bank SMS, and emails—grounds entities against PostgreSQL via tool calling, routes structured records to all 6 departments, and requires human staff confirmation before saving or updating the Plot Registry.

---

## Live Demo

- **Web App (Vercel)**: https://etihad-town-ai-inbox-manager.vercel.app/
- **Backend API (Render)**: https://etihad-town-ai-inbox-manager.onrender.com
- **API Docs (Swagger)**: https://etihad-town-ai-inbox-manager.onrender.com/docs

---

## Test Login Credentials

All test accounts use the password **`etihad123`** (also available as 1-click **Quick Department Access** buttons on the sign-in page):

| Role / Department | Email | Password |
|---|---|---|
| **Inbox Ops Admin (All Departments)** | `admin@etihadtown.com.pk` | `etihad123` |
| **Sales** | `sales@etihadtown.com.pk` | `etihad123` |
| **Finance** | `finance@etihadtown.com.pk` | `etihad123` |
| **Recovery** | `recovery@etihadtown.com.pk` | `etihad123` |
| **Customer Service and Complaints** | `support@etihadtown.com.pk` | `etihad123` |
| **Marketing and Leads** | `marketing@etihadtown.com.pk` | `etihad123` |
| **File Transfer and Possession** | `transfer@etihadtown.com.pk` | `etihad123` |

---

## Key Features

### 1. Multimodal Intake (Text, Voice Notes & Receipt Images)
- **English & Roman Urdu**: Understands Pakistani real-estate terminology (`marla`, `lac`/`lakh`, `crore`, `token`, installment plans) and handles spoken self-corrections (e.g., *"Block C mein... nahi nahi, Block D mein"*).
- **Audio & Image Support**: Upload audio files or record voice notes directly in the browser (`MediaRecorder`), or attach deposit slips / payment receipts for OCR extraction.

### 2. 6-Department Routing & Multi-Intent Splitting
- Routes to: **Sales**, **Finance**, **Recovery**, **Customer Service and Complaints**, **Marketing and Leads**, and **File Transfer and Possession**.
- A single message containing multiple requests (e.g., a late-fee dispute + a street-light complaint) is automatically split into separate department draft records.

### 3. Database Tool Grounding & Follow-Up Questions
- Before proposing a record, the agent calls read-only PostgreSQL lookup tools (`lookup_plot`, `lookup_owner`, `lookup_dealer`, `lookup_dues`, `search_plots`) and displays the full **Verification Log** in the UI.
- **No Guessing**: If required fields (such as `plot_number`, `client_name`, `client_phone`, `total_price_pkr`, or `token_amount_pkr`) are missing or ambiguous, the agent marks the draft as **Needs Clarification**, asks a targeted follow-up question, and lets staff submit the answer to re-run and complete the draft.

### 4. Human-in-the-Loop Approval Gate & Plot Registry State Machine
- Nothing is saved to **Confirmed Records** (`department_records`) or mutated in **Plot Registry** (`plots`, `owners`) until an authenticated staff member reviews, edits if needed, and clicks **Confirm & Save**.
- **Strict Registry Write Rules**:
  - Only state-changing **Sales** (`plot_booking`, `cancellation`) and **File Transfer and Possession** (`file_transfer`, `possession_handover`) records can mutate `plots` / `owners`.
  - Plot transitions are validated server-side (`available → booked`, `booked → available`, `booked/sold → transferred`, `sold/transferred → possession_handed_over`). Missing plots or invalid transitions are blocked with an on-screen popup.
  - Non-state-changing messages (complaints, payment promises, finance disputes, inquiries) link to the plot by ID without altering plot status.
- **Cross-Section Sync**: Editing or deleting a Confirmed Record automatically syncs back to the Inbox draft and updates the linked Plot Registry owner details.

### 5. Resilient 3-Tier AI Pipeline & Load Reduction
- **Bank SMS Fast-Path**: Structured bank alerts are parsed deterministically with regex and grounded in PostgreSQL with **0 LLM calls**.
- **Deduplication Cache**: Identical repeated text messages hit an in-memory SHA-256 TTL cache (0 LLM calls).
- **3-Tier Fallback**:
  1. **Primary**: Google Gemini (`gemini-3.5-flash-lite`) with dynamic `thinking_level` (`minimal` / `low`) and `thought_signature` preservation.
  2. **Secondary Cloud Fallback**: Groq (`llama-3.3-70b-versatile`) in JSON mode if Gemini fails or rate-limits.
  3. **Zero-LLM Deterministic Fallback**: Regex + keyword classifier so no incoming message is ever dropped.

### 6. Prompt-Injection Defense
- Untrusted message content is wrapped in `<untrusted_message>` delimiters.
- The agent has zero write/approval tools, validates outputs against strict Pydantic schemas, and flags any detected override attempts in the UI.

### 7. MCP Server (`mcp_server/server.py`)
- Exposes `lookup_plot`, `lookup_owner`, `lookup_dealer`, `lookup_dues`, and `search_plots` via **FastMCP** (`stdio` and `streamable-http` on port `8001`).

### 8. Evaluation Suite (`backend/app/evals/`)
- Includes 10 curated test cases (`test_cases.json`) covering all 5 brief examples, missing-info follow-ups, bank SMS, and prompt-injection attacks (`POST /api/evals/run`).

---

## Architecture

- **Frontend**: Next.js 15 (App Router, TypeScript, Tailwind CSS) — deployed on **Vercel**
- **Backend**: FastAPI (Python 3.11, SQLAlchemy 2.0 async, Pydantic v2, PyJWT) — deployed on **Render**
- **Database**: PostgreSQL — **Supabase** (cloud) / **Docker** (local)
- **MCP Server**: `FastMCP` (`mcp_server/server.py`)

---

## Running Locally with Docker Compose

1. Copy `.env.example` to `.env` and set your `GEMINI_API_KEY` (and optional `GROQ_API_KEY`):
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL, FastAPI backend, MCP server, and Next.js frontend:
   ```bash
   docker compose up -d --build
   ```
3. Open:
   - **Frontend**: http://localhost:3000
   - **Backend API Docs**: http://localhost:8000/docs
   - **MCP Server (Streamable HTTP)**: http://localhost:8001/mcp

---

## Running the MCP Server Standalone

```bash
cd mcp_server
pip install -r requirements.txt
DATABASE_URL="postgresql+asyncpg://etihad:etihad_secret@localhost:5432/etihad_inbox" python server.py --transport stdio
```

---

## Cloud Deployment (Supabase + Render + Vercel)

1. **Supabase**: Create a PostgreSQL project and copy the pooler URI (`postgresql://...`).
2. **Render**: Deploy using `render.yaml` (`rootDir: backend`, `startCommand: uvicorn app.main:app --host 0.0.0.0 --port $PORT`) with `DATABASE_URL`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `JWT_SECRET`, and `CORS_ORIGINS`.
3. **Vercel**: Import the repo with `rootDir: frontend` and set `NEXT_PUBLIC_API_URL` to your Render URL.
