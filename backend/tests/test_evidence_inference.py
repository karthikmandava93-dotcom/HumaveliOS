"""Offline provider contract and deterministic quarter synthesis tests."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))


def test_provider_contract():
    from evidence_inference import EvidenceFeature, select_evidence
    import pytest
    features=(EvidenceFeature("observed",False),EvidenceFeature("blocked",True),EvidenceFeature("target_changed",True))
    class Provider:
        def __init__(self,result):self.result=result;self.calls=[]
        def select(self,request):
            self.calls.append(request)
            if isinstance(self.result,Exception):raise self.result
            return self.result
    p=Provider({"selected_aliases":["E3","E1","E2"]})
    assert select_evidence("review_evidence",features,provider=p).indices==(1,2,0)
    assert not p.calls
    assert select_evidence("review_evidence",features,provider=p,approved=1).mode=="rules_v2"
    assert not p.calls
    selected=select_evidence("review_evidence",features,provider=p,approved=True)
    assert selected.indices==(0,1,2) and selected.mode=="model_assisted_v1"
    assert p.calls==[{"schema_version":1,"purpose":"review_evidence","items":[
        {"alias":"E1","signal":"blocked","needs_review":True},
        {"alias":"E2","signal":"target_changed","needs_review":True},
        {"alias":"E3","signal":"observed","needs_review":False}]}]
    for output in ({"selected_aliases":["E1","E2"]},{"selected_aliases":["E99"]},{"selected_aliases":["E1","E1"]},
                   {"selected_aliases":["E1"],"rating":"5"},{"selected_aliases":[1]},
                   {"selected_aliases":[]},None,"E1",
                   {"selected_aliases":["E1"]*11},RuntimeError("Do not log confidential text")):
        rejected=select_evidence("review_evidence",features,provider=Provider(output),approved=True)
        assert rejected.mode=="rules_v2" and rejected.indices==(1,2,0)
    assert select_evidence("payroll_audit",(),provider=p,approved=True).reason=="no_evidence"
    assert len(p.calls)==1
    with pytest.raises(ValueError):select_evidence("arbitrary_sql",features,provider=p,approved=True)
    with pytest.raises(ValueError):select_evidence("okr_health",(EvidenceFeature("confidential prompt",True),),provider=p,approved=True)
    assert len(p.calls)==1


def test_review_synthesis_keeps_sources_and_privacy():
    from review_synthesis import review_synthesis
    def row(source,key,official,target,reported=None,confidence="On track",blocker=None):
        return {"source":source,"key_result_id":key,"date":"2027-01-01","official_actual":official,"target":target,
                "reported_actual":official if reported is None else reported,"confidence":confidence,"blocker":blocker,
                "note":"CONFIDENTIAL_NOTE"}
    snapshot={"period_start":"2026-10-01","period_end":"2026-12-31","check_ins_total":6,"check_ins_truncated":False,
              "check_ins":[row("check-in:6",1,6,10,8,"Blocked","SECRET_BLOCKER"),row("check-in:5",2,5,20),
                           row("check-in:4",3,6,10),row("check-in:3",1,2,10),row("check-in:2",2,4,10),row("check-in:1",3,8,10)],
              "assigned_reviewers":2,"submitted_feedback":[{"source":"feedback:1","relationship":"Peer","strengths":"SECRET_STRENGTH",
                    "growth":"SECRET_GROWTH","evidence":"SECRET_EVIDENCE"}]}
    result=review_synthesis(snapshot);s=result["text"]
    assert result["mode"]=="rules_v2" and result["inference_reason"]=="provider_not_enabled"
    assert result["selected_key_result_groups"]==3
    assert "1 increases, 1 decreases, 0 unchanged, 1 target changes" in s
    assert "same target; change +4" in s and "same target; change -2" in s
    assert "no like-for-like percentage trend asserted" in s
    assert "reported/official discrepancies" in s and "blocker observations" in s
    for i in range(1,7):assert f"[check-in:{i}]" in s
    assert "[feedback:1]" in s
    assert "1 of 2 assigned" in s and "Human review required" in s
    for secret in ("SECRET_STRENGTH","SECRET_GROWTH","SECRET_EVIDENCE","CONFIDENTIAL_NOTE","SECRET_BLOCKER"):assert secret not in s
    empty=review_synthesis({**snapshot,"check_ins":[],"check_ins_total":0,"submitted_feedback":[]})
    assert empty["inference_reason"]=="no_evidence" and "No OKR" in empty["text"]
    truncated=review_synthesis({**snapshot,"check_ins_truncated":True,"check_ins_total":105})
    assert "only the newest 100" in truncated["text"]


def test_aggregate_attention_provider_cannot_modify_counts_or_omit_categories():
    import pytest
    from evidence_attention import attention_summary
    class SyntheticProvider:
        def __init__(self, output): self.output=output; self.calls=[]
        def select(self, request): self.calls.append(request); return self.output
    counts={"reconciliation":19,"blocked":43,"missing":2}
    provider=SyntheticProvider({"selected_aliases":["E3","E1","E2"]})
    before=attention_summary("payroll_audit",counts,provider=provider)
    assert not before["ai_enabled"] and not provider.calls
    result=attention_summary("payroll_audit",counts,provider=provider,approved=True)
    assert result["ai_enabled"] and [r["count"] for r in result["items"]]==[2,19,43]
    assert provider.calls==[{"schema_version":1,"purpose":"payroll_audit","items":[
        {"alias":"E1","signal":"reconciliation","needs_review":True},
        {"alias":"E2","signal":"blocked","needs_review":True},
        {"alias":"E3","signal":"missing","needs_review":True}]}]
    for bad in ({"selected_aliases":["E1"]},{"selected_aliases":["E1","E2","E3"],"counts":[0]},
                {"selected_aliases":["E1","E2","E"+("9"*1000)]}):
        assert attention_summary("payroll_audit",counts,provider=SyntheticProvider(bad),approved=True)["items"]==before["items"]
    okr=SyntheticProvider({"selected_aliases":["E2","E1"]})
    result=attention_summary("okr_health",{"reported_gap":10,"target_changed":4},provider=okr,approved=True)
    assert result["scope"]=="visible_page" and result["unit"]=="key_results"
    assert [r["count"] for r in result["items"]]==[4,10]
    assert "10" not in str(okr.calls) and "4" not in str(okr.calls)
    with pytest.raises(ValueError):attention_summary("okr_health",{"confidential_note":1})
    with pytest.raises(ValueError):attention_summary("payroll_audit",{"blocked":True})
