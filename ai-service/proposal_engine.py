from __future__ import annotations

import json
import math
import os
import re
import unicodedata
from datetime import datetime, timezone
from statistics import median
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from dotenv import load_dotenv
from pydantic import BaseModel, Field

load_dotenv()

try:
    from sentence_transformers import SentenceTransformer
except ImportError:
    SentenceTransformer = None

try:
    from rank_bm25 import BM25Okapi
except ImportError:
    BM25Okapi = None

try:
    from openai import OpenAI
except ImportError:
    OpenAI = None

MODEL_VERSION = "mdinty-hybrid-rag-gpt-oss-120b-v3.2"
SPAM_AUTO_REJECT_THRESHOLD = 0.85
SPAM_REVIEW_THRESHOLD = 0.50

FORBIDDEN_REASON_SNIPPETS = [
    "explication concise et factuelle en français pour le chef de service",
    "explication concise et factuelle en francais pour le chef de service",
    "retourne strictement ce json",
    "summary_reason",
]

# ==============================================================================
# 1. BASE DOCUMENTAIRE VÉRIFIÉE, DATÉE ET TRAÇABLE — COMMUNE DE FÈS
# ==============================================================================
VERIFIED_KNOWLEDGE_BASE: List[Dict[str, Any]] = [
    {
        "document_id": "FES-REG-2025-01",
        "section_ref": "Art. 12 à 18 — Occupation temporaire de l'espace public",
        "title": "Règlement communal d'occupation temporaire de l'espace public — Commune de Fès",
        "source_authority": "Conseil Communal de Fès — Division des Affaires Juridiques",
        "effective_date": "2025-01-15",
        "version": "v2.4",
        "category": "INFRASTRUCTURE",
        "max_budget_mad": 250000.0,
        "is_verified": True,
        "keywords": [
            "espace public",
            "place",
            "voie publique",
            "scène",
            "installation",
            "médina",
            "ader",
            "arrondissement",
        ],
        "content": (
            "Toute installation fixe ou temporaire sur la voie publique, place ou jardin public à Fès "
            "nécessite une autorisation préalable de l'Arrondissement concerné au moins 15 jours avant l'événement. "
            "Dans la Médina classée UNESCO, aucune modification structurelle ni installation lourde n'est autorisée "
            "sans avis technique conforme de l'ADER-Fès. Plafond budgétaire indicatif : 250 000 MAD."
        ),
    },
    {
        "document_id": "FES-SPT-2025-02",
        "section_ref": "Chap. III — Manifestations sportives de proximité",
        "title": "Guide d'organisation des événements sportifs et tournois interquartiers à Fès",
        "source_authority": "Direction Régionale Jeunesse & Sports / Commune de Fès",
        "effective_date": "2025-03-01",
        "version": "v1.8",
        "category": "SPORT",
        "max_budget_mad": 150000.0,
        "is_verified": True,
        "keywords": [
            "sport",
            "tournoi",
            "football",
            "basketball",
            "course",
            "terrain",
            "secours",
            "jeunes",
            "quartier",
        ],
        "content": (
            "Les tournois sportifs citoyens (football, basketball, course à pied) requièrent un dispositif "
            "obligatoire de premiers secours (Croissant-Rouge ou ambulance), une déclaration aux autorités locales "
            "de sécurité et la réservation officielle d'un terrain de proximité. Budget indicatif : 15 000 à 150 000 MAD."
        ),
    },
    {
        "document_id": "FES-ENV-2025-03",
        "section_ref": "Axe 2 — Reboisement urbain et gestion hydrique",
        "title": "Charte Fès Verte — Plantation d'arbres et espaces verts résilients",
        "source_authority": "Service Espaces Verts & Environnement — Commune de Fès",
        "effective_date": "2025-02-10",
        "version": "v3.1",
        "category": "ECOLOGY",
        "max_budget_mad": 200000.0,
        "is_verified": True,
        "keywords": [
            "plantation",
            "arbres",
            "olivier",
            "caroubier",
            "parc",
            "jardin",
            "jnan sbil",
            "arrosage",
            "ecologie",
            "environnement",
            "vert",
        ],
        "content": (
            "Les campagnes de plantation d'arbres et d'aménagement d'espaces verts doivent privilégier des essences "
            "résistantes au stress hydrique (olivier, caroubier, jacaranda) accompagnées d'un plan d'arrosage "
            "validé par le service Espaces Verts / Nadafa. Budget type : 20 000 à 200 000 MAD."
        ),
    },
    {
        "document_id": "FES-CUL-2025-04",
        "section_ref": "Circulaire 04/2025 — Célébrations nationales et patrimoine",
        "title": "Cadre des célébrations nationales (Fête du Trône, Marche Verte, Indépendance)",
        "source_authority": "Wilaya de la Région Fès-Meknès / Commune de Fès",
        "effective_date": "2025-04-20",
        "version": "v2.0",
        "category": "CULTURE",
        "max_budget_mad": 300000.0,
        "is_verified": True,
        "keywords": [
            "fête du trône",
            "marche verte",
            "massira",
            "indépendance",
            "patrimoine",
            "culture",
            "festival",
            "citoyen",
        ],
        "content": (
            "Les initiatives culturelles, artistiques, patriotiques et citoyennes liées aux fêtes nationales "
            "(Fête du Trône - 30 juillet, Marche Verte - 6 novembre, Fête de l'Indépendance - 18 novembre) "
            "bénéficient d'une priorité lorsque leur programme détaille le lieu, le public cible et l'encadrement."
        ),
    },
    {
        "document_id": "FES-EDU-2025-05",
        "section_ref": "Programme Inclusion & Savoir — Art. 4 à 9",
        "title": "Programme Jeunesse, Formation, Sciences et Inclusion Numérique à Fès",
        "source_authority": "Commune de Fès — Commission Culture, Sport & Jeunesse",
        "effective_date": "2025-05-12",
        "version": "v1.5",
        "category": "YOUTH_EDUCATION",
        "max_budget_mad": 180000.0,
        "is_verified": True,
        "keywords": [
            "formation",
            "atelier",
            "jeunes",
            "étudiants",
            "collégiens",
            "astronomie",
            "numérique",
            "maison des jeunes",
            "éducation",
        ],
        "content": (
            "Les ateliers de formation, soutien scolaire, initiation scientifique (astronomie, robotique, numérique) "
            "doivent préciser le lieu d'accueil (maison des jeunes, centre culturel, établissement partenaire), "
            "l'effectif estimé de bénéficiaires et la qualification de l'encadrement pédagogique."
        ),
    },
    {
        "document_id": "FES-MOB-2025-06",
        "section_ref": "Schéma Directeur Mobilité Douce — Fès",
        "title": "Plan de Mobilité Douce, Accessibilité PMR et Sécurité Piétonne",
        "source_authority": "Service Voirie, Circulation & Transport — Commune de Fès",
        "effective_date": "2025-01-30",
        "version": "v2.2",
        "category": "MOBILITY",
        "max_budget_mad": 250000.0,
        "is_verified": True,
        "keywords": [
            "mobilité",
            "piéton",
            "piste cyclable",
            "passage piéton",
            "sécurité routière",
            "école",
            "pmr",
        ],
        "content": (
            "Les projets d'aménagement piéton, pistes cyclables et sécurisation des abords d'écoles sont évalués "
            "selon le flux de circulation, la proximité scolaire et la conformité au schéma directeur de voirie."
        ),
    },
]

NATIONAL_HOLIDAYS: List[Dict[str, Any]] = [
    {
        "id": "fete-du-trone",
        "name": "Fête du Trône",
        "keywords": [
            "fete du trone",
            "fête du trône",
            "trone",
            "trône",
            "30 juillet",
            "monarchie",
            "royal",
            "inauguration",
        ],
    },
    {
        "id": "marche-verte",
        "name": "Anniversaire de la Marche Verte",
        "keywords": [
            "marche verte",
            "massira",
            "6 novembre",
            "sahara",
            "patriotique",
            "unitee",
            "unite",
            "المسيرة",
        ],
    },
    {
        "id": "fete-independance",
        "name": "Fête de l'Indépendance",
        "keywords": [
            "fete de l'independance",
            "fête de l'indépendance",
            "independance",
            "indépendance",
            "18 novembre",
            "memoire",
            "الاستقلال",
        ],
    },
    {
        "id": "fete-jeunesse",
        "name": "Fête de la Jeunesse",
        "keywords": [
            "fete de la jeunesse",
            "fête de la jeunesse",
            "21 aout",
            "21 août",
            "الشباب",
        ],
    },
]

SCORING_WEIGHTS = {
    "social_impact": 0.30,
    "relevance": 0.25,
    "feasibility": 0.20,
    "budget": 0.15,
    "citizen_support": 0.10,
}

STOPWORDS_FR = {
    "de",
    "du",
    "des",
    "la",
    "le",
    "les",
    "un",
    "une",
    "et",
    "en",
    "au",
    "aux",
    "pour",
    "dans",
    "sur",
    "avec",
    "par",
    "d",
    "l",
    "a",
    "à",
    "qui",
    "que",
    "quoi",
    "est",
    "sont",
    "ce",
    "cet",
    "cette",
    "ses",
    "son",
    "leur",
    "leurs",
    "plus",
    "tres",
    "très",
    "tout",
    "tous",
    "toute",
    "toutes",
    "projet",
    "proposition",
    "initiative",
    "fes",
    "fès",
}


# ==============================================================================
# 2. SCHÉMAS PYDANTIC (RÉTRO-COMPATIBLES + NOUVEAUX CHAMPS AUDIT / ÉQUITÉ)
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
    createdAt: Optional[str] = None


class ProposalEvaluationRequest(BaseModel):
    id: int
    title: str
    description: str
    theme: str
    address: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    votes: int = 0
    createdAt: Optional[str] = None
    targetHolidayId: Optional[str] = None
    estimatedCostMad: Optional[float] = None
    targetAudience: Optional[str] = None
    estimatedParticipants: Optional[int] = None
    logisticsNeeds: List[str] = Field(default_factory=list)
    existingProposals: List[ExistingProposalItem] = Field(default_factory=list)


class SimilarProposalOut(BaseModel):
    id: int
    title: str
    similarityScore: float
    semanticSimilarity: Optional[float] = None
    distanceMeters: Optional[float] = None
    sameTheme: bool = False
    daysApart: Optional[float] = None


class EvidenceOut(BaseModel):
    documentId: str
    title: str
    excerpt: str
    isVerified: bool
    similarity: float
    sourceAuthority: Optional[str] = None
    date: Optional[str] = None
    effectiveDate: Optional[str] = None
    version: Optional[str] = None
    sectionRef: Optional[str] = None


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
    spamConfidence: float = 0.0
    detectedLanguage: str
    districtName: str = "Fès (Non précisé)"
    normalizedVotesScore: float = 0.0
    matchedHolidayId: Optional[str] = None
    matchedHolidayName: Optional[str] = None
    estimatedCostMad: Optional[float] = None
    extractedData: Dict[str, Any]
    scores: CriteriaScoresOut
    finalScore: float
    llmUsed: bool = False
    llmProvider: Optional[str] = None
    similarProposals: List[SimilarProposalOut]
    strengths: List[str]
    risks: List[str]
    missingInformation: List[str]
    evidence: List[EvidenceOut]
    ragReason: str
    modelVersion: str = MODEL_VERSION


class ProposalRankingInput(BaseModel):
    proposal_id: int
    title: str
    description: str
    theme: str
    address: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    votes: int = 1
    created_at: Optional[str] = None
    target_holiday_id: Optional[str] = None
    estimated_cost_mad: Optional[float] = None
    target_audience: Optional[str] = None
    estimated_participants: Optional[int] = None
    logistics_needs: List[str] = Field(default_factory=list)


class HolidayConfigInput(BaseModel):
    holiday_id: str
    name: str
    date_window: str = ""
    budget_mad: float = 100000.0
    allowed_themes: List[str] = Field(default_factory=list)
    eligibility_rules: List[str] = Field(default_factory=list)
    details: str = ""
    max_recommended_cost_ratio: float = 0.35
    city: str = "Fès"


class RankedProposalOutput(BaseModel):
    proposal_id: int
    rank: int
    rag_score: float
    matched_holiday_id: Optional[str] = None
    matched_holiday_name: Optional[str] = None
    compliance_status: str
    rag_reason: str
    criteria_breakdown: Dict[str, Any]


# ==============================================================================
# 3. EMBEDDINGS + UTILITAIRES GÉO / QUARTIERS FÈS
# ==============================================================================
class _LocalEmbeddingProvider:
    _model = None
    _disabled = False

    @classmethod
    def encode(cls, texts: List[str]) -> Optional[np.ndarray]:
        if cls._disabled or SentenceTransformer is None or not texts:
            return None
        if cls._model is None:
            try:
                model_name = os.getenv(
                    "EMBEDDING_MODEL",
                    "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
                )
                cls._model = SentenceTransformer(model_name)
            except Exception:
                cls._disabled = True
                return None
        try:
            return cls._model.encode(texts, normalize_embeddings=True)
        except Exception:
            return None


def normalize_text_ascii(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", (text or "").lower())
    return "".join(c for c in nfkd if not unicodedata.combining(c))


def detect_fes_district(address: str) -> str:
    raw = (address or "").strip()
    if not raw:
        return "Fès (Non précisé)"
    norm = normalize_text_ascii(raw)
    mapping = [
        (
            "Médina / Fès el-Bali",
            ["medina", "fes el-bali", "fes el bali", "batha", "talaa", "boujloud", "qarawiyyin"],
        ),
        (
            "Agdal / Ville Nouvelle",
            ["agdal", "ville nouvelle", "atlas", "hay atlas", "narjiss", "champ de course", "jnan sbil"],
        ),
        ("Saïss", ["saiss", "ain chqef", "sefrou", "mont fleuri"]),
        ("Zouagha / Ben Souda", ["zouagha", "ben souda", "bensouda", "ben debab", "merja"]),
        ("Jnane El Ouard", ["jnane el ouard", "dokkarat", "doukkarate", "ain kadouss"]),
        ("Hay Riad / Route de Meknès", ["hay riad", "meknes", "sidi brahim", "dar dbibagh"]),
    ]
    for label, kws in mapping:
        if any(k in norm for k in kws):
            return label
    return "Fès (Autre secteur)"


def haversine_meters(
    lat1: Optional[float], lon1: Optional[float], lat2: Optional[float], lon2: Optional[float]
) -> Optional[float]:
    if None in (lat1, lon1, lat2, lon2):
        return None
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a))), 1)


def parse_days_apart(iso_a: Optional[str], iso_b: Optional[str]) -> Optional[float]:
    if not iso_a or not iso_b:
        return None
    try:
        da = datetime.fromisoformat(iso_a.replace("Z", "+00:00"))
        db = datetime.fromisoformat(iso_b.replace("Z", "+00:00"))
        if da.tzinfo is None:
            da = da.replace(tzinfo=timezone.utc)
        if db.tzinfo is None:
            db = db.replace(tzinfo=timezone.utc)
        return round(abs((da - db).total_seconds()) / 86400.0, 1)
    except Exception:
        return None


def tokenize_multilingual(text: str) -> List[str]:
    return re.findall(r"[a-zA-ZÀ-ÿ\u0600-\u06FF]{2,}", (text or "").lower())


def content_keywords(text: str) -> set[str]:
    norm = normalize_text_ascii(text)
    tokens = re.findall(r"[a-z0-9]{3,}", norm)
    return {t for t in tokens if t not in STOPWORDS_FR}


def lexical_overlap_similarity(a: str, b: str) -> float:
    ka, kb = content_keywords(a), content_keywords(b)
    if not ka or not kb:
        return 0.0
    inter = len(ka & kb)
    union = len(ka | kb)
    jaccard = inter / max(1, union)
    overlap_min = inter / max(1, min(len(ka), len(kb)))
    return min(1.0, 0.55 * jaccard + 0.45 * overlap_min)


def cosine_sim_fallback(a: str, b: str) -> float:
    ta, tb = set(tokenize_multilingual(a)), set(tokenize_multilingual(b))
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / math.sqrt(len(ta) * len(tb))


def sanitize_summary_reason(
    raw_reason: Optional[str],
    req: ProposalEvaluationRequest,
    district: str,
    eligibility_status: str,
    final_score: float,
    evidence: List[EvidenceOut],
    similars: List[SimilarProposalOut],
) -> str:
    txt = (raw_reason or "").strip()
    lower = normalize_text_ascii(txt)
    if not txt or any(snippet in lower for snippet in FORBIDDEN_REASON_SNIPPETS):
        parts: List[str] = [f"Statut {eligibility_status} ({final_score}/100) sur {district}."]
        if req.estimatedCostMad is not None:
            parts.append(f"Budget déclaré : {int(req.estimatedCostMad):,} MAD.")
        if req.estimatedParticipants is not None:
            parts.append(f"Effectif : {req.estimatedParticipants} pers.")
        if evidence:
            parts.append(f"Référence RAG : {evidence[0].documentId}.")
        if similars:
            parts.append(
                f"Proximité détectée avec #{similars[0].id} ({int(similars[0].similarityScore * 100)}%)."
            )
        return " ".join(parts)
    return txt


# ==============================================================================
# 4. CLIENT LLM (GPT-OSS-120B VIA API COMPATIBLE OPENAI)
# ==============================================================================
class _GptOss120BClient:
    _client = None

    @classmethod
    def get_client(cls) -> Optional[Any]:
        api_key = (os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY") or "").strip()
        if not api_key or OpenAI is None:
            return None
        if cls._client is None:
            base_url = (os.getenv("LLM_BASE_URL") or "https://api.groq.com/openai/v1").strip()
            timeout = float(os.getenv("LLM_TIMEOUT_SECONDS", "12"))
            cls._client = OpenAI(api_key=api_key, base_url=base_url, timeout=timeout)
        return cls._client

    @classmethod
    def analyze_with_rag(
        cls,
        req: ProposalEvaluationRequest,
        retrieved_docs: List[EvidenceOut],
        rule_spam_conf: float,
    ) -> Optional[Dict[str, Any]]:
        client = cls.get_client()
        if client is None:
            return None

        model_name = (os.getenv("LLM_MODEL") or "openai/gpt-oss-120b").strip()
        docs_context = "\n".join(
            [
                f"- [{d.documentId}] ({d.date or d.effectiveDate}, {d.sourceAuthority}) {d.title} | {d.sectionRef}: {d.excerpt}"
                for d in retrieved_docs
            ]
        )

        system_prompt = (
            "Tu es l'auditeur IA officiel de la Commune de Fès (Smart City Mdinty). "
            "Tu évalues des propositions citoyennes en français, arabe ou darija marocaine. "
            "RÈGLES STRICTES :\n"
            "1. Ne cite QUE les documents fournis dans le contexte RAG (document_id exact).\n"
            "2. ÉCHELLE DE NOTATION OBLIGATOIRE : tous les scores (social_impact_score, relevance_score, "
            "feasibility_score, budget_coherence_score) DOIVENT être des entiers ou décimaux entre 0 et 100 "
            "en variant réellement selon la qualité, la clarté, l'impact local, le budget et la faisabilité "
            "propres à chaque proposition (évite les notes uniformes).\n"
            "3. DISTINCTION CONFORME vs PARTIEL :\n"
            "   - Mets compliance_status = 'CONFORME' et missing_information = [] si la proposition précise "
            "l'objectif, le quartier/lieu, un budget réaliste inférieur au plafond RAG et un public/effectif cohérent. "
            "Ne bloque PAS un bon projet citoyen pour des détails administratifs secondaires (ex: nom d'un prestataire).\n"
            "   - Mets compliance_status = 'PARTIEL' uniquement s'il manque une donnée essentielle (budget absent, "
            "lieu flou, absence de dispositif de sécurité pour un événement sportif, ou avis ADER requis en Médina).\n"
            "   - Mets compliance_status = 'NON_CONFORME' si le budget dépasse nettement le plafond ou viole une interdiction.\n"
            "4. detected_language doit être UNIQUEMENT l'une de ces trois valeurs exactes : 'fr', 'ar' ou 'darija'.\n"
            "5. Pour le spam : spam_confidence entre 0.0 et 1.0 (> 0.85 uniquement pour charabia/spam évident).\n"
            "6. Rédige un summary_reason concret, précis et propre à ce projet (sans recopier d'instructions).\n"
            "7. Réponds UNIQUEMENT avec un objet JSON valide."
        )

        user_prompt = f"""
Proposition citoyenne à auditer :
- Titre : {req.title}
- Description : {req.description}
- Thème déclaré : {req.theme}
- Adresse / Quartier : {req.address}
- Budget estimé déclaré (MAD) : {req.estimatedCostMad}
- Public cible déclaré : {req.targetAudience}
- Effectif participants déclaré : {req.estimatedParticipants}
- Besoins logistiques déclarés : {req.logisticsNeeds}
- Indice pré-filtre bruit déterministe : {rule_spam_conf}

Documents municipaux vérifiés (Contexte RAG) :
{docs_context}

Retourne strictement ce JSON (scores impérativement sur 100, adaptés au projet) :
{{
  "detected_language": "fr",
  "is_spam": false,
  "spam_confidence": 0.0,
  "spam_reason": null,
  "inferred_budget_mad": null,
  "inferred_participants": null,
  "target_audience": ["..."],
  "compliance_status": "CONFORME",
  "social_impact_score": 82,
  "relevance_score": 85,
  "feasibility_score": 80,
  "budget_coherence_score": 84,
  "strengths": ["..."],
  "risks": [],
  "missing_information": [],
  "cited_document_ids": ["FES-..."],
  "summary_reason": "Synthèse spécifique à l'impact, au lieu et au budget de cette proposition."
}}
"""
        try:
            resp = client.chat.completions.create(
                model=model_name,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                temperature=0.25,
                response_format={"type": "json_object"},
            )
            raw = resp.choices[0].message.content or "{}"
            data = json.loads(raw)

            for key in ("social_impact_score", "relevance_score", "feasibility_score", "budget_coherence_score"):
                if key in data and data[key] is not None:
                    val = float(data[key])
                    if 0.0 < val <= 20.0:
                        data[key] = round(val * 5.0, 1)

            raw_lang = str(data.get("detected_language", "")).lower().strip()
            if "ar" in raw_lang and "darija" not in raw_lang:
                data["detected_language"] = "ar"
            elif "darija" in raw_lang:
                data["detected_language"] = "darija"
            elif "fr" in raw_lang:
                data["detected_language"] = "fr"
            else:
                data["detected_language"] = None

            return data
        except Exception:
            return None


# ==============================================================================
# 5. ANTI-SPAM INTELLIGENT (DOUBLE GARDE-FOU + SEUIL DE CONFIANCE)
# ==============================================================================
def compute_deterministic_spam_confidence(title: str, description: str) -> Tuple[float, Optional[str]]:
    t = (title or "").strip()
    d = (description or "").strip()
    combined = f"{t} {d}".strip()

    if len(t) < 3 or len(d) < 8:
        return 0.96, "Titre ou description beaucoup trop court pour décrire une initiative citoyenne."

    if re.search(r"(.)\1{4,}", combined.lower()):
        return 0.94, "Répétition anormale de caractères détectée (saisie bruitée)."

    if re.search(r"(https?://|www\.|crypto|casino|crédit gratuit|bonus gratuit)", combined.lower()):
        return 0.92, "Contenu promotionnel ou lien externe non autorisé."

    words = tokenize_multilingual(combined)
    if len(words) < 3:
        return 0.90, "Nombre de mots significatifs insuffisant."

    latin_words = [w for w in words if re.fullmatch(r"[a-zà-ÿ]+", w)]
    if latin_words:
        gibberish_count = 0
        for w in latin_words:
            vowels = sum(1 for c in w if c in "aeiouyàâéèêëîïôùûü")
            unique_ratio = len(set(w)) / max(1, len(w))
            has_triple_consonant = bool(re.search(r"[^aeiouyàâéèêëîïôùûü]{4,}", w))
            if (
                (len(w) >= 5 and vowels == 0)
                or (len(w) >= 6 and unique_ratio < 0.42)
                or (len(w) >= 7 and has_triple_consonant)
            ):
                gibberish_count += 1
        gibberish_ratio = gibberish_count / len(latin_words)
        if gibberish_ratio >= 0.50:
            return 0.91, "Chaînes de caractères aléatoires / bruit clavier détectés dans le texte."
        if gibberish_ratio >= 0.25:
            return 0.62, "Présence de termes atypiques ou peu lisibles nécessitant une vérification."

    return 0.05, None


def detect_language(text: str) -> str:
    if re.search(r"[\u0600-\u06FF]", text):
        return "ar"
    darija_markers = [
        "dyl",
        "dyal",
        "chi",
        "bach",
        "mzyan",
        "hadi",
        "khass",
        "lghaba",
        "mdina",
        "lhay",
        "chabab",
        "ndemmo",
    ]
    lower = text.lower()
    if any(re.search(rf"\b{m}\b", lower) for m in darija_markers):
        return "darija"
    return "fr"


# ==============================================================================
# 6. RECHERCHE HYBRIDE (DENSE + BM25 + RRF + RERANKING)
# ==============================================================================
def hybrid_retrieve_verified_evidence(req: ProposalEvaluationRequest, top_k: int = 3) -> List[EvidenceOut]:
    query = f"{req.theme} {req.title}. {req.description} {req.address}".strip()
    doc_texts = [
        f"{d['category']} {d['title']} {' '.join(d['keywords'])} {d['content']}"
        for d in VERIFIED_KNOWLEDGE_BASE
    ]
    n_docs = len(VERIFIED_KNOWLEDGE_BASE)

    dense_scores = [0.0] * n_docs
    embeddings = _LocalEmbeddingProvider.encode([query] + doc_texts)
    if embeddings is not None:
        q_vec = embeddings[0]
        for i in range(n_docs):
            dense_scores[i] = float(np.dot(q_vec, embeddings[i + 1]))
    else:
        for i in range(n_docs):
            dense_scores[i] = cosine_sim_fallback(query, doc_texts[i])

    bm25_scores = [0.0] * n_docs
    tokenized_corpus = [tokenize_multilingual(t) for t in doc_texts]
    tokenized_query = tokenize_multilingual(query)
    if BM25Okapi is not None and tokenized_query:
        bm25 = BM25Okapi(tokenized_corpus)
        raw_bm25 = bm25.get_scores(tokenized_query)
        max_b = float(max(raw_bm25)) if len(raw_bm25) > 0 and max(raw_bm25) > 0 else 1.0
        bm25_scores = [float(s) / max_b for s in raw_bm25]
    else:
        for i in range(n_docs):
            bm25_scores[i] = cosine_sim_fallback(query, " ".join(VERIFIED_KNOWLEDGE_BASE[i]["keywords"]))

    dense_order = sorted(range(n_docs), key=lambda i: dense_scores[i], reverse=True)
    bm25_order = sorted(range(n_docs), key=lambda i: bm25_scores[i], reverse=True)
    dense_rank = {doc_idx: r + 1 for r, doc_idx in enumerate(dense_order)}
    bm25_rank = {doc_idx: r + 1 for r, doc_idx in enumerate(bm25_order)}

    rrf_k = 60.0
    reranked: List[Tuple[float, Dict[str, Any]]] = []
    theme_up = (req.theme or "").upper()
    query_lower = normalize_text_ascii(query)

    for i, doc in enumerate(VERIFIED_KNOWLEDGE_BASE):
        rrf = (1.0 / (rrf_k + dense_rank[i])) + (1.0 / (rrf_k + bm25_rank[i]))
        kw_hits = sum(1 for kw in doc["keywords"] if normalize_text_ascii(kw) in query_lower)
        theme_bonus = 0.18 if doc["category"] == theme_up else 0.0
        combined_sim = min(
            1.0,
            0.45 * dense_scores[i] + 0.25 * bm25_scores[i] + 8.0 * rrf + theme_bonus + 0.03 * kw_hits,
        )
        reranked.append((combined_sim, doc))

    reranked.sort(key=lambda x: x[0], reverse=True)

    results: List[EvidenceOut] = []
    for sim, doc in reranked[:top_k]:
        results.append(
            EvidenceOut(
                documentId=doc["document_id"],
                title=doc["title"],
                excerpt=doc["content"],
                isVerified=doc["is_verified"],
                similarity=round(sim, 3),
                sourceAuthority=doc["source_authority"],
                date=doc["effective_date"],
                effectiveDate=doc["effective_date"],
                version=doc["version"],
                sectionRef=doc["section_ref"],
            )
        )
    return results


# ==============================================================================
# 7. DÉTECTION DE DOUBLONS 4D (SÉMANTIQUE + LEXICALE + GÉO + THÈME + DATE)
# ==============================================================================
def detect_duplicates_4d(req: ProposalEvaluationRequest, threshold: float = 0.50) -> List[SimilarProposalOut]:
    candidates = [p for p in req.existingProposals if p.id != req.id]
    if not candidates:
        return []

    query = f"{req.title}. {req.description}"
    cand_texts = [f"{c.title}. {c.description}" for c in candidates]
    embeddings = _LocalEmbeddingProvider.encode([query] + cand_texts)

    similars: List[SimilarProposalOut] = []
    for idx, cand in enumerate(candidates):
        lex_sim = lexical_overlap_similarity(query, cand_texts[idx])
        if embeddings is not None:
            emb_sim = max(0.0, float(np.dot(embeddings[0], embeddings[idx + 1])))
            sem_sim = max(emb_sim, 0.75 * emb_sim + 0.25 * lex_sim)
        else:
            emb_sim = cosine_sim_fallback(query, cand_texts[idx])
            sem_sim = max(emb_sim, lex_sim)

        dist = haversine_meters(req.latitude, req.longitude, cand.latitude, cand.longitude)
        if dist is None:
            geo_score = 0.6 if detect_fes_district(req.address) == detect_fes_district(cand.address or "") else 0.15
        elif dist <= 250:
            geo_score = 1.0
        elif dist <= 1000:
            geo_score = 0.65
        elif dist <= 3000:
            geo_score = 0.25
        else:
            geo_score = 0.0

        same_theme = (req.theme or "").upper() == (cand.theme or "").upper()
        theme_score = 1.0 if same_theme else 0.0

        days_apart = parse_days_apart(req.createdAt, cand.createdAt)
        if days_apart is None:
            time_score = 0.5
        elif days_apart <= 14:
            time_score = 1.0
        elif days_apart <= 60:
            time_score = 0.6
        else:
            time_score = 0.1

        composite = (
            0.52 * sem_sim
            + 0.20 * geo_score
            + 0.18 * theme_score
            + 0.10 * time_score
        )

        if sem_sim >= 0.44 and composite >= threshold:
            similars.append(
                SimilarProposalOut(
                    id=cand.id,
                    title=cand.title,
                    similarityScore=round(min(1.0, composite), 3),
                    semanticSimilarity=round(min(1.0, sem_sim), 3),
                    distanceMeters=dist,
                    sameTheme=same_theme,
                    daysApart=days_apart,
                )
            )

    similars.sort(key=lambda x: x.similarityScore, reverse=True)
    return similars[:3]


# ==============================================================================
# 8. NORMALISATION ÉQUITABLE DES VOTES PAR QUARTIER & FÊTES NATIONALES
# ==============================================================================
def compute_district_vote_medians(all_items: List[Tuple[str, int]]) -> Dict[str, float]:
    by_district: Dict[str, List[int]] = {}
    for addr, v in all_items:
        d = detect_fes_district(addr)
        by_district.setdefault(d, []).append(max(0, v))
    return {d: max(1.0, float(median(vals))) for d, vals in by_district.items() if vals}


def normalize_citizen_votes(votes: int, district: str, district_medians: Dict[str, float]) -> float:
    v = max(0, votes)
    if v == 0:
        return 25.0
    med = district_medians.get(district, 1.0)
    relative_ratio = v / max(1.0, med)
    score = 35.0 + 35.0 * min(1.8, math.log1p(relative_ratio) / math.log1p(1.5))
    return round(max(0.0, min(100.0, score)), 1)


def match_national_holiday(
    req: ProposalEvaluationRequest,
    custom_holidays: Optional[List[HolidayConfigInput]] = None,
) -> Tuple[Optional[str], Optional[str]]:
    if custom_holidays:
        if req.targetHolidayId:
            for h in custom_holidays:
                if h.holiday_id == req.targetHolidayId:
                    return h.holiday_id, h.name
        text_norm = normalize_text_ascii(f"{req.title} {req.description}")
        for h in custom_holidays:
            h_norm = normalize_text_ascii(h.name)
            if h_norm and h_norm in text_norm:
                return h.holiday_id, h.name
        return None, None

    if req.targetHolidayId:
        for h in NATIONAL_HOLIDAYS:
            if h["id"] == req.targetHolidayId:
                return h["id"], h["name"]

    text_norm = normalize_text_ascii(f"{req.title} {req.description}")
    best_h, best_hits = None, 0
    for h in NATIONAL_HOLIDAYS:
        hits = sum(1 for kw in h["keywords"] if normalize_text_ascii(kw) in text_norm)
        if hits > best_hits:
            best_hits, best_h = hits, h
    if best_h and best_hits > 0:
        return best_h["id"], best_h["name"]

    return None, None


# ==============================================================================
# 9. ORCHESTRATION DE L'ÉVALUATION (SÉPARATION CONFORMITÉ VS SCORE ÉQUITABLE)
# ==============================================================================
def _compute_deterministic_criteria(
    req: ProposalEvaluationRequest,
    effective_budget: Optional[float],
    participants: Optional[int],
    max_allowed_budget: float,
    evidence: List[EvidenceOut],
    similars: List[SimilarProposalOut],
    holiday_name: Optional[str],
    compliance_issues: List[str],
    missing_info: List[str],
    norm_votes: float,
) -> Tuple[float, float, float, float]:
    top_sim = evidence[0].similarity if evidence else 0.45
    desc_len = len((req.description or "").strip())
    logistics_count = len(req.logisticsNeeds or [])

    relevance = (
        48.0
        + min(30.0, top_sim * 32.0)
        + (12.0 if holiday_name else 0.0)
        + min(6.0, logistics_count * 1.5)
    )

    social_impact = (
        46.0
        + min(20.0, desc_len / 12.0)
        + (min(22.0, participants / 8.0) if participants else 4.0)
        + (5.0 if (req.targetAudience or "").strip() else 0.0)
    )

    feasibility = (
        86.0
        - min(24.0, len(missing_info) * 8.0)
        - min(26.0, len(compliance_issues) * 9.0)
        + min(8.0, logistics_count * 2.0)
    )

    if effective_budget is None or effective_budget <= 0:
        budget_score = 48.0
    elif effective_budget <= max_allowed_budget:
        ratio = effective_budget / max(1.0, max_allowed_budget)
        efficiency_bonus = 0.0
        if participants and participants > 0:
            cost_per_head = effective_budget / participants
            if cost_per_head <= 500:
                efficiency_bonus = 5.0
            elif cost_per_head <= 1500:
                efficiency_bonus = 2.0
            elif cost_per_head > 5000:
                efficiency_bonus = -5.0
        budget_score = 94.0 - ratio * 24.0 + efficiency_bonus
    else:
        over_ratio = (effective_budget / max(1.0, max_allowed_budget)) - 1.0
        budget_score = max(12.0, 52.0 - over_ratio * 38.0)

    if similars and similars[0].similarityScore >= 0.75:
        social_impact -= 5.0
        relevance -= 4.0

    return (
        round(max(0.0, min(100.0, social_impact)), 1),
        round(max(0.0, min(100.0, relevance)), 1),
        round(max(0.0, min(100.0, feasibility)), 1),
        round(max(0.0, min(100.0, budget_score)), 1),
    )


def evaluate_proposal(
    req: ProposalEvaluationRequest,
    district_medians: Optional[Dict[str, float]] = None,
) -> ProposalEvaluationResponse:
    district = detect_fes_district(req.address)
    if district_medians is None:
        all_pairs = [(req.address, req.votes)] + [(p.address or "", p.votes) for p in req.existingProposals]
        district_medians = compute_district_vote_medians(all_pairs)

    rule_spam_conf, rule_spam_reason = compute_deterministic_spam_confidence(req.title, req.description)
    lang = detect_language(f"{req.title} {req.description}")

    if rule_spam_conf >= 0.90:
        return ProposalEvaluationResponse(
            proposalId=req.id,
            routingQueue="SPAM",
            eligibilityStatus="SPAM",
            spamReason=rule_spam_reason,
            spamConfidence=round(rule_spam_conf, 3),
            detectedLanguage=lang,
            districtName=district,
            normalizedVotesScore=0.0,
            estimatedCostMad=req.estimatedCostMad,
            extractedData={},
            scores=CriteriaScoresOut(socialImpact=0, relevance=0, feasibility=0, budget=0, citizenSupport=0),
            finalScore=0.0,
            llmUsed=False,
            similarProposals=[],
            strengths=[],
            risks=[rule_spam_reason or "Contenu invalide"],
            missingInformation=["Description claire, cohérente et exploitable du projet citoyen"],
            evidence=[],
            ragReason=f"Rejeté vers Boîte Spam (confiance {int(rule_spam_conf * 100)}%) : {rule_spam_reason}",
            modelVersion=MODEL_VERSION,
        )

    evidence = hybrid_retrieve_verified_evidence(req, top_k=3)
    similars = detect_duplicates_4d(req)
    holiday_id, holiday_name = match_national_holiday(req)

    llm_out = _GptOss120BClient.analyze_with_rag(req, evidence, rule_spam_conf)
    llm_used = llm_out is not None
    llm_model_name = (os.getenv("LLM_MODEL") or "openai/gpt-oss-120b") if llm_used else None

    llm_spam_conf = float(llm_out.get("spam_confidence", 0.0)) if llm_used else 0.0
    combined_spam_conf = round(
        max(rule_spam_conf, 0.5 * rule_spam_conf + 0.5 * llm_spam_conf) if llm_used else rule_spam_conf,
        3,
    )
    spam_reason = (
        llm_out.get("spam_reason")
        if llm_used and llm_out.get("spam_reason")
        else rule_spam_reason
    )

    if combined_spam_conf >= SPAM_AUTO_REJECT_THRESHOLD:
        return ProposalEvaluationResponse(
            proposalId=req.id,
            routingQueue="SPAM",
            eligibilityStatus="SPAM",
            spamReason=spam_reason or "Contenu identifié comme non exploitable / spam.",
            spamConfidence=combined_spam_conf,
            detectedLanguage=(llm_out.get("detected_language") if llm_used else lang) or lang,
            districtName=district,
            normalizedVotesScore=0.0,
            estimatedCostMad=req.estimatedCostMad,
            extractedData={},
            scores=CriteriaScoresOut(socialImpact=0, relevance=0, feasibility=0, budget=0, citizenSupport=0),
            finalScore=0.0,
            llmUsed=llm_used,
            llmProvider=llm_model_name,
            similarProposals=similars,
            strengths=[],
            risks=[spam_reason or "Contenu rejeté"],
            missingInformation=["Description citoyenne valide"],
            evidence=evidence[:1],
            ragReason=f"Classé en Spam (confiance IA {int(combined_spam_conf * 100)}%) : {spam_reason}",
            modelVersion=MODEL_VERSION,
        )

    effective_budget = req.estimatedCostMad
    if effective_budget is None and llm_used and llm_out.get("inferred_budget_mad") is not None:
        effective_budget = float(llm_out["inferred_budget_mad"])
    if effective_budget is None:
        b_match = re.search(
            r"(\d[\d\s]{2,8})\s*(mad|dh|dhs|dirhams)",
            f"{req.title} {req.description}".lower(),
        )
        if b_match:
            effective_budget = float(re.sub(r"\s+", "", b_match.group(1)))

    participants = req.estimatedParticipants
    if participants is None and llm_used and llm_out.get("inferred_participants") is not None:
        participants = int(llm_out["inferred_participants"])
    if participants is None:
        p_match = re.search(
            r"(\d{2,5})\s*(jeunes|participants|personnes|enfants|étudiants|etudiants|citoyens)",
            f"{req.title} {req.description}".lower(),
        )
        if p_match:
            participants = int(p_match.group(1))

    if llm_used and llm_out.get("detected_language"):
        lang = str(llm_out["detected_language"])

    matched_doc = next(
        (d for d in VERIFIED_KNOWLEDGE_BASE if evidence and d["document_id"] == evidence[0].documentId),
        None,
    )
    max_allowed_budget = float(matched_doc["max_budget_mad"]) if matched_doc else 250000.0

    compliance_issues: List[str] = []
    missing_info: List[str] = []
    strengths: List[str] = []

    if combined_spam_conf >= SPAM_REVIEW_THRESHOLD:
        compliance_issues.append(
            f"Qualité rédactionnelle incertaine (indice doute {int(combined_spam_conf * 100)}%) : relecture humaine requise."
        )

    if effective_budget is not None and effective_budget > max_allowed_budget:
        doc_id = evidence[0].documentId if evidence else "FES-REG"
        compliance_issues.append(
            f"Budget demandé ({int(effective_budget):,} MAD) supérieur au plafond réglementaire ({int(max_allowed_budget):,} MAD) [{doc_id}]."
        )

    if "Médina" in district:
        compliance_issues.append("Zone Médina UNESCO : avis préalable obligatoire de l'ADER-Fès [FES-REG-2025-01].")

    if similars:
        top_s = similars[0]
        compliance_issues.append(
            f"Proximité détectée avec la proposition #{top_s.id} (« {top_s.title} », similarité 4D {int(top_s.similarityScore * 100)}%)."
        )

    if len((req.description or "").strip()) < 45:
        missing_info.append("Description opérationnelle insuffisante (étapes de mise en œuvre à détailler).")
    if effective_budget is None:
        missing_info.append("Budget prévisionnel en MAD non précisé.")
    if participants is None:
        missing_info.append("Effectif estimé des bénéficiaires non renseigné.")
    if district == "Fès (Non précisé)":
        missing_info.append("Quartier ou arrondissement précis à Fès manquant.")

    if llm_used:
        for s in llm_out.get("strengths", [])[:3]:
            if s and str(s) not in strengths:
                strengths.append(str(s))
        llm_status = str(llm_out.get("compliance_status", "")).upper().strip()
        if llm_status != "CONFORME":
            for r in llm_out.get("risks", [])[:3]:
                if r and str(r) not in compliance_issues:
                    compliance_issues.append(str(r))
            for m in llm_out.get("missing_information", [])[:3]:
                if m and str(m) not in missing_info:
                    missing_info.append(str(m))

    if holiday_name:
        strengths.append(f"Alignement avéré avec le calendrier civique : {holiday_name}.")
    if evidence:
        doc_date = evidence[0].date or evidence[0].effectiveDate
        strengths.append(f"Référentiel communal vérifié : {evidence[0].documentId} ({doc_date}).")
    if participants and participants >= 50:
        strengths.append(f"Portée collective significative ({participants} bénéficiaires estimés).")

    if effective_budget is not None and effective_budget > max_allowed_budget * 1.5:
        eligibility_status = "NON_CONFORME"
    elif compliance_issues or missing_info:
        eligibility_status = "PARTIEL"
    else:
        eligibility_status = "CONFORME"

    norm_votes = normalize_citizen_votes(req.votes, district, district_medians)

    det_impact, det_rel, det_feas, det_bud = _compute_deterministic_criteria(
        req=req,
        effective_budget=effective_budget,
        participants=participants,
        max_allowed_budget=max_allowed_budget,
        evidence=evidence,
        similars=similars,
        holiday_name=holiday_name,
        compliance_issues=compliance_issues,
        missing_info=missing_info,
        norm_votes=norm_votes,
    )

    if llm_used:
        llm_impact = float(llm_out.get("social_impact_score", det_impact))
        llm_rel = float(llm_out.get("relevance_score", det_rel))
        llm_feas = float(llm_out.get("feasibility_score", det_feas))
        llm_bud = float(llm_out.get("budget_coherence_score", det_bud))

        social_impact = 0.65 * llm_impact + 0.35 * det_impact
        relevance = 0.65 * llm_rel + 0.35 * det_rel
        feasibility = 0.60 * llm_feas + 0.40 * det_feas
        budget_score = 0.55 * llm_bud + 0.45 * det_bud
    else:
        social_impact, relevance, feasibility, budget_score = det_impact, det_rel, det_feas, det_bud

    scores = CriteriaScoresOut(
        socialImpact=round(max(0.0, min(100.0, social_impact)), 1),
        relevance=round(max(0.0, min(100.0, relevance)), 1),
        feasibility=round(max(0.0, min(100.0, feasibility)), 1),
        budget=round(max(0.0, min(100.0, budget_score)), 1),
        citizenSupport=norm_votes,
    )

    final_score = round(
        SCORING_WEIGHTS["social_impact"] * scores.socialImpact
        + SCORING_WEIGHTS["relevance"] * scores.relevance
        + SCORING_WEIGHTS["feasibility"] * scores.feasibility
        + SCORING_WEIGHTS["budget"] * scores.budget
        + SCORING_WEIGHTS["citizen_support"] * scores.citizenSupport,
        1,
    )

    if eligibility_status in ("PARTIEL", "NON_CONFORME") or final_score < 58.0:
        routing_queue = "NEEDS_REVIEW"
    else:
        routing_queue = "ELIGIBLE"

    if not strengths:
        strengths.append(f"Initiative citoyenne localisée sur le secteur {district}.")

    raw_reason = llm_out.get("summary_reason") if llm_used else None
    summary_reason = sanitize_summary_reason(
        raw_reason=raw_reason,
        req=req,
        district=district,
        eligibility_status=eligibility_status,
        final_score=final_score,
        evidence=evidence,
        similars=similars,
    )

    extracted = {
        "district": district,
        "targetAudience": (
            llm_out.get("target_audience")
            if llm_used and llm_out.get("target_audience")
            else ([req.targetAudience] if req.targetAudience else ["Citoyens de Fès"])
        ),
        "expectedParticipants": participants,
        "inferredBudgetMad": effective_budget,
        "logisticsNeeds": req.logisticsNeeds,
        "normalizedVotesScore": norm_votes,
    }

    return ProposalEvaluationResponse(
        proposalId=req.id,
        routingQueue=routing_queue,
        eligibilityStatus=eligibility_status,
        spamReason=None,
        spamConfidence=combined_spam_conf,
        detectedLanguage=lang,
        districtName=district,
        normalizedVotesScore=norm_votes,
        matchedHolidayId=holiday_id,
        matchedHolidayName=holiday_name,
        estimatedCostMad=effective_budget,
        extractedData=extracted,
        scores=scores,
        finalScore=final_score,
        llmUsed=llm_used,
        llmProvider=llm_model_name,
        similarProposals=similars,
        strengths=strengths[:4],
        risks=compliance_issues[:4],
        missingInformation=missing_info[:4],
        evidence=evidence,
        ragReason=summary_reason,
        modelVersion=MODEL_VERSION,
    )


def rank_proposals_batch(
    proposals: List[ProposalRankingInput],
    holidays: Optional[List[HolidayConfigInput]] = None,
) -> List[RankedProposalOutput]:
    district_medians = compute_district_vote_medians([(p.address, p.votes) for p in proposals])
    evaluated_rows: List[Tuple[ProposalRankingInput, ProposalEvaluationResponse]] = []

    for item in proposals:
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
                createdAt=other.created_at,
            )
            for other in proposals
            if other.proposal_id != item.proposal_id
        ]

        eval_req = ProposalEvaluationRequest(
            id=item.proposal_id,
            title=item.title,
            description=item.description,
            theme=item.theme,
            address=item.address,
            latitude=item.latitude,
            longitude=item.longitude,
            votes=item.votes,
            createdAt=item.created_at,
            targetHolidayId=item.target_holiday_id,
            estimatedCostMad=item.estimated_cost_mad,
            targetAudience=item.target_audience,
            estimatedParticipants=item.estimated_participants,
            logisticsNeeds=item.logistics_needs,
            existingProposals=others,
        )

        res = evaluate_proposal(eval_req, district_medians=district_medians)
        if holidays:
            h_id, h_name = match_national_holiday(eval_req, custom_holidays=holidays)
            res.matchedHolidayId = h_id
            res.matchedHolidayName = h_name

        evaluated_rows.append((item, res))

    queue_order = {"ELIGIBLE": 0, "NEEDS_REVIEW": 1, "SPAM": 2}
    evaluated_rows.sort(
        key=lambda pair: (
            queue_order.get(pair[1].routingQueue, 1),
            -pair[1].finalScore,
            -pair[1].normalizedVotesScore,
        )
    )

    ranked_list: List[RankedProposalOutput] = []
    for idx, (item, res) in enumerate(evaluated_rows, start=1):
        ranked_list.append(
            RankedProposalOutput(
                proposal_id=item.proposal_id,
                rank=idx,
                rag_score=res.finalScore,
                matched_holiday_id=res.matched_holiday_id,
                matched_holiday_name=res.matched_holiday_name,
                compliance_status=res.eligibilityStatus,
                rag_reason=res.ragReason,
                criteria_breakdown={
                    "social_impact": res.scores.socialImpact,
                    "relevance": res.scores.relevance,
                    "feasibility": res.scores.feasibility,
                    "budget": res.scores.budget,
                    "citizen_support": res.scores.citizenSupport,
                    "normalized_votes": res.normalizedVotesScore,
                    "district": res.districtName,
                    "spam_confidence": res.spamConfidence,
                    "routing_queue": res.routingQueue,
                    "llm_used": res.llmUsed,
                },
            )
        )

    return ranked_list