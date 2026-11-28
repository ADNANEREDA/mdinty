from __future__ import annotations

import os
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from dotenv import load_dotenv

load_dotenv()

BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", "redis://localhost:6379/0")

try:
    from celery import Celery
except ImportError:
    Celery = None

celery_app = None
if Celery is not None:
    celery_app = Celery("mdinty_ai_worker", broker=BROKER_URL, backend=RESULT_BACKEND)
    celery_app.conf.update(
        task_serializer="json",
        result_serializer="json",
        accept_content=["json"],
        task_track_started=True,
        result_expires=3600,
    )

_FALLBACK_LOCK = threading.Lock()
_FALLBACK_JOBS: Dict[str, Dict[str, Any]] = {}
_EXECUTOR = ThreadPoolExecutor(max_workers=4)


def _run_evaluate_batch_payload(proposals_data: List[Dict[str, Any]]) -> Dict[str, Any]:
    from proposal_engine import (
        ExistingProposalItem,
        ProposalEvaluationRequest,
        compute_district_vote_medians,
        evaluate_proposal,
    )

    medians = compute_district_vote_medians([(p.get("address", ""), int(p.get("votes", 0))) for p in proposals_data])
    results: List[Dict[str, Any]] = []

    for item in proposals_data:
        others = [
            ExistingProposalItem(
                id=other["proposal_id"],
                title=other["title"],
                description=other["description"],
                theme=other["theme"],
                address=other.get("address", ""),
                latitude=other.get("latitude"),
                longitude=other.get("longitude"),
                votes=int(other.get("votes", 0)),
            )
            for other in proposals_data
            if other["proposal_id"] != item["proposal_id"]
        ]

        eval_out = evaluate_proposal(
            ProposalEvaluationRequest(
                id=item["proposal_id"],
                title=item["title"],
                description=item["description"],
                theme=item["theme"],
                address=item.get("address", ""),
                latitude=item.get("latitude"),
                longitude=item.get("longitude"),
                votes=int(item.get("votes", 0)),
                targetHolidayId=item.get("target_holiday_id"),
                estimatedCostMad=item.get("estimated_cost_mad"),
                targetAudience=item.get("target_audience"),
                estimatedParticipants=item.get("estimated_participants"),
                logisticsNeeds=item.get("logistics_needs") or [],
                existingProposals=others,
            ),
            district_medians=medians,
        )

        results.append(
            {
                "proposal_id": eval_out.proposalId,
                "rank": None,
                "routing_queue": eval_out.routingQueue,
                "eligibility_status": eval_out.eligibilityStatus,
                "spam_reason": eval_out.spamReason,
                "detected_language": eval_out.detectedLanguage,
                "matched_holiday_id": eval_out.matchedHolidayId,
                "matched_holiday_name": eval_out.matchedHolidayName,
                "estimated_cost_mad": eval_out.estimatedCostMad,
                "extracted_data": eval_out.extractedData,
                "scores": eval_out.scores.model_dump(),
                "final_score": eval_out.finalScore,
                "similar_proposals": [s.model_dump() for s in eval_out.similarProposals],
                "strengths": eval_out.strengths,
                "risks": eval_out.risks,
                "missing_information": eval_out.missingInformation,
                "evidence": [e.model_dump() for e in eval_out.evidence],
                "rag_reason": eval_out.ragReason,
                "model_version": eval_out.modelVersion,
            }
        )

    eligible_or_review = [r for r in results if r["routing_queue"] != "SPAM"]
    spam_items = [r for r in results if r["routing_queue"] == "SPAM"]
    eligible_or_review.sort(key=lambda r: r["final_score"], reverse=True)
    for idx, r in enumerate(eligible_or_review, start=1):
        r["rank"] = idx

    return {"evaluated_proposals": eligible_or_review + spam_items}


def _run_rank_payload(
    proposals_data: List[Dict[str, Any]],
    holidays_data: Optional[List[Dict[str, Any]]],
) -> Dict[str, Any]:
    from proposal_engine import HolidayConfigInput, ProposalRankingInput, rank_proposals_batch

    items = [ProposalRankingInput(**p) for p in proposals_data]
    holidays = [HolidayConfigInput(**h) for h in holidays_data] if holidays_data else None
    ranked = rank_proposals_batch(items, holidays=holidays)
    return {"ranked_proposals": [r.model_dump() for r in ranked]}


if celery_app is not None:
    @celery_app.task(name="mdinty.evaluate_proposals_batch_task")
    def evaluate_proposals_batch_celery_task(proposals_data: List[Dict[str, Any]]) -> Dict[str, Any]:
        return _run_evaluate_batch_payload(proposals_data)

    @celery_app.task(name="mdinty.rank_proposals_task")
    def rank_proposals_celery_task(
        proposals_data: List[Dict[str, Any]],
        holidays_data: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        return _run_rank_payload(proposals_data, holidays_data)
else:
    evaluate_proposals_batch_celery_task = None
    rank_proposals_celery_task = None


def _is_redis_available(timeout: float = 0.25) -> bool:
    try:
        import redis

        parsed = urlparse(BROKER_URL)
        host = parsed.hostname or "localhost"
        port = parsed.port or 6379
        client = redis.Redis(host=host, port=port, socket_connect_timeout=timeout, socket_timeout=timeout)
        return bool(client.ping())
    except Exception:
        return False


def _launch_fallback_job(kind: str, fn, *args) -> str:
    job_id = str(uuid.uuid4())
    now = time.time()
    with _FALLBACK_LOCK:
        _FALLBACK_JOBS[job_id] = {
            "job_id": job_id,
            "kind": kind,
            "status": "PENDING",
            "mode": "local_executor_fallback",
            "created_at": now,
            "result": None,
            "error": None,
        }

    def _worker():
        with _FALLBACK_LOCK:
            if job_id in _FALLBACK_JOBS:
                _FALLBACK_JOBS[job_id]["status"] = "RUNNING"
        try:
            out = fn(*args)
            with _FALLBACK_LOCK:
                if job_id in _FALLBACK_JOBS:
                    _FALLBACK_JOBS[job_id]["status"] = "COMPLETED"
                    _FALLBACK_JOBS[job_id]["result"] = out
        except Exception as exc:
            with _FALLBACK_LOCK:
                if job_id in _FALLBACK_JOBS:
                    _FALLBACK_JOBS[job_id]["status"] = "FAILED"
                    _FALLBACK_JOBS[job_id]["error"] = str(exc)

    _EXECUTOR.submit(_worker)
    return job_id


def submit_evaluation_batch_job(proposals_data: List[Dict[str, Any]]) -> Dict[str, Any]:
    if celery_app is not None and evaluate_proposals_batch_celery_task is not None and _is_redis_available():
        async_res = evaluate_proposals_batch_celery_task.delay(proposals_data)
        return {"job_id": async_res.id, "status": "PENDING", "mode": "celery_redis"}
    job_id = _launch_fallback_job("evaluate_proposals_batch", _run_evaluate_batch_payload, proposals_data)
    return {"job_id": job_id, "status": "PENDING", "mode": "local_executor_fallback"}


def submit_ranking_job(
    proposals_data: List[Dict[str, Any]],
    holidays_data: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    if celery_app is not None and rank_proposals_celery_task is not None and _is_redis_available():
        async_res = rank_proposals_celery_task.delay(proposals_data, holidays_data)
        return {"job_id": async_res.id, "status": "PENDING", "mode": "celery_redis"}
    job_id = _launch_fallback_job("rank_proposals", _run_rank_payload, proposals_data, holidays_data)
    return {"job_id": job_id, "status": "PENDING", "mode": "local_executor_fallback"}


def get_job_status(job_id: str) -> Dict[str, Any]:
    with _FALLBACK_LOCK:
        if job_id in _FALLBACK_JOBS:
            return dict(_FALLBACK_JOBS[job_id])

    if celery_app is not None:
        try:
            from celery.result import AsyncResult

            res = AsyncResult(job_id, app=celery_app)
            state = res.state
            if state in ("PENDING", "RECEIVED"):
                return {"job_id": job_id, "status": "PENDING", "mode": "celery_redis", "result": None, "error": None}
            if state in ("STARTED", "RETRY"):
                return {"job_id": job_id, "status": "RUNNING", "mode": "celery_redis", "result": None, "error": None}
            if state == "SUCCESS":
                return {"job_id": job_id, "status": "COMPLETED", "mode": "celery_redis", "result": res.result, "error": None}
            if state == "FAILURE":
                return {"job_id": job_id, "status": "FAILED", "mode": "celery_redis", "result": None, "error": str(res.result)}
        except Exception:
            pass

    return {"job_id": job_id, "status": "NOT_FOUND", "result": None, "error": "Job introuvable ou expiré."}