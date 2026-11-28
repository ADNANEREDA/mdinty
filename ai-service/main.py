from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional
from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel, Field

from celery_worker import get_job_status, submit_evaluation_batch_job, submit_ranking_job
from minio_client import MinioStorageClient
from proposal_engine import (
    CriteriaScoresOut,
    EvidenceOut,
    ExistingProposalItem,
    HolidayConfigInput,
    ProposalEvaluationRequest,
    ProposalRankingInput,
    SimilarProposalOut,
    evaluate_proposal,
    rank_proposals_batch,
)
from vision_pipeline import IncidentVisionPipeline, NearbyIncidentCandidate


class NearbyIncidentRequest(BaseModel):
    incident_id: int
    latitude: float
    longitude: float
    embedding: List[float] = Field(default_factory=list)
    hours_ago: float = 0.0
    duplicate_count: int = 1


class AnalyzeIncidentRequest(BaseModel):
    incident_id: int
    photo_url: str
    category: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    nearby_incidents: List[NearbyIncidentRequest] = Field(default_factory=list)


class AnalyzeIncidentResponse(BaseModel):
    incident_id: int
    ai_status: str
    confidence: float
    is_valid: bool
    category_consistent: bool
    predicted_category: str
    severity: str
    priority_score: int
    is_duplicate: bool
    duplicate_of_id: Optional[int] = None
    merged_report_count: int
    reason: str
    embedding: List[float]


class NationalHolidayRequest(BaseModel):
    holiday_id: str
    name: str
    date_window: str = ""
    budget_mad: float = 100000.0
    allowed_themes: List[str] = Field(default_factory=list)
    eligibility_rules: List[str] = Field(default_factory=list)
    details: str = ""
    max_recommended_cost_ratio: float = 0.35
    city: str = "Fès"


class ProposalRankingRequestItem(BaseModel):
    proposal_id: int
    title: str
    description: str
    theme: str
    address: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    votes: int = 1
    target_holiday_id: Optional[str] = None
    estimated_cost_mad: Optional[float] = None
    target_audience: Optional[str] = None
    estimated_participants: Optional[int] = None
    logistics_needs: List[str] = Field(default_factory=list)
    proposed_date: Optional[str] = None
    organiser_type: Optional[str] = None


class RankProposalsRequest(BaseModel):
    proposals: List[ProposalRankingRequestItem] = Field(default_factory=list)
    holidays: List[NationalHolidayRequest] = Field(default_factory=list)


class RankedProposalResponseItem(BaseModel):
    proposal_id: int
    rank: int
    rag_score: float
    matched_holiday_id: Optional[str] = None
    matched_holiday_name: Optional[str] = None
    compliance_status: str
    rag_reason: str
    criteria_breakdown: dict


class RankProposalsResponse(BaseModel):
    ranked_proposals: List[RankedProposalResponseItem]


class EvaluateProposalsBatchRequest(BaseModel):
    proposals: List[ProposalRankingRequestItem] = Field(default_factory=list)


class EvaluatedProposalItem(BaseModel):
    proposal_id: int
    rank: Optional[int] = None
    routing_queue: str
    eligibility_status: str
    spam_reason: Optional[str] = None
    detected_language: str
    matched_holiday_id: Optional[str] = None
    matched_holiday_name: Optional[str] = None
    estimated_cost_mad: Optional[float] = None
    extracted_data: Dict[str, Any] = Field(default_factory=dict)
    scores: CriteriaScoresOut
    final_score: float
    similar_proposals: List[SimilarProposalOut] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    risks: List[str] = Field(default_factory=list)
    missing_information: List[str] = Field(default_factory=list)
    evidence: List[EvidenceOut] = Field(default_factory=list)
    rag_reason: str
    model_version: str


class EvaluateProposalsBatchResponse(BaseModel):
    evaluated_proposals: List[EvaluatedProposalItem]


class AsyncJobSubmittedResponse(BaseModel):
    job_id: str
    status: str
    mode: str


class AsyncJobStatusResponse(BaseModel):
    job_id: str
    status: str
    mode: Optional[str] = None
    result: Optional[Any] = None
    error: Optional[str] = None


storage_client: Optional[MinioStorageClient] = None
vision_pipeline: Optional[IncidentVisionPipeline] = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global storage_client, vision_pipeline
    storage_client = MinioStorageClient()
    vision_pipeline = IncidentVisionPipeline()
    yield


app = FastAPI(
    title="Mdinty AI Service",
    description="Modération silencieuse, vision par ordinateur et évaluation RAG multi-critères des propositions citoyennes",
    lifespan=lifespan,
)


@app.get("/health")
def health_check():
    return {
        "status": "UP",
        "pipeline_ready": storage_client is not None and vision_pipeline is not None,
    }


@app.post("/api/v1/analyze-incident", response_model=AnalyzeIncidentResponse)
def analyze_incident(payload: AnalyzeIncidentRequest) -> AnalyzeIncidentResponse:
    if storage_client is None or vision_pipeline is None:
        raise HTTPException(status_code=503, detail="Pipeline IA non initialisé.")

    try:
        image = storage_client.download_image(payload.photo_url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    candidates = [
        NearbyIncidentCandidate(
            incident_id=item.incident_id,
            latitude=item.latitude,
            longitude=item.longitude,
            embedding=item.embedding,
            hours_ago=item.hours_ago,
            duplicate_count=item.duplicate_count,
        )
        for item in payload.nearby_incidents
    ]

    result = vision_pipeline.analyze(
        image=image,
        category=payload.category,
        latitude=payload.latitude,
        longitude=payload.longitude,
        nearby_incidents=candidates,
    )

    return AnalyzeIncidentResponse(
        incident_id=payload.incident_id,
        ai_status=result.ai_status,
        confidence=result.confidence,
        is_valid=result.is_valid,
        category_consistent=result.category_consistent,
        predicted_category=result.predicted_category,
        severity=result.severity,
        priority_score=result.priority_score,
        is_duplicate=result.is_duplicate,
        duplicate_of_id=result.duplicate_of_id,
        merged_report_count=result.merged_report_count,
        reason=result.reason,
        embedding=result.embedding,
    )


@app.post("/api/v1/rank-proposals", response_model=RankProposalsResponse)
def rank_proposals(payload: RankProposalsRequest) -> RankProposalsResponse:
    proposal_inputs = [
        ProposalRankingInput(
            proposal_id=item.proposal_id,
            title=item.title,
            description=item.description,
            theme=item.theme,
            address=item.address,
            latitude=item.latitude,
            longitude=item.longitude,
            votes=item.votes,
            target_holiday_id=item.target_holiday_id,
            estimated_cost_mad=item.estimated_cost_mad,
            target_audience=item.target_audience,
            estimated_participants=item.estimated_participants,
            logistics_needs=item.logistics_needs,
        )
        for item in payload.proposals
    ]

    holiday_inputs = (
        [
            HolidayConfigInput(
                holiday_id=h.holiday_id,
                name=h.name,
                date_window=h.date_window,
                budget_mad=h.budget_mad,
                allowed_themes=h.allowed_themes,
                eligibility_rules=h.eligibility_rules,
                details=h.details,
                max_recommended_cost_ratio=h.max_recommended_cost_ratio,
                city=h.city,
            )
            for h in payload.holidays
        ]
        if payload.holidays
        else None
    )

    ranked = rank_proposals_batch(proposals=proposal_inputs, holidays=holiday_inputs)
    return RankProposalsResponse(
        ranked_proposals=[
            RankedProposalResponseItem(
                proposal_id=r.proposal_id,
                rank=r.rank,
                rag_score=r.rag_score,
                matched_holiday_id=r.matched_holiday_id,
                matched_holiday_name=r.matched_holiday_name,
                compliance_status=r.compliance_status,
                rag_reason=r.rag_reason,
                criteria_breakdown=r.criteria_breakdown,
            )
            for r in ranked
        ]
    )


@app.post("/api/v1/evaluate-proposals", response_model=EvaluateProposalsBatchResponse)
def evaluate_proposals_batch(payload: EvaluateProposalsBatchRequest) -> EvaluateProposalsBatchResponse:
    results: List[EvaluatedProposalItem] = []

    for item in payload.proposals:
        others = [
            ExistingProposalItem(
                id=other.proposal_id,
                title=other.title,
                description=other.description,
                theme=other.theme,
                address=other.address,
                latitude=other.latitude,
                longitude=other.longitude,
                votes=other.votes,
            )
            for other in payload.proposals
            if other.proposal_id != item.proposal_id
        ]

        eval_out = evaluate_proposal(
            ProposalEvaluationRequest(
                id=item.proposal_id,
                title=item.title,
                description=item.description,
                theme=item.theme,
                address=item.address,
                latitude=item.latitude,
                longitude=item.longitude,
                votes=item.votes,
                targetHolidayId=item.target_holiday_id,
                estimatedCostMad=item.estimated_cost_mad,
                targetAudience=item.target_audience,
                estimatedParticipants=item.estimated_participants,
                logisticsNeeds=item.logistics_needs,
                existingProposals=others,
            )
        )

        results.append(
            EvaluatedProposalItem(
                proposal_id=eval_out.proposalId,
                routing_queue=eval_out.routingQueue,
                eligibility_status=eval_out.eligibilityStatus,
                spam_reason=eval_out.spamReason,
                detected_language=eval_out.detectedLanguage,
                matched_holiday_id=eval_out.matchedHolidayId,
                matched_holiday_name=eval_out.matchedHolidayName,
                estimated_cost_mad=eval_out.estimatedCostMad,
                extracted_data=eval_out.extractedData,
                scores=eval_out.scores,
                final_score=eval_out.finalScore,
                similar_proposals=eval_out.similarProposals,
                strengths=eval_out.strengths,
                risks=eval_out.risks,
                missing_information=eval_out.missingInformation,
                evidence=eval_out.evidence,
                rag_reason=eval_out.ragReason,
                model_version=eval_out.modelVersion,
            )
        )

    eligible_or_review = [r for r in results if r.routing_queue != "SPAM"]
    spam_items = [r for r in results if r.routing_queue == "SPAM"]

    eligible_or_review.sort(key=lambda r: r.final_score, reverse=True)
    for idx, item in enumerate(eligible_or_review, start=1):
        item.rank = idx

    return EvaluateProposalsBatchResponse(evaluated_proposals=eligible_or_review + spam_items)


@app.post("/api/v1/jobs/evaluate-proposals", response_model=AsyncJobSubmittedResponse, status_code=status.HTTP_202_ACCEPTED)
def enqueue_evaluate_proposals_job(payload: EvaluateProposalsBatchRequest) -> AsyncJobSubmittedResponse:
    info = submit_evaluation_batch_job([p.model_dump() for p in payload.proposals])
    return AsyncJobSubmittedResponse(**info)


@app.post("/api/v1/jobs/rank-proposals", response_model=AsyncJobSubmittedResponse, status_code=status.HTTP_202_ACCEPTED)
def enqueue_rank_proposals_job(payload: RankProposalsRequest) -> AsyncJobSubmittedResponse:
    info = submit_ranking_job(
        [p.model_dump() for p in payload.proposals],
        [h.model_dump() for h in payload.holidays] if payload.holidays else None,
    )
    return AsyncJobSubmittedResponse(**info)


@app.get("/api/v1/jobs/{job_id}", response_model=AsyncJobStatusResponse)
def fetch_job_status(job_id: str) -> AsyncJobStatusResponse:
    info = get_job_status(job_id)
    if info.get("status") == "NOT_FOUND":
        raise HTTPException(status_code=404, detail=info.get("error", "Job introuvable"))
    return AsyncJobStatusResponse(**info)