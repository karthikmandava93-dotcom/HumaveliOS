"""Read-only operations metrics. No confidential text, inferred savings or automated mutations."""
from datetime import datetime,timedelta
from collections import Counter
from fastapi import APIRouter,Depends,Query,Request,Response
from sqlalchemy import func,or_
from sqlalchemy.orm import Session
from database import engine
from database import get_db
from hr_operations_router import principal,scope as help_scope,SLA_HOURS,TERMINAL as HELP_TERMINAL
from hr_documents_router import scoped as doc_scope
from hr_work_router import scope as work_scope,TERMINAL as WORK_TERMINAL,DONE
from hr_offboarding_router import REQUIRED_DOCS,CHECKLIST
from models import Employee,HROperationRequest as H,HROperationEvent as HE,HRDocument as D,HRWorkItem as W,HRWorkEvent as WE,HRWorkDependency as WD,HROffboardingCase as O,HROffboardingClearance as C,HROffboardingDocument as OD

router=APIRouter(prefix="/hr-operations-intelligence",tags=["Operations Intelligence"])

def rate(n,d):
    return round(100*n/d,1) if d else None

def duration(values):
    return {"mean_hours":round(sum(values)/len(values),2) if values else None,"samples":len(values)}

def build(db,p,own,now,days):
    start=now-timedelta(days=days)
    # Use existing resource scopes. Offboarding analytics deliberately exclude assignment-only
    # case access: readiness and other departments' clearance data are HR/subject only.
    hq=help_scope(db,p,own)
    dq=doc_scope(db,p,own)
    wq=work_scope(db,p,own)
    oq=db.query(O)
    if p.role!="hr":oq=oq.filter(O.employee_id==own) if own else oq.filter(False)
    # Only select fields required for metrics; never load descriptions, letters, notes or evidence.
    hs=hq.with_entities(H.id,H.status,H.priority,H.created_at,H.assigned_to,H.employee_id).all()
    ds=dq.with_entities(D.id,D.status).all()
    ws=wq.with_entities(W.id,W.status,W.kind,W.due_at,W.created_at,W.owner_id,W.employee_id).all()
    os=oq.with_entities(O.id,O.status,O.last_day,O.employee_id).all()
    active_h=[h for h in hs if h.status not in HELP_TERMINAL]
    active_w=[w for w in ws if w.status not in WORK_TERMINAL]
    active_o=[o for o in os if o.status in ("Open","Review")]
    deadlines={h.id:h.created_at+timedelta(hours=SLA_HOURS[h.priority]) for h in hs}
    # First recorded resolution in the selected period, one sample per request.
    he=db.query(HE.request_id,func.min(HE.created_at).label("at")).filter(HE.request_id.in_(hq.with_entities(H.id).statement),HE.action=="TRANSITION",HE.status=="Resolved",HE.previous_status!="Resolved",HE.created_at<=now).group_by(HE.request_id).all()
    h_by_id={h.id:h for h in hs}
    resolved=[(id,at) for id,at in he if start<=at and h_by_id[id].created_at<=at]
    compliant=sum(at<=deadlines[id] for id,at in resolved)
    # Final approval/rejection only: latest matching event for a terminal decision.
    decisions=db.query(WE.item_id,func.max(WE.created_at).label("at")).join(W,W.id==WE.item_id).filter(WE.item_id.in_(wq.with_entities(W.id).statement),W.kind=="Approval",WE.version==W.version,or_((W.status=="Approved") & (WE.action=="APPROVE"),(W.status=="Rejected") & (WE.action=="REJECT")),WE.created_at<=now).group_by(WE.item_id).all()
    w_by_id={w.id:w for w in ws}
    samples=[(at-w_by_id[id].created_at).total_seconds()/3600 for id,at in decisions if start<=at and w_by_id[id].created_at<=at]
    # Use prerequisite state only; never expose prerequisite identities or text.
    blocked_ids={id for id, in db.query(WD.item_id).join(W,W.id==WD.prerequisite_id).filter(WD.item_id.in_(wq.with_entities(W.id).statement),~W.status.in_(DONE)).distinct().all()}
    # Batch readiness calculation without loading confidential exit feedback or documents.
    clear=db.query(C.case_id,C.category,C.status).filter(C.case_id.in_(oq.with_entities(O.id).statement)).all()
    linked=db.query(OD.case_id,D.title).join(D,D.id==OD.document_id).join(O,O.id==OD.case_id).filter(OD.case_id.in_(oq.with_entities(O.id).statement),D.employee_id==O.employee_id,D.status=="Issued",D.version==OD.document_version,D.title.in_(REQUIRED_DOCS)).all()
    checklist={}; letters={}
    for c in clear:checklist.setdefault(c.case_id,{})[c.category]=c.status
    for id,title in linked:letters.setdefault(id,set()).add(title)
    def ready(o):
        c=checklist.get(o.id,{})
        return set(c)==set(CHECKLIST) and all(v in ("Confirmed","Not Applicable") for v in c.values()) and REQUIRED_DOCS<=letters.get(o.id,set())
    # Aggregate only. Department and owner workloads are HR-only; current assignments, not effort estimates.
    departments=[];owners=[]
    if p.role=="hr":
        emp_ids={x.employee_id for x in active_h+active_w+active_o}
        dep=dict(db.query(Employee.id,Employee.department).filter(Employee.id.in_(emp_ids)).all()) if emp_ids else {}
        counts={}
        for key,items in (("helpdesk",active_h),("work",active_w),("offboarding",active_o)):
            for x in items:
                group=counts.setdefault(dep.get(x.employee_id) or "Unspecified",{"helpdesk":0,"work":0,"offboarding":0})
                group[key]+=1
        departments=[{"department":k,**v} for k,v in sorted(counts.items())]
        assigned=Counter(x.assigned_to for x in active_h if x.assigned_to is not None)
        assigned.update(x.owner_id for x in active_w)
        owners=[{"owner_id":id,"open_items":n} for id,n in sorted(assigned.items(),key=lambda x:(-x[1],x[0]))]
    helpdesk={"total":len(hs),"active":len(active_h),"overdue":sum(deadlines[h.id]<=now for h in active_h),"due_soon":sum(now<deadlines[h.id]<=now+timedelta(hours=12) for h in active_h),"unassigned":sum(h.assigned_to is None for h in active_h),"first_resolutions":len(resolved),"within_sla":compliant,"sla_percent":rate(compliant,len(resolved)),"resolution":duration([(at-h_by_id[id].created_at).total_seconds()/3600 for id,at in resolved])}
    work={"total":len(ws),"active":len(active_w),"overdue":sum(w.due_at<=now for w in active_w),"due_soon":sum(now<w.due_at<=now+timedelta(days=1) for w in active_w),"blocked":sum(w.id in blocked_ids for w in active_w),"pending_approvals":sum(w.kind=="Approval" for w in active_w),"approval_turnaround":duration(samples)}
    offboarding={"total":len(os),"active":len(active_o),"ready":sum(ready(o) for o in active_o),"not_ready":sum(not ready(o) for o in active_o),"last_day_reached_not_ready":sum(o.last_day.date()<=now.date() and not ready(o) for o in active_o),"awaiting_review":sum(o.status=="Review" for o in active_o)}
    docs={"visible":len(ds),"issued":sum(d.status=="Issued" for d in ds),"drafts":sum(d.status=="Draft" for d in ds) if p.role=="hr" else None,"revoked":sum(d.status=="Revoked" for d in ds) if p.role=="hr" else None}
    rules=[("Helpdesk",helpdesk["overdue"],"Active requests at or past configured SLA deadline","Review overdue queue and confirm owners"),("Helpdesk",helpdesk["unassigned"],"Active requests without assigned account","Assign accountable HR owners"),("Approvals & Tasks",work["blocked"],"Active work with incomplete prerequisite","Review prerequisite status before advancing work"),("Approvals & Tasks",work["overdue"],"Active work at or past recorded deadline","Review overdue work with assigned owners"),("Offboarding",offboarding["last_day_reached_not_ready"],"Active cases at or after last working day without complete clearance and issued letters","Review outstanding clearance and letter requirements")]
    return {"as_of":now.isoformat()+"Z","period_days":days,"scope":"organization" if p.role=="hr" else "authorized_records","helpdesk":helpdesk,"documents":docs,"work":work,"offboarding":offboarding,"departments":departments,"owners":owners,"recommendations":[{"module":m,"count":n,"evidence":e,"recommendation":a,"classification":"rule_based_recommendation"} for m,n,e,a in rules if n],"limitations":["Current inventory counts are not period totals. Event period endpoints are inclusive in UTC. Period applies to recorded first resolutions and final approval/rejection durations only.","SLA compliance measures first recorded resolution against creation-based calendar-hour SLA, not reopened cycles. Zero samples produce null.","Approval turnaround measures creation to recorded final approval or rejection, not individual review steps or working hours.","Offboarding readiness uses current clearance and issued-document status; it does not verify external payments or access changes.","Counts are per record; categories can overlap. Workloads count records, not hours or productivity. No savings or ROI estimated.","Non-HR offboarding analytics are own employee record only; assignment-only clearance cases are excluded."]}
@router.get("")
def intelligence(request:Request,response:Response,days:int=Query(30,ge=7,le=90),db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="private, no-store"
    # Dedicated transaction: authorization and all aggregate reads share one snapshot.
    # Do not change isolation on the request session after it has started a transaction.
    if engine.dialect.name=="postgresql":
        with engine.connect().execution_options(isolation_level="REPEATABLE READ") as connection:
            with Session(bind=connection,autoflush=False) as snapshot:
                p,own=principal(request,snapshot)
                return build(snapshot,p,own,datetime.utcnow(),days)
    p,own=principal(request,db)
    return build(db,p,own,datetime.utcnow(),days)
