const { useState, useEffect } = React;
const html = htm.bind(React.createElement);

function App() {
  const [auth, setAuth] = useState(null), [data, setData] = useState(null), [pick, setPick] = useState(null), [msg, setMsg] = useState('');

  async function api(path, body) {
    const res = await fetch('/api/' + path, { method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (auth && auth.token) },
      body: body && JSON.stringify(body) });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error);
    return out;
  }
  const load = () => api('election').then(setData).catch(e => setMsg(e.message));
  useEffect(() => { if (auth) load(); }, [auth]);

  const send = (path, body) => api(path, body).then(() => { setMsg(''); load(); }).catch(e => setMsg(e.message));
  const submit = fn => e => { e.preventDefault(); const f = e.target; fn(Object.fromEntries(new FormData(f))); f.reset(); };
  const login = submit(body => api('login', body).then(a => { setMsg(''); setAuth(a); }).catch(e => setMsg(e.message)));
  const out = () => { setAuth(null); setData(null); setPick(null); setMsg(''); };

  const results = () => {
    const total = data.candidates.reduce((s, c) => s + c.votes, 0);
    return html`<h2>Results</h2><div className="sheet"><p>${total} votes counted</p>
      ${[...data.candidates].sort((a, b) => b.votes - a.votes).map(c => html`<div key=${c.id}><b>${c.name}</b>: ${c.votes}
        <div className="bar" style=${{ width: (total ? c.votes / total * 100 : 0) + '%' }}></div></div>`)}</div>`;
  };
  const list = canPick => data.candidates.map((c, i) => html`<div key=${c.id} className=${'row' + (pick === c.id ? ' pick' : '')}>
    <span className="num">${i + 1}</span><span><b>${c.name}</b><small>${c.info}</small></span>
    ${canPick ? html`<button onClick=${() => setPick(c.id)}>${pick === c.id ? 'Selected' : 'Select'}</button>` : html`<span></span>`}</div>`);

  let view;
  if (!auth) view = html`<h1>Your vote, once and counted.</h1>
    <form key="login" className="sheet" onSubmit=${login}><label>Voter ID<input name="voterId" required /></label>
    <label>Password<input name="password" type="password" required /></label><button className="go">Sign in</button></form>`;
  else if (!data) view = html`<p>Loading election</p>`;
  else if (auth.role === 'admin') {
    const setup = data.status === 'setup';
    const del = body => html`<button onClick=${() => send('remove', body)}>Remove</button>`;
    view = html`<h1>${data.title || 'Set up an election'}</h1>
    ${data.status !== 'none' && html`<div className="sheet"><p>${data.type}: ${setup ? 'not opened yet' : 'voting ' + data.status}</p>
      ${data.status !== 'closed' && html`<button className="go" onClick=${() => send('toggle', {})}>${setup ? 'Open voting' : 'Close voting'}</button>`}</div>`}
    ${data.status !== 'open' && html`<h2>New election</h2><p>This clears the current candidates, voters and results.</p>
      <form className="sheet" onSubmit=${submit(b => send('election', { type: b.type === 'Other' ? b.other : b.type, title: b.title }))}>
      <label>Election type<select name="type">${['Class Representative', 'Student Council', 'Club / Society', 'Other'].map(t => html`<option key=${t}>${t}</option>`)}</select></label>
      <input name="other" placeholder="Your own type (only if you chose Other)" />
      <label>Title<input name="title" required /></label><button className="go">Create election</button></form>`}
    ${data.status !== 'none' && html`<h2>Candidates (${data.candidates.length})</h2><div className="sheet">
      ${data.candidates.map((c, i) => html`<div key=${c.id} className="row"><span className="num">${i + 1}</span><span><b>${c.name}</b><small>${c.info}</small></span>${setup ? del({ candidateId: c.id }) : html`<span></span>`}</div>`)}
      ${setup && html`<form className="add" onSubmit=${submit(b => send('candidates', b))}><input name="name" placeholder="Candidate name" required /><input name="info" placeholder="Promise" /><button>Add candidate</button></form>`}</div>
    <h2>Voters (${data.voters.length})</h2><div className="sheet">
      ${data.voters.map((v, i) => html`<div key=${v.voterId} className="row"><span className="num">${i + 1}</span><span><b>${v.voterId}</b><small>${v.voted ? 'Voted' : 'Not voted'}</small></span>${setup ? del({ voterId: v.voterId }) : html`<span></span>`}</div>`)}
      ${setup && html`<form className="add" onSubmit=${submit(b => send('voters', b))}><input name="voterId" placeholder="Voter ID" required /><input name="password" placeholder="Password" required /><button>Add voter</button></form>`}</div>`}
    ${data.status === 'closed' && results()}`;
  }
  else view = html`<h1>${data.title || 'No election yet'}</h1><p>${data.type}</p>
    ${data.status === 'closed' ? results() : data.status !== 'open' ? html`<p>Voting has not opened yet.</p>` : data.voted ? html`<div className="sheet"><div className="stamp">VOTE<br />CAST</div><p>Your vote is recorded.</p></div>`
      : html`<div className="sheet">${list(true)}<button className="go" disabled=${!pick} onClick=${() => send('vote', { candidateId: pick })}>Confirm vote</button></div>`}`;

  return html`<header><b>Campus Ballot</b>${auth && html`<button onClick=${out}>Sign out</button>`}</header>
    <main>${view}<div className="err" role="alert">${msg}</div></main>`;
}
ReactDOM.createRoot(document.getElementById('root')).render(html`<${App} />`);