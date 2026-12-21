from datetime import date
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Dealer, Installment, Owner, Plot


async def seed_database(db: AsyncSession) -> None:
    """Seed realistic Etihad Town plots, owners, dealers, and installments if empty."""
    existing = await db.execute(select(Plot.id).limit(1))
    if existing.scalar_one_or_none() is not None:
        return

    owners = [
        Owner(name="Tariq Mehmood", phone="0300-1122334", cnic="35202-1122334-1", email="tariq.mehmood@example.com"),
        Owner(name="Zubair Ahmed", phone="0333-5566778", cnic="35202-5566778-3", email="zubair.ahmed@example.com"),
        Owner(name="Kamran Siddiqui", phone="0321-8899001", cnic="35201-8899001-5", email="kamran.siddiqui@example.com"),
        Owner(name="Ayesha Khan", phone="0345-2233445", cnic="35202-2233445-2", email="ayesha.khan@example.com"),
        Owner(name="Faisal Qureshi", phone="0301-6677889", cnic="35202-6677889-7", email="faisal.qureshi@example.com"),
    ]
    db.add_all(owners)
    await db.flush()

    dealers = [
        Dealer(agency_name="Rehmat Estate", agent_name="Imran", phone="0300-9876543", commission_rate=2.0),
        Dealer(agency_name="Al-Madina Properties", agent_name="Bilal", phone="0321-7654321", commission_rate=2.0),
        Dealer(agency_name="Etihad Associates", agent_name="Saad", phone="0333-1112233", commission_rate=1.5),
    ]
    db.add_all(dealers)
    await db.flush()

    plots = [
        Plot(plot_number="A-118", block="A", size_marla=5, category="Residential", status="available", base_price_pkr=4_400_000, owner_id=None, dealer_id=dealers[0].id),
        Plot(plot_number="A-133", block="A", size_marla=5, category="Residential", status="booked", base_price_pkr=4_500_000, owner_id=owners[0].id, dealer_id=dealers[0].id),
        Plot(plot_number="B-117", block="B", size_marla=10, category="Residential", status="booked", base_price_pkr=7_800_000, owner_id=owners[1].id, dealer_id=dealers[1].id),
        Plot(plot_number="C-204", block="C", size_marla=5, category="Residential", status="sold", base_price_pkr=4_200_000, owner_id=owners[2].id, dealer_id=dealers[2].id),
        Plot(plot_number="D-105", block="D", size_marla=10, category="Residential", status="available", base_price_pkr=7_600_000, owner_id=None, dealer_id=None),
        Plot(plot_number="D-112", block="D", size_marla=10, category="Residential", status="available", base_price_pkr=7_950_000, owner_id=None, dealer_id=None),
        Plot(plot_number="A-105", block="A", size_marla=5, category="Residential", status="available", base_price_pkr=4_100_000, owner_id=None, dealer_id=None),
        Plot(plot_number="B-210", block="B", size_marla=10, category="Residential", status="possession_ready", base_price_pkr=8_200_000, owner_id=owners[3].id, dealer_id=dealers[1].id),
        Plot(plot_number="C-109", block="C", size_marla=5, category="Residential", status="booked", base_price_pkr=4_300_000, owner_id=owners[4].id, dealer_id=dealers[2].id),
    ]
    db.add_all(plots)
    await db.flush()

    installments = [
        # A-133 (Tariq Mehmood): Paid Dec 5 installment, but late fee of 5,000 was erroneously flagged
        Installment(plot_id=plots[1].id, installment_no=1, due_date=date(2026, 9, 10), amount_pkr=125_000, paid_amount_pkr=125_000, paid_at=date(2026, 9, 8), status="paid", late_fee_pkr=0),
        Installment(plot_id=plots[1].id, installment_no=2, due_date=date(2026, 12, 10), amount_pkr=125_000, paid_amount_pkr=125_000, paid_at=date(2026, 12, 5), status="paid", late_fee_pkr=5_000),
        Installment(plot_id=plots[1].id, installment_no=3, due_date=date(2027, 3, 10), amount_pkr=125_000, paid_amount_pkr=0, paid_at=None, status="pending", late_fee_pkr=0),

        # B-117 (Zubair Ahmed): 3 installments overdue
        Installment(plot_id=plots[2].id, installment_no=1, due_date=date(2026, 10, 5), amount_pkr=200_000, paid_amount_pkr=0, paid_at=None, status="overdue", late_fee_pkr=10_000),
        Installment(plot_id=plots[2].id, installment_no=2, due_date=date(2026, 11, 5), amount_pkr=200_000, paid_amount_pkr=0, paid_at=None, status="overdue", late_fee_pkr=10_000),
        Installment(plot_id=plots[2].id, installment_no=3, due_date=date(2026, 12, 5), amount_pkr=200_000, paid_amount_pkr=0, paid_at=None, status="overdue", late_fee_pkr=5_000),

        # C-109 (Faisal Qureshi): 1 pending
        Installment(plot_id=plots[8].id, installment_no=1, due_date=date(2027, 1, 15), amount_pkr=120_000, paid_amount_pkr=0, paid_at=None, status="pending", late_fee_pkr=0),
    ]
    db.add_all(installments)
    await db.commit()
