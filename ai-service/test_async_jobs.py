import time
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_async_evaluate_batch_flow():
    payload = {
        "proposals": [
            {
                "proposal_id": 101,
                "title": "Atelier initiation astronomie pour collégiens à Fès",
                "description": "Organisation de 4 soirées d'observation du ciel et ateliers scientifiques pour 90 élèves à Agdal.",
                "theme": "YOUTH_EDUCATION",
                "address": "Agdal, Fès",
                "votes": 3,
                "estimated_cost_mad": 45000,
                "estimated_participants": 90,
            }
        ]
    }

    resp = client.post("/api/v1/jobs/evaluate-proposals", json=payload)
    assert resp.status_code == 202, resp.text
    job = resp.json()
    job_id = job["job_id"]
    print(f"Job soumis : {job_id} | Mode : {job['mode']} | Statut : {job['status']}")

    final_data = None
    for _ in range(50):
        st = client.get(f"/api/v1/jobs/{job_id}")
        assert st.status_code == 200
        body = st.json()
        if body["status"] in ("COMPLETED", "FAILED"):
            final_data = body
            break
        time.sleep(0.1)

    assert final_data is not None, "Timeout en attente du job"
    assert final_data["status"] == "COMPLETED", final_data
    evaluated = final_data["result"]["evaluated_proposals"]
    assert len(evaluated) == 1
    item = evaluated[0]
    print(f"Résultat : File={item['routing_queue']} | Conformité={item['eligibility_status']} | Score={item['final_score']}")


if __name__ == "__main__":
    test_async_evaluate_batch_flow()
    print("PALIER 2 VALIDÉ AVEC SUCCÈS !")