import { useEffect, useState } from "react";
import { apiRequest } from "../../services/api";
import "./attendanceReports.css";

const base = "/attendance-reports";
const fmt = (n) => n == null ? "—" : Math.floor(n / 60) + "h " + (n % 60) + "m";
function describe(row) {
  return [row.status, row.holiday, row.late && row.late + "m late", row.early && row.early + "m early"].filter(Boolean).join(" · ");
}
function exportRows(rows) {
  const data = [["Work date","Employee code","Name","Shift","Status","Holiday","Sessions","Worked min","Planned min","Late min","Early min","Overtime min","First UTC","Last UTC"],
    ...rows.map(r => [r.date,r.code,r.name,r.shift,r.status,r.holiday,r.sessions,r.worked,r.scheduled,r.late,r.early,r.overtime,r.first,r.last])];
  const csv = data.map(line => line.map(v => {
    const text = String(v ?? "");
    return '"' + (/^\s*[=+@-]/.test(text) ? "'" : "") + text.replaceAll('"','""') + '"';
  }).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\ufeff",csv],{type:"text/csv;charset=utf-8"}));
  const a = document.createElement("a"); a.href=url; a.download="attendance-review.csv"; a.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}

function Payment({row, close}) {
  const [run,setRun] = useState("");
  const [rate,setRate] = useState("");
  const [tax,setTax] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function post(undo) {
    setBusy(true); setError("");
    try {
      const payroll = run.trim().toUpperCase();
      if (!/^PAY_[0-9]{3,19}$/.test(payroll)) throw new Error("Enter the payroll code, e.g. PAY_001.");
      if (undo) {
        if (!window.confirm("Remove the overtime entry from " + payroll + " for " + row.code + " on " + row.date + "?")) return;
        const r=await apiRequest(base+"/overtime/"+payroll+"/"+row.employee_id+"/"+row.date,{method:"DELETE"});
        close(r.message); return;
      }
      if (!tax || !rate || !row.overtime) throw new Error("Choose a tax flag and enter the hourly rate.");
      const body = {payroll,day:row.date,employee:row.employee_id,minutes:row.overtime,rate,taxable:tax==="yes"};
      const res=await apiRequest(base+"/overtime",{method:"POST",body});
      if (window.confirm(res.preview+"\n\nAdd this earning to draft payroll? Existing deductions stay unchanged.")) {
        const posted=await apiRequest(base+"/overtime",{method:"POST",body:{...body,confirm:res.preview}});
        close(posted.message);
      }
    } catch (err) {setError(err.message);}
    finally {setBusy(false);}
  }
  return <section className="ar-panel">
    <div className="ar-line"><strong>{row.code} · {row.date} · {fmt(row.overtime)} overtime</strong><button disabled={busy} onClick={()=>close("")}>Close</button></div>
    <p>Use a calculated draft. The rate is in the employee’s payroll currency. The tax flag records your selection without recalculating tax.</p>
    <div className="ar-tools">
      <label>Payroll code<input value={run} placeholder="PAY_001" onChange={e=>setRun(e.target.value)}/></label>
      <label>Hourly rate<input type="number" min="0.01" step="0.01" value={rate} onChange={e=>setRate(e.target.value)}/></label>
      <label>Taxable<select value={tax} onChange={e=>setTax(e.target.value)}><option value="">Select</option><option value="yes">Yes</option><option value="no">No</option></select></label>
      <button className="ar-main" disabled={busy || !row.overtime} onClick={()=>post(false)}>Preview earning</button>
      <button disabled={busy} onClick={()=>post(true)}>Undo draft entry</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </section>;
}

export default function AttendanceReports() {
  const [config,setConfig]=useState(null);
  const [range,setRange]=useState({start:"",end:"",code:""});
  const [rows,setRows]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState(null);
  const [filter,setFilter]=useState("all");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest(base+"/rules",{signal:controller.signal}).then(data=>{
      if (!controller.signal.aborted) {
        setConfig(data);setRange({start:data.today,end:data.today,code:""});setError("");
      }
    }).catch(err=>{if(!controller.signal.aborted)setError(err.message);});
    return ()=>controller.abort();
  },[retry]);
  async function action(fn) {
    setBusy(true);setError("");setNotice("");setSelected(null);
    try {await fn();}catch(err){setError(err.message);}finally{setBusy(false);}
  }
  function load(e) {
    e.preventDefault();setRows(null);setFilter("all");setPage(0);
    action(async()=>setRows(await apiRequest(base+"?"+new URLSearchParams(range))));
  }
  function save(e) {
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    const body=Object.fromEntries(Object.keys(config.rules).map(key=>[key,key==="deduct_break"?form.has(key):Number(form.get(key))]));
    action(async()=>{
      const rules=await apiRequest(base+"/rules",{method:"PUT",body});
      setConfig({...config,rules});setNotice("Rules saved. Run the report again to refresh older records.");setRows(null);
    });
  }
  const all=rows || [];
  const people=new Set(all.map(r=>r.employee_id)).size;
  const visible=all.filter(r=>filter==="all" || (filter==="late" && r.late) || (filter==="early" && r.early) ||
    (filter==="ot" && r.overtime) || (filter==="review" && r.scheduled==null) || r.status===filter);
  const metrics=[["Employees",people],["Late arrivals",all.filter(r=>r.late).length],["Half days",all.filter(r=>r.status==="Half day").length],["Overtime",fmt(all.reduce((sum,r)=>sum+r.overtime,0))]];
  return <div className="ar-root">
    <div className="ar-line"><h1>Attendance review</h1><span>{config?.timezone}</span></div>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!config && (error?<button onClick={()=>setRetry(retry+1)}>Retry</button>:<p>Loading rules…</p>)}
    {config && <>
      <details className="ar-panel"><summary>Attendance rules</summary>
        <form onSubmit={save}>
          <div className="ar-tools">
            {[["half_day_below_percent","Half day below (% of scheduled minutes)",0,100],["overtime_min_minutes","Minimum overtime (min)",1,1440],["early_tolerance_minutes","Early departure tolerance (min)",0,720]].map(([key,label,min,max])=>
              <label key={key}>{label}<input required type="number" min={min} max={max} name={key} defaultValue={config.rules[key]}/></label>)}
            <button className="ar-main" disabled={busy || !!selected}>Save rules</button>
          </div>
          <label className="ar-check"><input type="checkbox" name="deduct_break" defaultChecked={config.rules.deduct_break}/> Deduct scheduled break once, less any gaps between sessions</label>
          <p>Late grace comes from Shifts. New check-ins store these rules. Older shifts without saved rules use the current settings.</p>
        </form>
      </details>
      <section className="ar-panel">
        <form className="ar-tools" onSubmit={load}>
          {["start","end","code"].map((key,i)=><label key={key}>{["From","Through","Employee code (optional)"][i]}
            <input type={i===2?"text":"date"} required={i!==2} disabled={busy || !!selected} value={range[key]} placeholder="EMP_001" onChange={e=>{setRows(null);setRange({...range,[key]:e.target.value});}}/></label>)}
          <button className="ar-main" disabled={busy || !!selected}>{busy?"Working…":"Run report"}</button>
        </form>
        <p>Up to 31 days. Only recorded sessions appear. Missing punches and weekly-off work require review.</p>
      </section>
      {rows && <>
        <div className="ar-metrics">{metrics.map(([label,value])=><div key={label} className="ar-panel"><span>{label}</span><strong>{value}</strong></div>)}</div>
        {selected && <Payment key={selected.employee_id+selected.date} row={selected} close={msg=>{setSelected(null);setNotice(msg);}}/>}
        <section className="ar-panel">
          <div className="ar-line"><div className="ar-tools">
            <select aria-label="Filter workdays" disabled={!!selected} value={filter} onChange={e=>{setPage(0);setFilter(e.target.value);}}>
              {Object.entries({all:"All workdays",late:"Late",early:"Early departure",ot:"Overtime","Half day":"Half day",review:"Needs review","Weekly off worked":"Weekly off worked"}).map(([v,t])=><option key={v} value={v}>{t}</option>)}
            </select><span>{visible.length} employee-days</span></div>
            <button disabled={!visible.length} onClick={()=>exportRows(visible)}>Export filtered CSV</button></div>
          <div className="ar-scroll"><table><thead><tr>{["Work date","Employee","Shift","Worked / planned","Status","OT",...(config.can_pay?["Draft payroll"]:[])].map(t=><th key={t}>{t}</th>)}</tr></thead>
            <tbody>{visible.slice(page*25,page*25+25).map(r=><tr key={r.employee_id+r.date}>
              <td>{r.date}</td><td>{r.name}<small>{r.code}</small></td><td>{r.shift || "—"}</td>
              <td>{fmt(r.worked)} / {fmt(r.scheduled)}<small>{r.sessions} session(s)</small></td>
              <td>{describe(r)}</td><td>{fmt(r.overtime)}</td>
              {config.can_pay && <td><button disabled={!!selected} onClick={()=>{setSelected(r);setNotice("");}}>{r.overtime?"Review OT":"Undo OT"}</button></td>}
            </tr>)}</tbody></table></div>
          {!visible.length && <p>No matching attendance records.</p>}
          <div className="ar-line"><button disabled={!!selected || !page} onClick={()=>setPage(page-1)}>Previous</button>Page {page+1}<button disabled={!!selected || (page+1)*25>=visible.length} onClick={()=>setPage(page+1)}>Next</button></div>
        </section>
      </>}
    </>}
  </div>;
}
