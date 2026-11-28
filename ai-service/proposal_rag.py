import math
import os
import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from pydantic import BaseModel, Field

try:
    from sentence_transformers import SentenceTransformer
except ImportError:
    SentenceTransformer = None


# ==============================================================================
# 1. VERIFIED KNOWLEDGE BASE (Fès Municipal Rules & National Holidays)
# ==============================================================================
VERIFIED_KNOWLEDGE_BASE: List[Dict[str, Any]] = [
    {
        "document_id": "DOC-001",
        "title": "Règlement d'occupation temporaire de l'espace public — Commune de Fès",
        "category": "INFRASTRUCTURE",
        "source": "Arrêté Municipal Fès — Division Urbanisme",
        "publication_date": "2026-01-15",
        "version": 1,
        "is_verified": True,
        "max_budget_mad": 250000,
        "content": (
            "Toute installation fixe ou temporaire sur la voie publique, place ou jardin public "
            "à Fès nécessite une autorisation préalable des autorités locales (Arrondissement) "
            "au moins 15 jours avant l'événement. Dans la Médina classée UNESCO, aucune modification "
            "structurelle n'est autorisée sans avis de l'ADER-Fès."
        ),
    },
    {
        "document_id": "DOC-002",
        "title": "Guide d'organisation des événements sportifs et tournois de quartier",
        "category": "SPORT",
        "source": "Direction Jeunesse & Sports — Fès",
        "publication_date": "2026-01-10",
        "version": 1,
        "is_verified": True,
        "max_budget_mad": 150000,
        "content": (
            "Les tournois sportifs citoyens (football, basketball, course à pied) requièrent "
            "un dispositif de premiers secours (Croissant-Rouge / ambulance), une déclaration aux "
            "autorités de sécurité, et une réservation officielle des terrains de proximité. "
            "Budget indicatif recommandé entre 15 000 MAD et 150 000 MAD."
        ),
    },
    {
        "document_id": "DOC-003",
        "title": "Charte Fès Verte — Plantation d'arbres et espaces verts urbains",
        "category": "ECOLOGY",
        "source": "Service Environnement & Espaces Verts — Commune de Fès",
        "publication_date": "2026-02-01",
        "version": 1,
        "is_verified": True,
        "max_budget_mad": 200000,
        "content": (
            "Les campagnes de plantation d'arbres et d'aménagement d'espaces verts doivent privilégier "
            "des essences résistantes à la sécheresse (olivier, caroubier, jacaranda) avec un plan "
            "d'arrosage validé par le service Nadafa / Espaces Verts. Budget type : 20 000 à 200 000 MAD."
        ),
    },
    {
        "document_id": "DOC-004",
        "title": "Cadre des célébrations nationales (Marche Verte, Fête du Trône, Indépendance)",
        "category": "CULTURE",
        "source": "Wilaya de la Région Fès-Meknès",
        "publication_date": "2026-01-20",
        "version": 1,
        "is_verified": True,
        "max_budget_mad": 300000,
        "content": (
            "Les initiatives culturelles, artistiques, patriotiques et citoyennes liées aux fêtes "
            "nationales (Fête du Trône - 30 juillet, Marche Verte - 6 novembre, Fête de l'Indépendance - "
            "18 novembre) sont prioritaires lorsqu'elles favorisent la cohésion sociale, la jeunesse "
            "et la valorisation du patrimoine de Fès."
        ),
    },
    {
        "document_id": "DOC-005",
        "title": "Programme Jeunesse, Formation et Inclusion Numérique à Fès",
        "category": "YOUTH_EDUCATION",
        "source": "Initiative Nationale pour le Développement Humain (INDH) — Fès",
        "publication_date": "2026-02-12",
        "version": 1,
        "is_verified": True,
        "max_budget_mad": 180000,
        "content": (
            "Les ateliers de formation, soutien scolaire, initiation au numérique et entrepreneuriat "
            "destinés aux jeunes et étudiants doivent préciser le lieu d'accueil (maison des jeunes, "
            "centre culturel), le nombre de bénéficiaires et l'encadrement pédagogique."
        ),
    },
    {
        "document_id": "DOC-006",
        "title": "Plan de Mobilité Douce et Sécurité Piétonne — Fès",
        "category": "MOBILITY",
        "source": "Agence Urbaine de Fès",
        "publication_date": "2026-01-28",
        "version": 1,
        "is_verified": True,
        "max_budget_mad": 250000,
        "content": (
            "Les aménagements de pistes cyclables, passages piétons sécurisés et signalisation "
            "urbaine sont évalués selon la densité de circulation, la proximité des écoles et "
            "la conformité au schéma directeur de voirie."
        ),
    },
]

NATIONAL_HOLIDAYS = [
    {
        "id": "fete-du-trone",
        "name": "Fête du Trône",
        "keywords": ["trone", "trône", "30 juillet", "monarchie", "royal", "developpement", "espace vert", "inauguration"],
        "default_themes": ["INFRASTRUCTURE", "ECOLOGY", "CULTURE", "SOLIDARITE"],
    },
    {
        "id": "marche-verte",
        "name": "Anniversaire de la Marche Verte",
        "keywords": ["marche verte", "massira", "6 novembre", "sahara", "patriotique", "unitee", "unite"],
        "default_themes": ["CULTURE", "SPORT", "YOUTH_EDUCATION"],
    },
    {
        "id": "fete-independance",
        "name": "Fête de l'Indépendance",
        "keywords": ["independance", "indépendance", "18 novembre", "histoire", "memoire", "patrimoine"],
        "default_themes": ["CULTURE", "PATRIMOINE_TOURISME", "YOUTH_EDUCATION"],
    },
    {
        "id": "fete-jeunesse",
        "name": "Fête de la Jeunesse",
        "keywords": ["jeunesse", "21 aout", "etudiant", "formation", "sport", "tournoi", "jeunes"],
        "default_themes": ["SPORT", "YOUTH_EDUCATION"],
    },
]

SCORING_WEIGHTS = {
    "social_impact": 0.25,
    "relevance": 0.25,
    "feasibility": 0.20,
    "budget": 0.15,
    "citizen_support": 0.15,
}
MODEL_VERSION = "mdinty-proposal-engine-v2.0"


# ==============================================================================
# 2. PYDANTIC SCHEMAS (Input & Output Contracts)
# ==============================================================================
class ExistingProposalItem(BaseModel):
    id: int
    title: str
    description: str
    theme: str
    address: Optional[str] = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    votes: int = 0


class ProposalEvaluationRequest(BaseModel):
    id: int
    title: str
    description: str
    theme: str
    address: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    votes: int = 0
    targetHolidayId: Optional[str] = None
    estimatedCostMad: Optional[float] = None
    existingProposals: List[ExistingProposalItem] = Field(default_factory=list)


class SimilarProposalOut(BaseModel):
    id: int
    title: str
    similarityScore: float
    distanceMeters: Optional[float] = None


class EvidenceOut(BaseModel):
    documentId: str
    title: str
    excerpt: str
    isVerified: bool
    similarity: float


class CriteriaScoresOut(BaseModel):
    socialImpact: float
    relevance: float
    feasibility: float
    budget: float
    citizenSupport: float


class ProposalEvaluationResponse(BaseModel):
    proposalId: int
    routingQueue: str  # ELIGIBLE | NEEDS_REVIEW | SPAM
    eligibilityStatus: str  # CONFORME | PARTIEL | NON_CONFORME | SPAM
    spamReason: Optional[str] = None
    detectedLanguage: str
    matchedHolidayId: Optional[str] = None
    matchedHolidayName: Optional[str] = None
    estimatedCostMad: Optional[float] = None
    extractedData: Dict[str, Any]
    scores: CriteriaScoresOut
    finalScore: float
    similarProposals: List[SimilarProposalOut]
    strengths: List[str]
    risks: List[str]
    missingInformation: List[str]
    evidence: List[EvidenceOut]
    ragReason: str
    modelVersion: str = MODEL_VERSION


# ==============================================================================
# 3. EMBEDDING SINGLETON & HELPERS
# ==============================================================================
class EmbeddingProvider:
    _model = None

    @classmethod
    def get_model(cls):
        if cls._model is None and SentenceTransformer is not None:
            model_name = os.getenv(
                "EMBEDDING_MODEL",
                "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
            )
            cls._model = SentenceTransformer(model_name)
        return cls._model

    @classmethod
    def encode(cls, texts: List[str]) -> Optional[np.ndarray]:
        model = cls.get_model()
        if model is None or not texts:
            return None
        return model.encode(texts, normalize_embeddings=True)


def haversine_meters(lat1: Optional[float], lon1: Optional[float], lat2: Optional[float], lon2: Optional[float]) -> Optional[float]:
    if None in (lat1, lon1, lat2, lon2):
        return None
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 1)


def cosine_sim_fallback(a: str, b: str) -> float:
    tokens_a = set(re.findall(r"[a-zA-Z\u0600-\u06FF]{3,}", a.lower()))
    tokens_b = set(re.findall(r"[a-zA-Z\u0600-\u06FF]{3,}", b.lower()))
    if not tokens_a or not tokens_b:
        return 0.0
    return len(tokens_a & tokens_b) / math.sqrt(len(tokens_a) * len(tokens_b))


# ==============================================================================
# 4. PIPELINE STAGES
# ==============================================================================
def check_spam_and_quality(title: str, description: str) -> Tuple[bool, Optional[str]]:
    """Stage 1: Reject keyboard smashes ('kj', 'll', 'ggjk'), empty or unreadable inputs."""
    t = (title or "").strip()
    d = (description or "").strip()
    combined = f"{t} {d}".strip()

    if len(t) < 4 or len(d) < 10:
        return True, "Titre ou description trop court pour décrire un projet citoyen exploitable."

    # Repeated single character (e.g., 'aaaaaa', 'kkkk')
    if re.search(r"(.)\1{4,}", combined.lower()):
        return True, "Répétition de caractères détectée (contenu non exploitable)."

    # Tokenize words (supports Latin + Arabic)
    words = re.findall(r"[a-zA-ZÀ-ÿ\u0600-\u06FF]{2,}", combined)
    if len(words) < 3:
        return True, "Nombre de mots significatifs insuffisant (description incompréhensible)."

    # Check Latin vowel ratio to catch 'ggjk', 'ncbhiw', 'asdfgh'
    latin_chars = re.findall(r"[a-zA-Z]", combined.lower())
    if len(latin_chars) >= 6:
        vowels = sum(1 for c in latin_chars if c in "aeiouy")
        vowel_ratio = vowels / len(latin_chars)
        if vowel_ratio < 0.16:
            return True, "Texte aléatoire ou suite de consonnes détectée (spam)."

    return False, None


def detect_language(text: str) -> str:
    if re.search(r"[\u0600-\u06FF]", text):
        return "ar"
    darija_markers = ["dyl", "dyal", "chi", "bach", "fès", "fes", "mzyan", "hadi", "khass", "lghaba", "mdina"]
    lower = text.lower()
    if any(re.search(rf"\b{m}\b", lower) for m in darija_markers):
        return "darija"
    return "fr"


def extract_structured_attributes(req: ProposalEvaluationRequest) -> Dict[str, Any]:
    """Stage 2: Extract structured fields from free-text citizen input."""
    text = f"{req.title} {req.description}".lower()

    # Extract participants if mentioned (e.g. "200 jeunes", "50 participants")
    part_match = re.search(r"(\d{2,5})\s*(jeunes|participants|personnes|enfants|etudiants|étudiants|citoyens)", text)
    expected_participants = int(part_match.group(1)) if part_match else None

    # Extract budget from text if estimatedCostMad wasn't explicitly set
    extracted_budget = req.estimatedCostMad
    if extracted_budget is None:
        budget_match = re.search(r"(\d[\d\s]{2,8})\s*(mad|dh|dhs|dirhams)", text)
        if budget_match:
            extracted_budget = float(re.sub(r"\s+", "", budget_match.group(1)))

    # Target audience detection
    audiences = []
    if any(k in text for k in ["jeune", "etudiant", "étudiant", "lycee", "universit"]):
        audiences.append("Jeunes & Étudiants")
    if any(k in text for k in ["enfant", "ecole", "école", "scolaire"]):
        audiences.append("Enfants")
    if any(k in text for k in ["famille", "quartier", "habitant", "citoyen"]):
        audiences.append("Familles & Riverains")
    if not audiences:
        audiences.append("Grand public")

    # Authorization & resource inference
    authorizations = []
    if any(k in text for k in ["place", "rue", "parc", "jardin", "espace public", "terrain", "quartier"]):
        authorizations.append("Autorisation d'occupation temporaire de l'espace public (Arrondissement)")
    if req.theme.upper() == "SPORT" or "tournoi" in text:
        authorizations.append("Validation sécurité & dispositif premiers secours")
    if "medina" in (req.address + " " + text).lower() or "médina" in (req.address + " " + text).lower():
        authorizations.append("Avis patrimonial ADER-Fès (zone Médina)")

    return {
        "targetAudience": audiences,
        "expectedParticipants": expected_participants,
        "inferredBudgetMad": extracted_budget,
        "authorizationNeeds": authorizations,
        "hasPreciseCoordinates": req.latitude is not None and req.longitude is not None,
    }


def match_national_holiday(req: ProposalEvaluationRequest) -> Tuple[Optional[str], Optional[str]]:
    if req.targetHolidayId:
        for h in NATIONAL_HOLIDAYS:
            if h["id"] == req.targetHolidayId:
                return h["id"], h["name"]

    text = f"{req.title} {req.description}".lower()
    best_holiday = None
    best_hits = 0
    for h in NATIONAL_HOLIDAYS:
        hits = sum(1 for kw in h["keywords"] if kw in text)
        if hits > best_hits:
            best_hits = hits
            best_holiday = h

    if best_holiday and best_hits > 0:
        return best_holiday["id"], best_holiday["name"]

    # Theme fallback
    theme_up = (req.theme or "").upper()
    for h in NATIONAL_HOLIDAYS:
        if theme_up in h["default_themes"]:
            return h["id"], h["name"]

    return None, None


def retrieve_verified_evidence(req: ProposalEvaluationRequest, top_k: int = 2) -> List[EvidenceOut]:
    """RAG Function 1: Semantic search over verified municipal rules & guides."""
    query = f"{req.theme} - {req.title}. {req.description} ({req.address})"
    doc_texts = [f"{d['category']} - {d['title']}: {d['content']}" for d in VERIFIED_KNOWLEDGE_BASE]

    embeddings = EmbeddingProvider.encode([query] + doc_texts)
    scored_docs: List[Tuple[float, Dict[str, Any]]] = []

    if embeddings is not None:
        q_vec = embeddings[0]
        for idx, doc in enumerate(VERIFIED_KNOWLEDGE_BASE):
            sim = float(np.dot(q_vec, embeddings[idx + 1]))
            if doc["category"] == req.theme.upper():
                sim += 0.12  # Category alignment boost
            scored_docs.append((min(sim, 1.0), doc))
    else:
        for doc in VERIFIED_KNOWLEDGE_BASE:
            sim = cosine_sim_fallback(query, f"{doc['title']} {doc['content']}")
            if doc["category"] == req.theme.upper():
                sim += 0.25
            scored_docs.append((min(sim, 1.0), doc))

    scored_docs.sort(key=lambda x: x[0], reverse=True)
    results: List[EvidenceOut] = []
    for sim, doc in scored_docs[:top_k]:
        results.append(
            EvidenceOut(
                documentId=doc["document_id"],
                title=doc["title"],
                excerpt=doc["content"][:220] + ("..." if len(doc["content"]) > 220 else ""),
                isVerified=doc["is_verified"],
                similarity=round(sim, 3),
            )
        )
    return results


def retrieve_similar_proposals(req: ProposalEvaluationRequest, threshold: float = 0.72) -> List[SimilarProposalOut]:
    """RAG Function 2: Semantic + geospatial duplicate/complementarity search."""
    candidates = [p for p in req.existingProposals if p.id != req.id]
    if not candidates:
        return []

    query = f"{req.title}. {req.description}"
    cand_texts = [f"{c.title}. {c.description}" for c in candidates]
    embeddings = EmbeddingProvider.encode([query] + cand_texts)

    similars: List[SimilarProposalOut] = []
    for idx, cand in enumerate(candidates):
        if embeddings is not None:
            sim = float(np.dot(embeddings[0], embeddings[idx + 1]))
        else:
            sim = cosine_sim_fallback(query, cand_texts[idx])

        dist = haversine_meters(req.latitude, req.longitude, cand.latitude, cand.longitude)
        # Boost similarity slightly if within 500m in the same neighborhood
        effective_sim = sim + (0.06 if dist is not None and dist <= 500 else 0.0)

        if effective_sim >= threshold:
            similars.append(
                SimilarProposalOut(
                    id=cand.id,
                    title=cand.title,
                    similarityScore=round(min(effective_sim, 1.0), 3),
                    distanceMeters=dist,
                )
            )

    similars.sort(key=lambda x: x.similarityScore, reverse=True)
    return similars[:3]


# ==============================================================================
# 5. MAIN EVALUATION ORCHESTRATOR
# ==============================================================================
def evaluate_proposal(req: ProposalEvaluationRequest) -> ProposalEvaluationResponse:
    # 1. Input & Spam Gate
    is_spam, spam_reason = check_spam_and_quality(req.title, req.description)
    lang = detect_language(f"{req.title} {req.description}")

    if is_spam:
        return ProposalEvaluationResponse(
            proposalId=req.id,
            routingQueue="SPAM",
            eligibilityStatus="SPAM",
            spamReason=spam_reason,
            detectedLanguage=lang,
            estimatedCostMad=req.estimatedCostMad,
            extractedData={},
            scores=CriteriaScoresOut(socialImpact=0, relevance=0, feasibility=0, budget=0, citizenSupport=0),
            finalScore=0.0,
            similarProposals=[],
            strengths=[],
            risks=[spam_reason or "Contenu invalide"],
            missingInformation=["Description détaillée et compréhensible du projet"],
            evidence=[],
            ragReason=f"Rejeté vers Spam : {spam_reason}",
        )

    # 2. Preprocessing & Entity Extraction
    extracted = extract_structured_attributes(req)
    effective_budget = extracted["inferredBudgetMad"]

    # 3. Semantic Retrieval (Verified Docs + Similar Proposals + Holiday Match)
    holiday_id, holiday_name = match_national_holiday(req)
    evidence = retrieve_verified_evidence(req, top_k=2)
    similars = retrieve_similar_proposals(req)

    # 4. Rule-Based Validation & Missing Info Detection
    strengths: List[str] = []
    risks: List[str] = []
    missing_info: List[str] = []

    if holiday_name:
        strengths.append(f"Alignement pertinent avec l'événement national « {holiday_name} ».")
    if evidence:
        strengths.append(f"Cadre réglementaire identifié ({evidence[0].documentId} — {evidence[0].title}).")
    if req.votes >= 5:
        strengths.append(f"Forte adhésion citoyenne ({req.votes} soutiens).")
    elif req.votes > 0:
        strengths.append(f"Soutien citoyen initial enregistré ({req.votes} vote(s)).")

    if len(req.description.strip()) < 45:
        missing_info.append("Description opérationnelle trop brève (préciser les étapes et bénéficiaires).")
    if effective_budget is None:
        missing_info.append("Estimation budgétaire en MAD non renseignée.")
    if not req.address or req.address.lower().startswith("détection"):
        missing_info.append("Localisation ou quartier précis à Fès à confirmer.")

    # Budget ceiling check against top matched verified doc
    matched_doc = next((d for d in VERIFIED_KNOWLEDGE_BASE if evidence and d["document_id"] == evidence[0].documentId), None)
    max_allowed = matched_doc["max_budget_mad"] if matched_doc else 250000

    if effective_budget is not None and effective_budget > max_allowed:
        risks.append(
            f"Budget demandé ({int(effective_budget)} MAD) supérieur au plafond indicatif ({max_allowed} MAD) [{evidence[0].documentId}]."
        )
    for auth in extracted["authorizationNeeds"]:
        risks.append(f"Prérequis administratif : {auth}.")
    if similars:
        risks.append(
            f"{len(similars)} proposition(s) similaire(s) détectée(s) (ex: #{similars[0].id} « {similars[0].title} ») — fusion recommandée."
        )

    # 5. Deterministic Multi-Criteria Scoring (0-100 each)
    # A. Social Impact
    social_impact = 60.0
    if len(extracted["targetAudience"]) > 1 or extracted["targetAudience"][0] != "Grand public":
        social_impact += 15.0
    if extracted["expectedParticipants"]:
        social_impact += min(20.0, extracted["expectedParticipants"] / 10.0)
    if len(req.description.strip()) >= 80:
        social_impact += 10.0
    social_impact = min(100.0, round(social_impact, 1))

    # B. Relevance (RAG doc similarity + holiday fit)
    doc_sim = evidence[0].similarity if evidence else 0.5
    relevance = round(min(100.0, (doc_sim * 75.0) + (25.0 if holiday_name else 10.0)), 1)

    # C. Feasibility (clarity + location + low unresolved risks)
    feasibility = 85.0
    if len(req.description.strip()) < 45:
        feasibility -= 20.0
    if not extracted["hasPreciseCoordinates"]:
        feasibility -= 10.0
    if len(extracted["authorizationNeeds"]) >= 2:
        feasibility -= 10.0
    feasibility = max(25.0, min(100.0, round(feasibility, 1)))

    # D. Budget Coherence
    if effective_budget is None:
        budget_score = 60.0  # Neutral penalty when missing
    elif effective_budget <= max_allowed:
        budget_score = 92.0
    else:
        over_ratio = (effective_budget - max_allowed) / max_allowed
        budget_score = max(30.0, round(85.0 - over_ratio * 50.0, 1))

    # E. Citizen Support (logarithmic scaling on votes)
    citizen_support = round(min(100.0, 40.0 + math.log1p(max(0, req.votes)) * 22.0), 1)

    final_score = round(
        social_impact * SCORING_WEIGHTS["social_impact"]
        + relevance * SCORING_WEIGHTS["relevance"]
        + feasibility * SCORING_WEIGHTS["feasibility"]
        + budget_score * SCORING_WEIGHTS["budget"]
        + citizen_support * SCORING_WEIGHTS["citizen_support"],
        2,
    )

    # 6. Routing Decision (ELIGIBLE vs NEEDS_REVIEW)
    needs_review = (
        len(missing_info) >= 2
        or (effective_budget is not None and effective_budget > max_allowed)
        or len(similars) > 0
        or len(req.description.strip()) < 35
    )

    routing_queue = "NEEDS_REVIEW" if needs_review else "ELIGIBLE"
    eligibility_status = "PARTIEL" if needs_review else "CONFORME"

    # Grounded human-readable summary for the card
    summary_parts = []
    if holiday_name:
        summary_parts.append(f"Fête « {holiday_name} »")
    if effective_budget is not None:
        summary_parts.append(f"budget {int(effective_budget)} MAD")
    summary_parts.append(f"{req.votes} vote(s)")
    if evidence:
        summary_parts.append(f"réf. {evidence[0].documentId}")
    if missing_info:
        summary_parts.append(f"à préciser : {missing_info[0].lower()}")
    elif similars:
        summary_parts.append(f"doublon potentiel avec #{similars[0].id}")

    rag_reason = " • ".join(summary_parts) + "."

    return ProposalEvaluationResponse(
        proposalId=req.id,
        routingQueue=routing_queue,
        eligibilityStatus=eligibility_status,
        detectedLanguage=lang,
        matchedHolidayId=holiday_id,
        matchedHolidayName=holiday_name,
        estimatedCostMad=effective_budget,
        extractedData=extracted,
        scores=CriteriaScoresOut(
            socialImpact=social_impact,
            relevance=relevance,
            feasibility=feasibility,
            budget=budget_score,
            citizenSupport=citizen_support,
        ),
        finalScore=final_score,
        similarProposals=similars,
        strengths=strengths,
        risks=risks,
        missingInformation=missing_info,
        evidence=evidence,
        ragReason=rag_reason,
    )