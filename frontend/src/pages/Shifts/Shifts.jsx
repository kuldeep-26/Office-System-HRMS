import { useState, useEffect } from "react";
import { apiRequest } from "../../services/api";
import "./shifts.css";

const days = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"];
const presets = {
  General: ["09:00","18:00"], Morning: ["06:00","14:00"],
  Evening: ["14:00","22:00"], Night: ["22:00","06:00"],
};
function duration(shift) {
  const mins = (value) => Number(value.slice(0,2)) * 60 + Number(value.slice(3));
  return (mins(shift.end) - mins(shift.start) + 1440) % 1440;
}
function hours(minutes) {
  return Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
}
function label(row) {
  return row.public_code + " · " + row.name + (row.status === "inactive" ? " (inactive)" : "");
}
function Editor({ initial, close, submit, busy }) {
  const [form, setForm] = useState(initial);
  const set = (patch) => setForm((old) => ({ ...old, ...patch }));
  const span = duration(form);
  const valid = form.name.trim().length >= 2 && form.days.length && span > form.break_minutes &&
    span > form.grace_minutes && form.break_minutes !== "" && form.grace_minutes !== "";
  return <form className="sh-card" onSubmit={(e) => {
    e.preventDefault();
    if (!valid) return;
    const { public_code, ...body } = form;
    submit(public_code, body);
  }}>
    <div className="sh-row"><h2>{initial.public_code || "Create shift"}</h2>
      <button type="button" disabled={busy} onClick={close}>Cancel</button></div>
    <div className="sh-tools">{Object.entries(presets).map(([name, [start, end]]) =>
      <button type="button" key={name} onClick={() => set({ start, end, name: form.name || name })}>{name}</button>)}</div>
    <div className="sh-fields">
      <label>Shift name<input required minLength={2} maxLength={80} value={form.name} onChange={(e) => set({name:e.target.value})}/></label>
      {["start","end"].map((key) => <label key={key}>{key === "start" ? "Starts" : "Ends"}
        <input required type="time" value={form[key]} onChange={(e) => set({[key]:e.target.value})}/></label>)}
      {["break_minutes","grace_minutes"].map((key) => <label key={key}>{key === "break_minutes" ? "Break (minutes)" : "Grace (minutes)"}
        <input required type="number" min={0} max={1439} value={form[key]} onChange={(e) => set({[key]:e.target.value === "" ? "" : Number(e.target.value)})}/></label>)}
    </div>
    <fieldset><legend>Days the shift starts</legend><div className="sh-tools">
      {days.map((d) => <button key={d} type="button" aria-pressed={form.days.includes(d)}
        onClick={() => set({days:days.filter((x) => x === d ? !form.days.includes(d) : form.days.includes(x))})}>{d.slice(0,3)}</button>)}
    </div></fieldset>
    <div className="sh-row"><span>{!form.days.length ? "Select at least one day." :
      !span || span <= form.break_minutes || span <= form.grace_minutes ? "The shift must be longer than the break and grace period." :
      hours(span - Number(form.break_minutes)) + " scheduled after break" + (form.end < form.start ? " · Ends next day" : "")}</span>
      <button className="sh-primary" disabled={!valid || busy}>Save shift</button></div>
  </form>;
}

function Target({ row, shifts, busy, save, kind }) {
  const [code, setCode] = useState(row.direct || "");
  const fallback = kind === "employees" ? "Use department default" : "No default";
  const current = shifts.find((s) => s.public_code === (row.direct || row.inherited));
  return <div className="sh-target">
    <div><strong>{row.name || row.code}</strong><small>{row.code}</small></div>
    <div>{current ? label(current) : "Unassigned"}<small>{row.direct ? "Direct" : row.inherited ? "Department default" : ""}</small></div>
    <select aria-label={"Assignment for " + row.code} value={code} onChange={(e) => setCode(e.target.value)} disabled={busy}>
      <option value="">{fallback}</option>
      {shifts.filter((s) => s.status === "active" || s.public_code === row.direct).map((s) =>
        <option key={s.public_code} value={s.public_code} disabled={s.status !== "active"}>{label(s)}</option>)}
    </select>
    <button disabled={busy || code === (row.direct || "")} onClick={() => {
      if (kind === "departments" && !window.confirm("Change the default for " + row.name + "? Employees with overrides keep their shifts.")) return;
      save(row, code || null);
    }}>Save</button>
  </div>;
}

export default function Shifts() {
  const [tab, setTab] = useState("shifts");
  const [data, setData] = useState(null);
  const [editor, setEditor] = useState(null);
  const [query, setQuery] = useState("");
  const [input, setInput] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const key = JSON.stringify([tab,query,page,revision]);
  const ready = data?.key === key;
  useEffect(() => {
    const controller = new AbortController();
    const options = {signal:controller.signal};
    const params = new URLSearchParams({search:query,page:String(page)});
    Promise.all([
      apiRequest("/shifts", options),
      tab === "shifts" ? null : apiRequest("/shifts/targets/" + tab + "?" + params, options),
    ]).then(([catalog, targets]) => {
      if (!controller.signal.aborted) setData({...catalog, targets, key});
    }).catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [key, page, query, tab]);

  function reset() {
    setError(""); setNotice(""); setEditor(null);
  }
  async function write(path, body, method = "PUT") {
    setBusy(true); setError(""); setNotice("");
    try {
      await apiRequest("/shifts" + path, {method, body});
      setEditor(null); setNotice("Saved. Changes apply to future check-ins.");
      setRevision((n) => n + 1);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <div className="sh-page">
    <div className="sh-row"><div><h1>Shifts</h1><small>{data?.timezone || "Organization time"}</small></div>
      <div className="sh-tools">
        <button disabled={busy} onClick={() => { reset(); setRevision((n) => n+1); }}>Refresh</button>
        {tab === "shifts" && !editor && ready && <button className="sh-primary" disabled={busy} onClick={() => {
          reset(); setEditor({name:"",start:"09:00",end:"18:00",break_minutes:60,grace_minutes:10,days:data.working_days});
        }}>+ New shift</button>}
      </div>
    </div>
    <div className="sh-tools">{[["shifts","Shift schedules"],["departments","Department defaults"],["employees","Employee overrides"]].map(([id,title]) =>
      <button key={id} aria-pressed={id === tab} disabled={busy} onClick={() => {
        reset(); setTab(id); setInput(""); setQuery(""); setPage(1); setRevision((n) => n+1);
      }}>{title}</button>)}</div>
    {error && <div role="alert">{error}</div>}
    {notice && <div role="status">{notice}</div>}
    {!ready && !error && <p>Loading schedules…</p>}
    {ready && tab === "shifts" && <>
      {editor && <Editor initial={editor} busy={busy} close={reset} submit={(code,body) => write(code ? "/" + code : "", body, code ? "PUT" : "POST")}/>}
      {!data.items.length && !editor && <section className="sh-card">Create a shift, then assign it to a department or employee.</section>}
      <div className="sh-cards">{data.items.map((row) => <section className="sh-card" key={row.public_code}>
        <div className="sh-row"><small>{row.public_code}</small><span className={"sh-" + row.status}>{row.status}</span></div>
        <h2>{row.name}</h2>
        <div className="sh-time">{row.start} – {row.end}{row.end < row.start && <small>Next day</small>}</div>
        <div className="sh-days">{days.map((d) => <span key={d} className={row.days.includes(d) ? "sh-on" : ""}>{d.slice(0,3)}</span>)}</div>
        <small>{hours(duration(row) - row.break_minutes)} after break · {row.break_minutes} min break · {row.grace_minutes} min grace</small>
        <div className="sh-tools"><button disabled={busy || !!editor} onClick={() => { reset(); setEditor(row); }}>Edit</button>
          <button disabled={busy || !!editor} onClick={() => {
            const {public_code, ...body} = row;
            if (row.status === "active" && !window.confirm("Deactivate " + row.name + "? Assignments remain saved but will no longer produce a shift at check-in.")) return;
            write("/" + public_code, {...body, status:row.status === "active" ? "inactive" : "active"});
          }}>{row.status === "active" ? "Deactivate" : "Activate"}</button></div>
      </section>)}</div>
    </>}
    {tab !== "shifts" && <section className="sh-card">
      <form className="sh-tools" onSubmit={(e) => { e.preventDefault(); reset(); setPage(1); setQuery(input.trim()); setRevision((n) => n+1); }}>
        <input aria-label="Search by name or code" placeholder="Search name or code" maxLength={100} value={input} onChange={(e) => setInput(e.target.value)}/>
        <button disabled={busy}>Search</button>
      </form>
      <small>Employee overrides take priority. Clear an override to use the department default. Inactive shifts keep their assignments.</small>
      {ready && <>
        {data.targets.items.map((row) => <Target key={row.id + ":" + (row.direct || "")} row={row} kind={tab} busy={busy} shifts={data.items}
          save={(target, code) => write("/targets/" + tab + "/" + target.id, {code,previous:target.direct})}/>)}
        {!data.targets.items.length && <p>No matching active records.</p>}
        <div className="sh-row"><button disabled={busy || page === 1} onClick={() => {reset(); setPage(page-1);}}>Previous</button>
          Page {page}<button disabled={busy || !data.targets.more} onClick={() => {reset(); setPage(page+1);}}>Next</button></div>
      </>}
    </section>}
  </div>;
}
