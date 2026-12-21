# Etihad Town — One Inbox

An agentic AI operations inbox for **Etihad Town** that ingests WhatsApp messages (English & Roman Urdu), voice notes, receipt/deposit slip images, bank SMS, and emails, grounds entities against PostgreSQL using tool calling, and stages structured department records for human staff review and confirmation.

---

## Key Features

- **6-Department Routing & Multi-Intent Splitting**:
  - `Sales` | `Finance` | `Recovery` | `Customer Service and Complaints` | `Marketing and Leads` | `File Transfer and Possession`
  - A single message with multiple intents (e.g., a late-fee dispute + a street-light complaint) is automatically split into separate department draft records.
- **Multimodal Ingestion (`gemini-3.5-flash-lite`)**:
  - Native handling of English & Roman Urdu text, Urdu/Roman Urdu voice notes (including self-corrections and live browser recording), and receipt/deposit slip images.
- **Database Tool Grounding**:
  - Before proposing a record, the agent calls `lookup_plot`, `lookup_owner`, `lookup_dealer`, `lookup_dues`, and `search_plots` against PostgreSQL.
- **No-Guessing / Follow-Up Loop**:
  - Missing or ambiguous fields trigger `needs_info` with a specific follow-up question instead of fabricated values. Staff can submit the clarification to re-run the agent.
- **Human-in-the-Loop Approval Gate**:
  - The agent only writes to `proposed_records`. Nothing is committed to `department_records` until a staff member reviews, edits if needed, and clicks **Confirm & Save Record**.
- **Prompt-Injection Defense**:
  - Untrusted message content is isolated inside `<untrusted_message>` delimiters; the agent has zero write/approval tools and validates all outputs against strict Pydantic schemas.
- **MCP Server (`mcp_server/server.py`)**:
  - Exposes all 5 Etihad Town lookup tools over the Model Context Protocol (`FastMCP`, supporting `stdio` and `streamable-http`).
- **Evaluation Suite**:
  - 10 curated test cases (`backend/app/evals/test_cases.json`) covering all 5 brief examples, missing-info follow-ups, bank SMS, and prompt-injection attacks.

---

## Quick Start (Local with Docker Compose)

1. Copy `.env.example` to `.env` and add your Gemini API key:
   ```bash
   cp .env.example .env
   # Edit .env and set GEMINI_API_KEY=...
   ```
2. Start PostgreSQL, FastAPI backend, MCP server, and Next.js frontend:
   ```bash
   docker compose up --build
   ```
3. Open the app:
   - **Frontend**: http://localhost:3000
   - **Backend API Docs**: http://localhost:8000/docs
   - **MCP Server (Streamable HTTP)**: http://localhost:8001/mcp

PostgreSQL tables and realistic Etihad Town sample data (plots `A-118`, `A-133`, `B-117`, `C-204`, `D-105`, owners, dealers like `Rehmat Estate - Imran`, and installments) are seeded automatically on backend startup.

---

## Cloud Deployment Guide (Supabase + Render + Vercel)

### 1. Database — Supabase (PostgreSQL)
1. Create a free Supabase project and copy the **Connection String** (Transaction Pooler or Direct URI).
2. Keep it handy as `DATABASE_URL` (the backend automatically normalizes `postgresql://` to `postgresql+asyncpg://` and disables statement caching for Supabase's pooler).

### 2. Backend — Render
1. Push this repository to GitHub (make sure `.env` is NOT committed).
2. On [Render](https://render.com), click **New + → Web Service** (or **Blueprint** using `render.yaml`), connect your GitHub repo, and set:
   - **Root Directory**: `backend`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path**: `/health`
3. Add Environment Variables:
   - `DATABASE_URL`: your Supabase PostgreSQL connection string
   - `GEMINI_API_KEY`: your Gemini API key
   - `GROQ_API_KEY`: your Groq API key (optional fallback)
   - `JWT_SECRET`: any strong random string
   - `CORS_ORIGINS`: `https://your-vercel-app.vercel.app` (update after deploying Vercel)

### 3. Frontend — Vercel
1. On [Vercel](https://vercel.com), import this GitHub repository and set **Root Directory** to `frontend`.
2. Add Environment Variable:
   - `NEXT_PUBLIC_API_URL`: `https://your-render-service.onrender.com` (no trailing slash)
3. Deploy, then copy your live `https://...vercel.app` URL into `CORS_ORIGINS` on Render.

---

## Using the MCP Server Locally

You can also run the MCP server over `stdio` for Claude Desktop or Cursor:
```bash
cd mcp_server
pip install -r requirements.txt
DATABASE_URL="postgresql+asyncpg://etihad:etihad_secret@localhost:5432/etihad_inbox" python server.py --transport stdio
```
