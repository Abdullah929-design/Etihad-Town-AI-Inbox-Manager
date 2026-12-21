from datetime import date, datetime
from typing import Any
from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class Owner(Base):
    __tablename__ = "owners"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    cnic: Mapped[str | None] = mapped_column(String(30), nullable=True)
    email: Mapped[str | None] = mapped_column(String(150), nullable=True)

    plots: Mapped[list["Plot"]] = relationship(back_populates="owner")


class Dealer(Base):
    __tablename__ = "dealers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agency_name: Mapped[str] = mapped_column(String(150), nullable=False, index=True)
    agent_name: Mapped[str] = mapped_column(String(150), nullable=False)
    phone: Mapped[str] = mapped_column(String(40), nullable=False)
    commission_rate: Mapped[float] = mapped_column(Float, default=2.0)

    plots: Mapped[list["Plot"]] = relationship(back_populates="dealer")


class Plot(Base):
    __tablename__ = "plots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    plot_number: Mapped[str] = mapped_column(String(30), unique=True, nullable=False, index=True)
    block: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    size_marla: Mapped[int] = mapped_column(Integer, nullable=False)
    category: Mapped[str] = mapped_column(String(50), default="Residential")
    status: Mapped[str] = mapped_column(String(40), default="available")
    base_price_pkr: Mapped[int] = mapped_column(Integer, nullable=False)
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("owners.id"), nullable=True)
    dealer_id: Mapped[int | None] = mapped_column(ForeignKey("dealers.id"), nullable=True)

    owner: Mapped[Owner | None] = relationship(back_populates="plots")
    dealer: Mapped[Dealer | None] = relationship(back_populates="plots")
    installments: Mapped[list["Installment"]] = relationship(back_populates="plot")


class Installment(Base):
    __tablename__ = "installments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    plot_id: Mapped[int] = mapped_column(ForeignKey("plots.id"), nullable=False, index=True)
    installment_no: Mapped[int] = mapped_column(Integer, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    amount_pkr: Mapped[int] = mapped_column(Integer, nullable=False)
    paid_amount_pkr: Mapped[int] = mapped_column(Integer, default=0)
    paid_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="pending")  # paid | pending | overdue
    late_fee_pkr: Mapped[int] = mapped_column(Integer, default=0)

    plot: Mapped[Plot] = relationship(back_populates="installments")


class InboxMessage(Base):
    __tablename__ = "inbox_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    channel: Mapped[str] = mapped_column(String(40), default="whatsapp")  # whatsapp | voice_note | receipt_image | bank_sms | email
    sender_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    sender_phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    raw_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    media_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    media_mime_type: Mapped[str | None] = mapped_column(String(100), nullable=True)
    extracted_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="pending_review")  # needs_info | pending_review | approved | rejected
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    proposals: Mapped[list["ProposedRecord"]] = relationship(
        back_populates="message", cascade="all, delete-orphan"
    )


class ProposedRecord(Base):
    __tablename__ = "proposed_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    message_id: Mapped[int] = mapped_column(ForeignKey("inbox_messages.id"), nullable=False, index=True)
    department: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    record_type: Mapped[str] = mapped_column(String(80), nullable=False)
    structured_data: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    agent_reasoning: Mapped[str] = mapped_column(Text, default="")
    tool_calls_log: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, default=list)
    missing_fields: Mapped[list[str]] = mapped_column(JSONB, default=list)
    follow_up_question: Mapped[str | None] = mapped_column(Text, nullable=True)
    follow_up_answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    confidence: Mapped[float] = mapped_column(Float, default=0.85)
    status: Mapped[str] = mapped_column(String(30), default="draft")  # draft | needs_info | approved | rejected
    reviewed_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    message: Mapped[InboxMessage] = relationship(back_populates="proposals")
    confirmed_record: Mapped["DepartmentRecord | None"] = relationship(back_populates="proposed_record")


class DepartmentRecord(Base):
    __tablename__ = "department_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    proposed_record_id: Mapped[int] = mapped_column(ForeignKey("proposed_records.id"), unique=True, nullable=False)
    department: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    record_type: Mapped[str] = mapped_column(String(80), nullable=False)
    plot_number: Mapped[str | None] = mapped_column(String(30), nullable=True, index=True)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    confirmed_by: Mapped[str] = mapped_column(String(120), nullable=False)
    confirmed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    proposed_record: Mapped[ProposedRecord] = relationship(back_populates="confirmed_record")
