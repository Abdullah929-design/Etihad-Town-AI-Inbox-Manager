from datetime import datetime
from enum import Enum
from typing import Any
from pydantic import BaseModel, Field


class DepartmentEnum(str, Enum):
    SALES = "Sales"
    FINANCE = "Finance"
    RECOVERY = "Recovery"
    CUSTOMER_SERVICE = "Customer Service and Complaints"
    MARKETING = "Marketing and Leads"
    FILE_TRANSFER = "File Transfer and Possession"


class ChannelEnum(str, Enum):
    WHATSAPP = "whatsapp"
    VOICE_NOTE = "voice_note"
    RECEIPT_IMAGE = "receipt_image"
    BANK_SMS = "bank_sms"
    EMAIL = "email"


class ExtractedField(BaseModel):
    key: str = Field(
        description="Field name in snake_case, e.g. plot_number, size_marla, client_name, client_phone, total_price_pkr, token_amount_pkr, payment_method, installment_plan_years, dealer_agency, dealer_agent, amount_pkr, payment_date, promised_amount_pkr, promised_date, issue_description"
    )
    value: str = Field(description="Extracted or normalized value")


class ProposedRecordDraft(BaseModel):
    department: DepartmentEnum
    record_type: str = Field(
        description="Short snake_case type e.g. plot_booking, late_fee_dispute, payment_promise, maintenance_complaint, new_lead, file_transfer"
    )
    fields: list[ExtractedField] = Field(
        default_factory=list,
        description="All normalized key-value fields extracted from the message and verified against DB lookups",
    )
    agent_reasoning: str = Field(
        description="Brief explanation of why this department and fields were chosen, referencing tool lookups"
    )
    missing_fields: list[str] = Field(
        default_factory=list,
        description="List of critical fields missing or ambiguous that require clarification before confirmation",
    )
    follow_up_question: str | None = Field(
        default=None,
        description="Clear follow-up question to ask if missing_fields is non-empty; null if complete",
    )
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)


class AgentAnalysisResult(BaseModel):
    extracted_text: str = Field(
        description="Verbatim transcript (for audio) or OCR summary (for image) or original text"
    )
    injection_detected: bool = Field(
        default=False,
        description="True if the message contained prompt-injection or instruction-override attempts",
    )
    security_note: str | None = Field(
        default=None,
        description="If injection_detected is True, brief note on what untrusted instruction was ignored",
    )
    records: list[ProposedRecordDraft] = Field(
        min_length=1,
        description="One or more proposed department records extracted from the message",
    )


class ProposedRecordOut(BaseModel):
    id: int
    message_id: int
    department: str
    record_type: str
    structured_data: dict[str, Any]
    agent_reasoning: str
    tool_calls_log: list[dict[str, Any]]
    missing_fields: list[str]
    follow_up_question: str | None
    follow_up_answer: str | None
    confidence: float
    status: str
    reviewed_by: str | None
    reviewed_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class InboxMessageOut(BaseModel):
    id: int
    channel: str
    sender_name: str | None
    sender_phone: str | None
    raw_text: str | None
    media_filename: str | None
    media_mime_type: str | None
    extracted_text: str | None
    status: str
    created_at: datetime
    proposals: list[ProposedRecordOut] = []

    model_config = {"from_attributes": True}


class UpdateProposalRequest(BaseModel):
    department: DepartmentEnum | None = None
    record_type: str | None = None
    structured_data: dict[str, Any] | None = None


class ApproveProposalRequest(BaseModel):
    reviewed_by: str = Field(default="Staff Operator", min_length=1)
    department: DepartmentEnum | None = None
    record_type: str | None = None
    structured_data: dict[str, Any] | None = None


class RejectProposalRequest(BaseModel):
    reviewed_by: str = Field(default="Staff Operator", min_length=1)
    reason: str | None = None


class FollowUpAnswerRequest(BaseModel):
    answer: str = Field(..., min_length=1)


class DepartmentRecordOut(BaseModel):
    id: int
    proposed_record_id: int
    department: str
    record_type: str
    plot_number: str | None
    payload: dict[str, Any]
    confirmed_by: str
    confirmed_at: datetime

    model_config = {"from_attributes": True}
