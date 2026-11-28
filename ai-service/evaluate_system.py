from proposal_engine import (
    ExistingProposalItem,
    ProposalEvaluationRequest,
    compute_district_vote_medians,
    evaluate_proposal,
)

BENCHMARK_DATASET = [
    {
        "expected_queue": "ELIGIBLE",
        "expected_doc": "FES-ENV-2025-03",
        "expected_lang": "fr",
        "req": ProposalEvaluationRequest(
            id=1,
            title="Plantation de 250 oliviers et caroubiers au Parc Agdal",
            description=(
                "Campagne citoyenne de plantation d'essences résistantes à la sécheresse avec 120 jeunes "
                "bénévoles pour la Fête du Trône et plan d'arrosage goutte-à-goutte validé avec Nadafa."
            ),
            theme="ECOLOGY",
            address="Parc Agdal, Fès",
            latitude=34.0215,
            longitude=-4.9912,
            votes=4,
            estimatedCostMad=85000,
            targetAudience="Jeunes et riverains",
            estimatedParticipants=120,
        ),
    },
    {
        "expected_queue": "SPAM",
        "expected_doc": None,
        "expected_lang": "fr",
        "req": ProposalEvaluationRequest(
            id=2,
            title="hrehhhreh",
            description="dsggggggggg behe",
            theme="SOLIDARITE",
            address="Hay Zaza, Fès",
            votes=1,
            estimatedCostMad=667755,
        ),
    },
    {
        "expected_queue": "NEEDS_REVIEW",
        "expected_doc": "FES-SPT-2025-02",
        "expected_lang": "darija",
        "req": ProposalEvaluationRequest(
            id=3,
            title="Tournoi sportif dyl massira l chabab fès",
            description="Ndemmo tournoi dyl foot l 120 chabab dyl lhay bach n7taflo b dikra l massira l khadra m3a is3afat awaliya.",
            theme="SPORT",
            address="Hay Doukkarate, Fès",
            votes=1,
            estimatedCostMad=65000,
        ),
    },
    {
        "expected_queue": "NEEDS_REVIEW",
        "expected_doc": "FES-REG-2025-01",
        "expected_lang": "fr",
        "req": ProposalEvaluationRequest(
            id=4,
            title="Installation scène géante Place Boujloud",
            description="Installation d'une scène métallique permanente sur la place historique de la Médina avec sonorisation forte.",
            theme="INFRASTRUCTURE",
            address="Place Boujloud, Médina, Fès",
            latitude=34.0608,
            longitude=-4.9836,
            votes=15,
            estimatedCostMad=420000,
            estimatedParticipants=300,
        ),
    },
    {
        "expected_queue": "ELIGIBLE",
        "expected_doc": "FES-CUL-2025-04",
        "expected_lang": "ar",
        "req": ProposalEvaluationRequest(
            id=5,
            title="مهرجان ثقافي للشباب بمناسبة ذكرى المسيرة الخضراء",
            description="تنظيم أمسيات ثقافية وفنية لفائدة 200 شاب وشابة بدار الشباب سايس بفاس مع تأطير تربوي كامل.",
            theme="CULTURE",
            address="Saïss, Fès",
            votes=2,
            estimatedCostMad=70000,
            estimatedParticipants=200,
        ),
    },
]


def run_benchmark() -> None:
    medians = compute_district_vote_medians([(item["req"].address, item["req"].votes) for item in BENCHMARK_DATASET])
    existing = [
        ExistingProposalItem(
            id=item["req"].id,
            title=item["req"].title,
            description=item["req"].description,
            theme=item["req"].theme,
            address=item["req"].address,
            latitude=item["req"].latitude,
            longitude=item["req"].longitude,
            votes=item["req"].votes,
        )
        for item in BENCHMARK_DATASET
    ]

    correct_routing = 0
    spam_fp = 0
    rag_hits = 0
    rag_total = 0

    print("=== BENCHMARK PALIER 1 — MDINTY HYBRID RAG + GPT-OSS-120B ===\n")
    for item in BENCHMARK_DATASET:
        req: ProposalEvaluationRequest = item["req"]
        req.existingProposals = [e for e in existing if e.id != req.id]
        res = evaluate_proposal(req, district_medians=medians)

        ok_queue = res.routingQueue == item["expected_queue"]
        if ok_queue:
            correct_routing += 1
        if item["expected_queue"] != "SPAM" and res.routingQueue == "SPAM":
            spam_fp += 1

        if item["expected_doc"]:
            rag_total += 1
            retrieved_ids = [ev.documentId for ev in res.evidence]
            if item["expected_doc"] in retrieved_ids:
                rag_hits += 1

        print(
            f"[#{req.id}] {req.title[:42]:<42} | File: {res.routingQueue:<12} (attendu: {item['expected_queue']:<12}) "
            f"| Conformité: {res.eligibilityStatus:<12} | Score: {res.finalScore:>5} | Lang: {res.detectedLanguage:<6} "
            f"| LLM: {res.llmUsed}"
        )
        if res.risks:
            print(f"      Risques: {res.risks}")
        if res.missingInformation:
            print(f"      Manquants: {res.missingInformation}")

    print("\n--- MÉTRIQUES QUALITÉ ---")
    print(f"Précision routage (3 files) : {correct_routing}/{len(BENCHMARK_DATASET)} ({correct_routing / len(BENCHMARK_DATASET) * 100:.1f}%)")
    print(f"Faux positifs Spam          : {spam_fp}")
    print(f"RAG Recall@3 (docs Fès)     : {rag_hits}/{rag_total} ({rag_hits / max(1, rag_total) * 100:.1f}%)")


if __name__ == "__main__":
    run_benchmark()