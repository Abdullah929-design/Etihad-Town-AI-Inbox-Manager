"""Etihad Town One Inbox — MCP Server.

Exposes Etihad Town's read-only PostgreSQL lookup tools (plots, owners,
dealers, dues, and plot search) over Model Context Protocol (MCP) using FastMCP.
Supports both stdio (local MCP clients) and streamable-http (Docker / remote).
"""

import argparse
import os
from typing import Any

from mcp.server.fastmcp import FastMCP
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine


def _normalize_db_url(url: str) -> str:
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+asyncpg://", 1)
    if url.startswith("postgresql://") and "+asyncpg" not in url:
        return url.replace("postgresql://", "postgresql+asyncpg://", 1)
    return url


DATABASE_URL = _normalize_db_url(
    os.getenv("DATABASE_URL", "postgresql+asyncpg://etihad:etihad_secret@localhost:5432/etihad_inbox")
)
MCP_PORT = int(os.getenv("MCP_PORT", "8001"))

connect_args = {"statement_cache_size": 0} if ("pooler.supabase.com" in DATABASE_URL or ":6543" in DATABASE_URL) else {}
engine = create_async_engine(DATABASE_URL, pool_pre_ping=True, connect_args=connect_args)
SessionLocal = async_sessionmaker(bind=engine, class_=AsyncSession, expire_on_commit=False)

mcp = FastMCP(
    "Etihad Town Operations Tools",
    host="0.0.0.0",
    port=MCP_PORT,
)


@mcp.tool()
async def lookup_plot(plot_number: str) -> dict[str, Any]:
    """Look up a plot by plot number (e.g. A-118, A-133, B-117) with owner and dealer details."""
    norm = plot_number.strip().upper()
    async with SessionLocal() as session:
        row = (
            await session.execute(
                text(
                    """
                    SELECT p.plot_number, p.block, p.size_marla, p.category, p.status, p.base_price_pkr,
                           o.name AS owner_name, o.phone AS owner_phone, o.cnic AS owner_cnic,
                           d.agency_name AS dealer_agency, d.agent_name AS dealer_agent, d.phone AS dealer_phone
                    FROM plots p
                    LEFT JOIN owners o ON p.owner_id = o.id
                    LEFT JOIN dealers d ON p.dealer_id = d.id
                    WHERE UPPER(p.plot_number) = :plot_number
                    """
                ),
                {"plot_number": norm},
            )
        ).mappings().first()
        if not row:
            return {"found": False, "plot_number": norm}
        return {"found": True, **dict(row)}


@mcp.tool()
async def lookup_owner(query: str) -> dict[str, Any]:
    """Look up an Etihad Town plot owner by name or phone number."""
    q = f"%{query.strip()}%"
    async with SessionLocal() as session:
        rows = (
            await session.execute(
                text(
                    """
                    SELECT o.id, o.name, o.phone, o.cnic,
                           COALESCE(ARRAY_AGG(p.plot_number) FILTER (WHERE p.plot_number IS NOT NULL), '{}') AS plots
                    FROM owners o
                    LEFT JOIN plots p ON p.owner_id = o.id
                    WHERE o.name ILIKE :q OR o.phone ILIKE :q
                    GROUP BY o.id
                    LIMIT 5
                    """
                ),
                {"q": q},
            )
        ).mappings().all()
        return {"found": len(rows) > 0, "matches": [dict(r) for r in rows]}


@mcp.tool()
async def lookup_dealer(query: str) -> dict[str, Any]:
    """Look up a registered dealer by agency name, agent name, or phone."""
    q = f"%{query.strip()}%"
    async with SessionLocal() as session:
        rows = (
            await session.execute(
                text(
                    """
                    SELECT id, agency_name, agent_name, phone, commission_rate
                    FROM dealers
                    WHERE agency_name ILIKE :q OR agent_name ILIKE :q OR phone ILIKE :q
                    LIMIT 5
                    """
                ),
                {"q": q},
            )
        ).mappings().all()
        return {"found": len(rows) > 0, "matches": [dict(r) for r in rows]}


@mcp.tool()
async def lookup_dues(plot_number: str) -> dict[str, Any]:
    """Look up installment schedule, paid dates, overdue installments, and late fees for a plot."""
    norm = plot_number.strip().upper()
    async with SessionLocal() as session:
        plot = (
            await session.execute(
                text("SELECT id, plot_number FROM plots WHERE UPPER(plot_number) = :p"),
                {"p": norm},
            )
        ).mappings().first()
        if not plot:
            return {"found": False, "plot_number": norm}

        insts = (
            await session.execute(
                text(
                    """
                    SELECT installment_no, due_date::text, amount_pkr, paid_amount_pkr,
                           paid_at::text, status, late_fee_pkr
                    FROM installments
                    WHERE plot_id = :pid
                    ORDER BY installment_no ASC
                    """
                ),
                {"pid": plot["id"]},
            )
        ).mappings().all()
        overdue = [i for i in insts if i["status"] == "overdue"]
        return {
            "found": True,
            "plot_number": plot["plot_number"],
            "overdue_count": len(overdue),
            "total_overdue_pkr": sum(i["amount_pkr"] - i["paid_amount_pkr"] for i in overdue),
            "total_late_fee_pkr": sum(i["late_fee_pkr"] for i in insts),
            "installments": [dict(i) for i in insts],
        }


@mcp.tool()
async def search_plots(
    block: str | None = None,
    size_marla: int | None = None,
    max_price_pkr: int | None = None,
    status: str = "available",
) -> dict[str, Any]:
    """Search plots by block, marla size, maximum price in PKR, and status."""
    async with SessionLocal() as session:
        rows = (
            await session.execute(
                text(
                    """
                    SELECT plot_number, block, size_marla, status, base_price_pkr
                    FROM plots
                    WHERE (:block IS NULL OR UPPER(block) = UPPER(:block))
                      AND (:size_marla IS NULL OR size_marla = :size_marla)
                      AND (:max_price_pkr IS NULL OR base_price_pkr <= :max_price_pkr)
                      AND (:status IS NULL OR LOWER(status) = LOWER(:status))
                    ORDER BY plot_number ASC
                    LIMIT 10
                    """
                ),
                {
                    "block": block,
                    "size_marla": size_marla,
                    "max_price_pkr": max_price_pkr,
                    "status": status,
                },
            )
        ).mappings().all()
        return {"count": len(rows), "plots": [dict(r) for r in rows]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Etihad Town MCP Server")
    parser.add_argument("--transport", default="stdio", choices=["stdio", "streamable-http", "sse"])
    args = parser.parse_args()
    mcp.run(transport=args.transport)
