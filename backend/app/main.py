from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.agent import run_inbox_agent
from app.auth import LoginRequest, LoginResponse, StaffUser, authenticate_user, create_access_token, get_current_user
from app.config import get_settings
from app.database import AsyncSessionLocal, Base, engine, get_db
from app.evals.runner import load_test_cases, run_eval_suite
from app.models import Dealer, DepartmentRecord, InboxMessage, Installment, Owner, Plot, ProposedRecord
from app.schemas import (
    ApproveProposalRequest,
    DepartmentRecordOut,
    FollowUpAnswerRequest,
    InboxMessageOut,
    ProposedRecordOut,
    RejectProposalRequest,
    UpdateProposalRequest,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield


settings = get_settings()

app = FastAPI(
    title="Etihad Town — One Inbox API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "model": settings.gemini_model}


@app.post("/api/auth/login", response_model=LoginResponse)
async def login(body: LoginRequest) -> LoginResponse:
    user = authenticate_user(body.email, body.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    token = create_access_token(user)
    return LoginResponse(access_token=token, user=user)


@app.get("/api/auth/me", response_model=StaffUser)
async def me(current_user: StaffUser = Depends(get_current_user)) -> StaffUser:
    return current_user


def _sync_message_status(message: InboxMessage, proposals: list[ProposedRecord] | None = None) -> None:
    items = proposals if proposals is not None else message.proposals
    statuses = {p.status for p in items}
    if "needs_info" in statuses:
        message.status = "needs_info"
    elif "draft" in statuses:
        message.status = "pending_review"
    elif statuses and statuses == {"approved"}:
        message.status = "approved"
    elif statuses and statuses == {"rejected"}:
        message.status = "rejected"
    else:
        message.status = "pending_review"


@app.post("/api/inbox/ingest", response_model=InboxMessageOut)
async def ingest_message(
    channel: str = Form("whatsapp"),
    raw_text: str | None = Form(None),
    sender_name: str | None = Form(None),
    sender_phone: str | None = Form(None),
    file: UploadFile | None = File(None),
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not raw_text and not file:
        raise HTTPException(status_code=400, detail="Provide either raw_text or an audio/image file.")

    media_bytes: bytes | None = None
    media_filename: str | None = None
    media_mime_type: str | None = None

    if file:
        media_bytes = await file.read()
        media_filename = file.filename
        media_mime_type = file.content_type or "application/octet-stream"

    msg = InboxMessage(
        channel=channel,
        sender_name=sender_name,
        sender_phone=sender_phone,
        raw_text=raw_text,
        media_filename=media_filename,
        media_mime_type=media_mime_type,
        status="processing",
    )
    db.add(msg)
    await db.flush()

    try:
        analysis, tool_log = await run_inbox_agent(
            db,
            channel=channel,
            raw_text=raw_text,
            sender_name=sender_name,
            sender_phone=sender_phone,
            media_bytes=media_bytes,
            media_mime_type=media_mime_type,
        )
    except Exception as exc:
        await db.rollback()
        raise HTTPException(status_code=500, detail=f"Agent processing failed: {exc}") from exc

    msg.extracted_text = analysis.extracted_text

    proposals: list[ProposedRecord] = []
    for rec in analysis.records:
        needs_info = bool(rec.missing_fields) or bool(rec.follow_up_question)
        reasoning = rec.agent_reasoning
        if analysis.injection_detected and analysis.security_note:
            reasoning = f"[SECURITY: {analysis.security_note}] {reasoning}"

        prop = ProposedRecord(
            message_id=msg.id,
            department=rec.department.value,
            record_type=rec.record_type,
            structured_data={f.key: f.value for f in rec.fields},
            agent_reasoning=reasoning,
            tool_calls_log=tool_log,
            missing_fields=rec.missing_fields,
            follow_up_question=rec.follow_up_question,
            confidence=rec.confidence,
            status="needs_info" if needs_info else "draft",
        )
        db.add(prop)
        proposals.append(prop)

    await db.flush()
    _sync_message_status(msg, proposals)
    await db.commit()

    stmt = (
        select(InboxMessage)
        .options(selectinload(InboxMessage.proposals))
        .where(InboxMessage.id == msg.id)
    )
    result = await db.execute(stmt)
    return result.scalar_one()


@app.get("/api/inbox/messages", response_model=list[InboxMessageOut])
async def list_messages(
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(InboxMessage)
        .options(selectinload(InboxMessage.proposals))
        .order_by(InboxMessage.created_at.desc())
    )
    result = await db.execute(stmt)
    return result.scalars().all()


@app.delete("/api/inbox/messages/{message_id}")
async def delete_message(
    message_id: int,
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    stmt = (
        select(InboxMessage)
        .options(selectinload(InboxMessage.proposals))
        .where(InboxMessage.id == message_id)
    )
    msg = (await db.execute(stmt)).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found.")

    proposal_ids = [p.id for p in msg.proposals]
    if proposal_ids:
        linked_records = (
            await db.execute(
                select(DepartmentRecord).where(DepartmentRecord.proposed_record_id.in_(proposal_ids))
            )
        ).scalars().all()
        for rec in linked_records:
            await db.delete(rec)

    await db.delete(msg)
    await db.commit()
    return {"status": "deleted", "id": str(message_id)}


@app.post("/api/proposals/{proposal_id}/followup", response_model=ProposedRecordOut)
async def answer_followup(
    proposal_id: int,
    body: FollowUpAnswerRequest,
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(ProposedRecord)
        .options(selectinload(ProposedRecord.message).selectinload(InboxMessage.proposals))
        .where(ProposedRecord.id == proposal_id)
    )
    result = await db.execute(stmt)
    prop = result.scalar_one_or_none()
    if not prop:
        raise HTTPException(status_code=404, detail="Proposal not found.")
    if prop.status == "approved":
        raise HTTPException(status_code=400, detail="Cannot modify an already approved record.")

    msg = prop.message
    follow_up_context = f"Agent asked: {prop.follow_up_question}\nUser/Staff answered: {body.answer}"

    analysis, tool_log = await run_inbox_agent(
        db,
        channel=msg.channel,
        raw_text=msg.extracted_text or msg.raw_text,
        sender_name=msg.sender_name,
        sender_phone=msg.sender_phone,
        follow_up_context=follow_up_context,
    )

    # Pick the matching department record or the first returned record
    updated = next(
        (r for r in analysis.records if r.department.value == prop.department),
        analysis.records[0],
    )
    needs_info = bool(updated.missing_fields) or bool(updated.follow_up_question)

    prop.department = updated.department.value
    prop.record_type = updated.record_type
    prop.structured_data = {f.key: f.value for f in updated.fields}
    prop.agent_reasoning = updated.agent_reasoning
    prop.tool_calls_log = tool_log
    prop.missing_fields = updated.missing_fields
    prop.follow_up_question = updated.follow_up_question
    prop.follow_up_answer = body.answer
    prop.confidence = updated.confidence
    prop.status = "needs_info" if needs_info else "draft"

    _sync_message_status(msg)
    await db.commit()
    await db.refresh(prop)
    return prop


@app.patch("/api/proposals/{proposal_id}", response_model=ProposedRecordOut)
async def update_proposal(
    proposal_id: int,
    body: UpdateProposalRequest,
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    prop = await db.get(ProposedRecord, proposal_id)
    if not prop:
        raise HTTPException(status_code=404, detail="Proposal not found.")
    if prop.status == "approved":
        raise HTTPException(status_code=400, detail="Approved records cannot be edited.")

    if body.department is not None:
        prop.department = body.department.value
    if body.record_type is not None:
        prop.record_type = body.record_type
    if body.structured_data is not None:
        prop.structured_data = body.structured_data

    await db.commit()
    await db.refresh(prop)
    return prop


async def _apply_registry_transition(
    db: AsyncSession,
    *,
    department: str,
    record_type: str,
    data: dict[str, Any],
) -> None:
    """Update Plot Registry only for approved state-changing Sales / File Transfer records."""
    rt = record_type.strip().lower()
    is_sales_booking = department == "Sales" and rt in {"plot_booking", "booking"}
    is_sales_cancel = department == "Sales" and rt in {"cancellation", "booking_cancellation"}
    is_transfer = department == "File Transfer and Possession" and rt in {"file_transfer", "transfer"}
    is_possession = department == "File Transfer and Possession" and rt in {"possession_handover", "possession_request"}

    if not (is_sales_booking or is_sales_cancel or is_transfer or is_possession):
        # Non-state-changing records (complaints, payment promises, inquiries, etc.) never mutate plots
        return

    raw_plot = data.get("plot_number")
    if not raw_plot:
        raise HTTPException(status_code=400, detail="plot_number is required for registry state changes.")

    plot_num = str(raw_plot).strip().upper()
    plot = (await db.execute(select(Plot).where(Plot.plot_number.ilike(plot_num)))).scalar_one_or_none()
    if not plot:
        raise HTTPException(status_code=400, detail=f"Plot {plot_num} not found in Plot Registry.")

    current = plot.status.strip().lower()

    if is_sales_booking:
        if current != "available":
            raise HTTPException(
                status_code=400,
                detail=f"Invalid transition for {plot_num}: cannot book plot in '{plot.status}' state (must be 'available').",
            )
        client_name = data.get("client_name")
        client_phone = data.get("client_phone")
        price = data.get("total_price_pkr") or data.get("price")
        token = data.get("token_amount_pkr") or data.get("token")
        missing = [
            k
            for k, v in [
                ("client_name", client_name),
                ("client_phone", client_phone),
                ("total_price_pkr", price),
                ("token_amount_pkr", token),
            ]
            if not v
        ]
        if missing:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot book {plot_num}: missing required fields {', '.join(missing)}.",
            )

        owner = (
            await db.execute(select(Owner).where(Owner.phone == str(client_phone).strip()))
        ).scalar_one_or_none()
        if not owner:
            owner = Owner(name=str(client_name).strip(), phone=str(client_phone).strip())
            db.add(owner)
            await db.flush()

        plot.owner_id = owner.id
        plot.status = "booked"

    elif is_sales_cancel:
        if current != "booked":
            raise HTTPException(
                status_code=400,
                detail=f"Invalid transition for {plot_num}: cannot cancel plot in '{plot.status}' state (must be 'booked').",
            )
        plot.owner_id = None
        plot.status = "available"

    elif is_transfer:
        if current not in {"booked", "sold", "possession_ready"}:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid transition for {plot_num}: cannot transfer plot in '{plot.status}' state.",
            )
        new_owner_name = data.get("new_owner") or data.get("client_name")
        new_owner_phone = data.get("new_owner_phone") or data.get("client_phone")
        if not new_owner_name or not new_owner_phone:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot transfer {plot_num}: new_owner and phone are required.",
            )
        owner = (
            await db.execute(select(Owner).where(Owner.phone == str(new_owner_phone).strip()))
        ).scalar_one_or_none()
        if not owner:
            owner = Owner(name=str(new_owner_name).strip(), phone=str(new_owner_phone).strip())
            db.add(owner)
            await db.flush()
        plot.owner_id = owner.id
        plot.status = "transferred"

    elif is_possession:
        if current not in {"sold", "transferred", "possession_ready"}:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid transition for {plot_num}: cannot hand over possession in '{plot.status}' state.",
            )
        plot.status = "possession_handed_over"


@app.post("/api/proposals/{proposal_id}/approve", response_model=DepartmentRecordOut)
async def approve_proposal(
    proposal_id: int,
    body: ApproveProposalRequest,
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(ProposedRecord)
        .options(selectinload(ProposedRecord.message).selectinload(InboxMessage.proposals))
        .where(ProposedRecord.id == proposal_id)
    )
    result = await db.execute(stmt)
    prop = result.scalar_one_or_none()
    if not prop:
        raise HTTPException(status_code=404, detail="Proposal not found.")
    if prop.status == "approved":
        raise HTTPException(status_code=400, detail="Proposal already approved.")

    if body.department is not None:
        prop.department = body.department.value
    if body.record_type is not None:
        prop.record_type = body.record_type
    if body.structured_data is not None:
        prop.structured_data = body.structured_data

    await _apply_registry_transition(
        db,
        department=prop.department,
        record_type=prop.record_type,
        data=prop.structured_data,
    )

    reviewer = f"{current_user.name} ({current_user.department})"
    prop.status = "approved"
    prop.reviewed_by = reviewer
    prop.reviewed_at = datetime.now(timezone.utc)

    plot_number = prop.structured_data.get("plot_number")
    confirmed = DepartmentRecord(
        proposed_record_id=prop.id,
        department=prop.department,
        record_type=prop.record_type,
        plot_number=str(plot_number).upper() if plot_number else None,
        payload=prop.structured_data,
        confirmed_by=reviewer,
    )
    db.add(confirmed)
    _sync_message_status(prop.message)
    await db.commit()
    await db.refresh(confirmed)
    return confirmed


@app.post("/api/proposals/{proposal_id}/reject", response_model=ProposedRecordOut)
async def reject_proposal(
    proposal_id: int,
    body: RejectProposalRequest,
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(ProposedRecord)
        .options(selectinload(ProposedRecord.message).selectinload(InboxMessage.proposals))
        .where(ProposedRecord.id == proposal_id)
    )
    result = await db.execute(stmt)
    prop = result.scalar_one_or_none()
    if not prop:
        raise HTTPException(status_code=404, detail="Proposal not found.")
    if prop.status == "approved":
        raise HTTPException(status_code=400, detail="Approved records cannot be rejected.")

    prop.status = "rejected"
    prop.reviewed_by = f"{current_user.name} ({current_user.department})"
    prop.reviewed_at = datetime.now(timezone.utc)
    if body.reason:
        prop.agent_reasoning = f"[REJECTED: {body.reason}] {prop.agent_reasoning}"

    _sync_message_status(prop.message)
    await db.commit()
    await db.refresh(prop)
    return prop


@app.get("/api/records", response_model=list[DepartmentRecordOut])
async def list_department_records(
    department: str | None = None,
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(DepartmentRecord).order_by(DepartmentRecord.confirmed_at.desc())
    if department:
        stmt = stmt.where(DepartmentRecord.department == department)
    result = await db.execute(stmt)
    return result.scalars().all()


@app.patch("/api/records/{record_id}", response_model=DepartmentRecordOut)
async def update_department_record(
    record_id: int,
    body: UpdateProposalRequest,
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(DepartmentRecord)
        .options(selectinload(DepartmentRecord.proposed_record))
        .where(DepartmentRecord.id == record_id)
    )
    record = (await db.execute(stmt)).scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=404, detail="Confirmed record not found.")

    if body.department is not None:
        record.department = body.department.value
    if body.record_type is not None:
        record.record_type = body.record_type
    if body.structured_data is not None:
        record.payload = body.structured_data
        plot_num = body.structured_data.get("plot_number")
        record.plot_number = str(plot_num).strip().upper() if plot_num else record.plot_number

    # 1. Sync back to the linked ProposedRecord so Inbox/Messages stays in sync
    if record.proposed_record:
        record.proposed_record.department = record.department
        record.proposed_record.record_type = record.record_type
        record.proposed_record.structured_data = dict(record.payload)

    # 2. Sync Plot Registry if this is a state-changing Sales / File Transfer record
    rt = record.record_type.strip().lower()
    is_booking_or_transfer = (
        (record.department == "Sales" and rt in {"plot_booking", "booking"})
        or (record.department == "File Transfer and Possession" and rt in {"file_transfer", "transfer"})
    )
    if is_booking_or_transfer and record.plot_number:
        plot = (
            await db.execute(
                select(Plot).options(selectinload(Plot.owner)).where(Plot.plot_number.ilike(record.plot_number))
            )
        ).scalar_one_or_none()
        if plot:
            owner_name = (
                record.payload.get("new_owner")
                or record.payload.get("client_name")
                or record.payload.get("owner_name")
            )
            owner_phone = (
                record.payload.get("new_owner_phone")
                or record.payload.get("client_phone")
                or record.payload.get("owner_phone")
            )
            if owner_name or owner_phone:
                if plot.owner:
                    if owner_name:
                        plot.owner.name = str(owner_name).strip()
                    if owner_phone:
                        plot.owner.phone = str(owner_phone).strip()
                elif owner_name and owner_phone:
                    owner = Owner(name=str(owner_name).strip(), phone=str(owner_phone).strip())
                    db.add(owner)
                    await db.flush()
                    plot.owner_id = owner.id

    await db.commit()
    await db.refresh(record)
    return record


@app.delete("/api/records/{record_id}")
async def delete_department_record(
    record_id: int,
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    stmt = (
        select(DepartmentRecord)
        .options(
            selectinload(DepartmentRecord.proposed_record)
            .selectinload(ProposedRecord.message)
            .selectinload(InboxMessage.proposals)
        )
        .where(DepartmentRecord.id == record_id)
    )
    record = (await db.execute(stmt)).scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=404, detail="Confirmed record not found.")

    prop = record.proposed_record
    await db.delete(record)
    if prop:
        prop.status = "draft"
        prop.reviewed_by = None
        prop.reviewed_at = None
        _sync_message_status(prop.message)

    await db.commit()
    return {"status": "deleted", "id": str(record_id)}


@app.get("/api/reference/plots")
async def list_reference_plots(
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = (
        select(Plot)
        .options(selectinload(Plot.owner), selectinload(Plot.dealer), selectinload(Plot.installments))
        .order_by(Plot.plot_number.asc())
    )
    result = await db.execute(stmt)
    plots = result.scalars().all()
    return [
        {
            "plot_number": p.plot_number,
            "block": p.block,
            "size_marla": p.size_marla,
            "status": p.status,
            "base_price_pkr": p.base_price_pkr,
            "owner": {"name": p.owner.name, "phone": p.owner.phone} if p.owner else None,
            "dealer": {"agency_name": p.dealer.agency_name, "agent_name": p.dealer.agent_name} if p.dealer else None,
            "overdue_count": sum(1 for i in p.installments if i.status == "overdue"),
            "late_fee_pkr": sum(i.late_fee_pkr for i in p.installments),
        }
        for p in plots
    ]


@app.post("/api/reference/plots")
async def create_reference_plot(
    payload: dict[str, Any],
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    plot_number = str(payload.get("plot_number", "")).strip().upper()
    if not plot_number:
        raise HTTPException(status_code=400, detail="plot_number is required.")
    existing = (await db.execute(select(Plot).where(Plot.plot_number.ilike(plot_number)))).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=400, detail=f"Plot {plot_number} already exists.")
    plot = Plot(
        plot_number=plot_number,
        block=str(payload.get("block", plot_number.split("-")[0] if "-" in plot_number else "A")).strip().upper(),
        size_marla=int(payload.get("size_marla", 5)),
        category=str(payload.get("category", "Residential")),
        status=str(payload.get("status", "available")).strip().lower(),
        base_price_pkr=int(payload.get("base_price_pkr", 4_400_000)),
    )
    db.add(plot)
    await db.commit()
    await db.refresh(plot)
    return {
        "plot_number": plot.plot_number,
        "block": plot.block,
        "size_marla": plot.size_marla,
        "status": plot.status,
        "base_price_pkr": plot.base_price_pkr,
    }


@app.patch("/api/reference/plots/{plot_number}")
async def update_reference_plot(
    plot_number: str,
    payload: dict[str, Any],
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    norm = plot_number.strip().upper()
    plot = (
        await db.execute(
            select(Plot).options(selectinload(Plot.owner)).where(Plot.plot_number.ilike(norm))
        )
    ).scalar_one_or_none()
    if not plot:
        raise HTTPException(status_code=404, detail=f"Plot {norm} not found.")

    if "block" in payload and payload["block"] is not None:
        plot.block = str(payload["block"]).strip().upper()
    if "size_marla" in payload and payload["size_marla"] is not None:
        plot.size_marla = int(payload["size_marla"])
    if "status" in payload and payload["status"] is not None:
        plot.status = str(payload["status"]).strip().lower()
    if "base_price_pkr" in payload and payload["base_price_pkr"] is not None:
        plot.base_price_pkr = int(payload["base_price_pkr"])

    owner_name = payload.get("owner_name")
    owner_phone = payload.get("owner_phone")
    if owner_name is not None or owner_phone is not None:
        clean_name = str(owner_name or "").strip()
        clean_phone = str(owner_phone or "").strip()
        if not clean_name and not clean_phone:
            plot.owner_id = None
        elif plot.owner:
            if clean_name:
                plot.owner.name = clean_name
            if clean_phone:
                plot.owner.phone = clean_phone
        elif clean_name and clean_phone:
            owner = Owner(name=clean_name, phone=clean_phone)
            db.add(owner)
            await db.flush()
            plot.owner_id = owner.id

    await db.commit()
    await db.refresh(plot)
    return {
        "plot_number": plot.plot_number,
        "block": plot.block,
        "size_marla": plot.size_marla,
        "status": plot.status,
        "base_price_pkr": plot.base_price_pkr,
    }


@app.delete("/api/reference/plots/{plot_number}")
async def delete_reference_plot(
    plot_number: str,
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    norm = plot_number.strip().upper()
    plot = (await db.execute(select(Plot).where(Plot.plot_number.ilike(norm)))).scalar_one_or_none()
    if not plot:
        raise HTTPException(status_code=404, detail=f"Plot {norm} not found.")

    insts = (await db.execute(select(Installment).where(Installment.plot_id == plot.id))).scalars().all()
    for inst in insts:
        await db.delete(inst)

    await db.delete(plot)
    await db.commit()
    return {"status": "deleted", "plot_number": norm}


@app.get("/api/reference/dealers")
async def list_reference_dealers(
    current_user: StaffUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = select(Dealer).order_by(Dealer.agency_name.asc())
    result = await db.execute(stmt)
    dealers = result.scalars().all()
    return [
        {
            "id": d.id,
            "agency_name": d.agency_name,
            "agent_name": d.agent_name,
            "phone": d.phone,
            "commission_rate": d.commission_rate,
        }
        for d in dealers
    ]


@app.get("/api/evals/cases")
async def get_eval_cases() -> list[dict[str, Any]]:
    return load_test_cases()


@app.post("/api/evals/run")
async def trigger_evals(db: AsyncSession = Depends(get_db)) -> dict[str, Any]:
    return await run_eval_suite(db)
