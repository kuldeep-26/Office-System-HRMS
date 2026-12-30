import { useEffect, useState } from "react";
import { apiRequest } from "../../services/api";
import "../AttendanceReports/attendanceReports.css";

const base = "/leave-calendar";
const labels = {balance:"View balance",monthly:"Monthly credit",carry:"Carry forward",comp:"Compensatory leave",cash:"Record encashment"};
const empty = {name:"",holiday_date:"",kind:"company",branch_ids:[]};

function Balance({data}) {
  const [action,setAction] = useState("balance");
  const [result,setResult] = useState(null);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  async function run(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError(""); setResult(null);
    try {
      const r = await apiRequest(base+"/review",{method:"POST",body});
      const title = r.name+" · "+body.code+" · "+r.year;
      if (r.initialize) {
        if (!window.confirm(title+"\nInitialize this balance using the existing leave policy?")) return;
        await apiRequest("/leave-balances/initialize",{method:"POST",body:{
          employee_id:r.employee_id,leave_type_id:body.leave_type,year:r.year}});
      } else if (r.preview) {
        if (!window.confirm(title+"\n"+r.reason+"\n"+r.days+" days · Available "+r.available_balance+" → "+r.after+"\nPost to leave ledger?")) return;
        const posted = await apiRequest(base+"/review",{method:"POST",body:{...body,confirm:r.preview}});
        if (!posted.posted) throw new Error("Balance changed. Review again.");
      }
      if (r.initialize || r.preview) {
        setResult({...await apiRequest(base+"/review",{method:"POST",body:{code:body.code,leave_type:body.leave_type,action:"balance"}}),
          note:r.initialize?"Initialized. Review your requested action separately.":"Posted to leave history."});
      } else setResult(r);
    } catch(e) { setError(e.message); } finally { setBusy(false); }
  }
  return <section className="ar-panel">
    <h2>Leave balances · {data.today.slice(0,4)}</h2>
    <p>Use the employee code from Employees. Monthly credits catch up through the current month. Review last year’s balance before carrying it forward.</p>
    <form onSubmit={run} onChange={()=>{setResult(null);setError("");}}>
      <fieldset className="ar-tools" disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
        <label>Employee code<input required name="code" placeholder="EMP_001" maxLength={60}/></label>
        <label>Leave type<select name="leave_type" required><option value="">Choose type</option>{data.types.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label>Action<select name="action" value={action} onChange={e=>setAction(e.target.value)}>{Object.entries(labels).filter(([k])=>k!=="cash"||data.payroll).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        {action==="comp"&&<><label>Worked date<input type="date" name="day" max={data.today} required/></label><label>Credit<select name="days"><option value="0.5">Half day</option><option value="1">One day</option></select></label></>}
        {action==="cash"&&<><label>Days<input name="days" type="number" min=".01" max="365" step=".01" required/></label>
          <label>Daily rate<input name="rate" type="number" min=".01" step=".01" required/></label>
          <label>Payout reference<input name="reference" required minLength={3} maxLength={40} placeholder="REF-001"/></label></>}
        <button className="ar-main">{busy?"Checking…":action==="balance"?"View balance":"Preview"}</button>
      </fieldset>
    </form>
    {action==="cash"&&<p>Only record approved external payments. This debits leave and records the amount. It does not pay the employee or change payroll.</p>}
    {action==="comp"&&<p>Choose a completed holiday or weekly-off shift. Check for any existing overtime payment first.</p>}
    {error&&<div role="alert">{error}</div>}
    {result&&<><strong>{result.name} · {result.year}</strong>{result.note&&<div role="status">{result.note}</div>}
      <div className="ar-metrics">{Object.entries({available_balance:"Available",pending:"Pending",used:"Used incl. encashed",accrued:"Accrued",carry_forward:"Carried",adjusted:"Adjustments"}).map(([k,label])=><div key={k}><small>{label}</small><strong>{result[k]}</strong></div>)}</div></>}
  </section>;
}

export default function LeaveCalendar() {
  const [data,setData] = useState(null);
  const [draft,setDraft] = useState(empty);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  useEffect(()=>{
    const c=new AbortController();
    apiRequest(base,{signal:c.signal}).then(d=>{if(!c.signal.aborted)setData(d);}).catch(e=>{if(!c.signal.aborted)setError(e.message);});
    return ()=>c.abort();
  },[]);
  async function refresh(year, mutation) {
    setBusy(true); setError("");
    try {
      if(mutation) await mutation();
      setData(await apiRequest(base+"?year="+year));
      setDraft(empty);
    } catch(e){setError(e.message);} finally {setBusy(false);}
  }
  function save(e){
    e.preventDefault();
    const {name,holiday_date,kind,branch_ids}=draft;
    if(!window.confirm("Save "+name+" on "+holiday_date+"? Existing requests and saved payroll are unchanged."))return;
    refresh(holiday_date.slice(0,4),()=>apiRequest("/holidays/"+(draft.id||""),{method:draft.id?"PUT":"POST",body:{name,holiday_date,kind,branch_ids}}));
  }
  function toggle(h) {
    const status=h.status==="active"?"inactive":"active";
    if(window.confirm("Set "+h.name+" to "+status+"?"))refresh(data.year,()=>apiRequest("/holidays/"+h.id+"/status",{method:"PATCH",body:{status}}));
  }
  if(!data)return <div role={error?"alert":"status"}>{error||"Loading calendar…"}</div>;
  const active=data.holidays.filter(h=>h.status==="active");
  return <div className="ar-root">
    <div className="ar-line"><h1>Leave calendar</h1><div className="ar-tools">
      <button disabled={busy||data.year<=2000} onClick={()=>refresh(data.year-1)}>← Previous</button><strong>{data.year}</strong>
      <button disabled={busy||data.year>=2100} onClick={()=>refresh(data.year+1)}>Next →</button></div></div>
    <section className="ar-panel">
      <div className="ar-line"><strong>{active.length} active holidays · {active.filter(h=>h.kind==="regional").length} regional</strong><span>One entry per date</span></div>
      <form onSubmit={save}>
        <fieldset disabled={busy} className="ar-tools" style={{border:0,padding:0,margin:0,minWidth:0}}>
          <label>Holiday name<input required minLength={2} maxLength={100} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
          <label>Date<input type="date" min={data.year+"-01-01"} max={data.year+"-12-31"} required value={draft.holiday_date} onChange={e=>setDraft({...draft,holiday_date:e.target.value})}/></label>
          <label>Coverage<select value={draft.kind} onChange={e=>setDraft({...draft,kind:e.target.value,branch_ids:[]})}>
            <option value="company">Company</option><option value="national">National</option><option value="regional">Regional</option></select></label>
          {draft.kind==="regional"&&<div>{data.branches.filter(b=>b.active).map(b=><label key={b.id} className="ar-check"><input type="checkbox" checked={draft.branch_ids.includes(b.id)} onChange={e=>setDraft({...draft,branch_ids:e.target.checked?[...draft.branch_ids,b.id]:draft.branch_ids.filter(id=>id!==b.id)})}/>{b.name}</label>)}</div>}
          <button className="ar-main" disabled={draft.kind==="regional"&&!draft.branch_ids.length}>{draft.id?"Save changes":"Add holiday"}</button>
          {draft.id&&<button type="button" onClick={()=>setDraft(empty)}>Cancel</button>}
        </fieldset>
      </form>
      {error&&<div role="alert">{error}</div>}
      {!data.holidays.length?<p>No holidays entered for this year.</p>:<div className="ar-scroll"><table><thead><tr>{["Date","Holiday","Coverage","Status","Actions"].map(k=><th key={k}>{k}</th>)}</tr></thead>
      <tbody>{data.holidays.map(h=><tr key={h.id}><td>{h.holiday_date}</td><td>{h.name}</td>
        <td>{h.kind==="regional"?h.branch_ids.map(id=>data.branches.find(b=>b.id===id)?.name||"Unavailable branch").join(", "):h.kind}</td>
        <td>{h.status}</td><td><button disabled={busy} onClick={()=>setDraft(h)}>Edit</button>{" "}<button disabled={busy} onClick={()=>toggle(h)}>{h.status==="active"?"Disable":"Enable"}</button></td></tr>)}</tbody></table></div>}
    </section>
    <Balance data={data}/>
  </div>;
}
