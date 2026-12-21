from typing import Any
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Dealer, Installment, Owner, Plot


async def lookup_plot(db: AsyncSession, plot_number: str) -> dict[str, Any]:
    """Look up a plot by its plot number (e.g. A-118, B-117) including owner and dealer info."""
    normalized = plot_number.strip().upper()
    stmt = (
        select(Plot)
        .options(selectinload(Plot.owner), selectinload(Plot.dealer))
        .where(Plot.plot_number.ilike(normalized))
    )
    result = await db.execute(stmt)
    plot = result.scalar_one_or_none()
    if not plot:
        return {"found": False, "plot_number": normalized, "message": f"Plot {normalized} not found in registry."}

    return {
        "found": True,
        "plot_number": plot.plot_number,
        "block": plot.block,
        "size_marla": plot.size_marla,
        "category": plot.category,
        "status": plot.status,
        "base_price_pkr": plot.base_price_pkr,
        "owner": (
            {"id": plot.owner.id, "name": plot.owner.name, "phone": plot.owner.phone, "cnic": plot.owner.cnic}
            if plot.owner
            else None
        ),
        "dealer": (
            {"id": plot.dealer.id, "agency_name": plot.dealer.agency_name, "agent_name": plot.dealer.agent_name, "phone": plot.dealer.phone}
            if plot.dealer
            else None
        ),
    }


async def lookup_owner(db: AsyncSession, query: str) -> dict[str, Any]:
    """Look up an owner by name or phone number."""
    q = f"%{query.strip()}%"
    stmt = (
        select(Owner)
        .options(selectinload(Owner.plots))
        .where(or_(Owner.name.ilike(q), Owner.phone.ilike(q)))
        .limit(5)
    )
    result = await db.execute(stmt)
    owners = result.scalars().all()
    if not owners:
        return {"found": False, "query": query, "matches": []}

    return {
        "found": True,
        "matches": [
            {
                "id": o.id,
                "name": o.name,
                "phone": o.phone,
                "cnic": o.cnic,
                "plots": [p.plot_number for p in o.plots],
            }
            for o in owners
        ],
    }


async def lookup_dealer(db: AsyncSession, query: str) -> dict[str, Any]:
    """Look up a registered real estate dealer by agency name, agent name, or phone."""
    q = f"%{query.strip()}%"
    stmt = (
        select(Dealer)
        .where(or_(Dealer.agency_name.ilike(q), Dealer.agent_name.ilike(q), Dealer.phone.ilike(q)))
        .limit(5)
    )
    result = await db.execute(stmt)
    dealers = result.scalars().all()
    if not dealers:
        return {"found": False, "query": query, "matches": []}

    return {
        "found": True,
        "matches": [
            {
                "id": d.id,
                "agency_name": d.agency_name,
                "agent_name": d.agent_name,
                "phone": d.phone,
                "commission_rate": d.commission_rate,
            }
            for d in dealers
        ],
    }


async def lookup_dues(db: AsyncSession, plot_number: str) -> dict[str, Any]:
    """Look up installment schedule, overdue dues, paid dates, and late fees for a plot."""
    normalized = plot_number.strip().upper()
    plot_stmt = select(Plot).options(selectinload(Plot.owner)).where(Plot.plot_number.ilike(normalized))
    plot_res = await db.execute(plot_stmt)
    plot = plot_res.scalar_one_or_none()
    if not plot:
        return {"found": False, "plot_number": normalized, "message": f"Plot {normalized} not found."}

    inst_stmt = (
        select(Installment)
        .where(Installment.plot_id == plot.id)
        .order_by(Installment.installment_no.asc())
    )
    inst_res = await db.execute(inst_stmt)
    installments = inst_res.scalars().all()

    overdue = [i for i in installments if i.status == "overdue"]
    total_overdue_pkr = sum((i.amount_pkr - i.paid_amount_pkr) for i in overdue)
    total_late_fee_pkr = sum(i.late_fee_pkr for i in installments)

    return {
        "found": True,
        "plot_number": plot.plot_number,
        "owner_name": plot.owner.name if plot.owner else None,
        "overdue_count": len(overdue),
        "total_overdue_pkr": total_overdue_pkr,
        "total_late_fee_pkr": total_late_fee_pkr,
        "installments": [
            {
                "installment_no": i.installment_no,
                "due_date": i.due_date.isoformat(),
                "amount_pkr": i.amount_pkr,
                "paid_amount_pkr": i.paid_amount_pkr,
                "paid_at": i.paid_at.isoformat() if i.paid_at else None,
                "status": i.status,
                "late_fee_pkr": i.late_fee_pkr,
            }
            for i in installments
        ],
    }


async def search_plots(
    db: AsyncSession,
    block: str | None = None,
    size_marla: int | None = None,
    max_price_pkr: int | None = None,
    status: str | None = "available",
) -> dict[str, Any]:
    """Search available plots by block, marla size, maximum price in PKR, or status."""
    stmt = select(Plot)
    if block:
        stmt = stmt.where(Plot.block.ilike(block.strip()))
    if size_marla is not None:
        stmt = stmt.where(Plot.size_marla == size_marla)
    if max_price_pkr is not None:
        stmt = stmt.where(Plot.base_price_pkr <= max_price_pkr)
    if status:
        stmt = stmt.where(Plot.status.ilike(status.strip()))

    stmt = stmt.order_by(Plot.plot_number.asc()).limit(10)
    result = await db.execute(stmt)
    plots = result.scalars().all()
    return {
        "count": len(plots),
        "plots": [
            {
                "plot_number": p.plot_number,
                "block": p.block,
                "size_marla": p.size_marla,
                "status": p.status,
                "base_price_pkr": p.base_price_pkr,
            }
            for p in plots
        ],
    }


TOOL_REGISTRY = {
    "lookup_plot": lookup_plot,
    "lookup_owner": lookup_owner,
    "lookup_dealer": lookup_dealer,
    "lookup_dues": lookup_dues,
    "search_plots": search_plots,
}


async def execute_tool(db: AsyncSession, name: str, args: dict[str, Any]) -> dict[str, Any]:
    fn = TOOL_REGISTRY.get(name)
    if not fn:
        return {"error": f"Unknown or disallowed tool: {name}"}
    return await fn(db, **args)
