(() => {
    'use strict';
    const $ = id => document.getElementById('sp-' + id);
    if (!$('editor')) return;
    const templates = {
        radarr: {
            'By tag': {require_tags: true, order: 'newest', priority: 80},
            'Import list': {require_lists: true, order: 'newest', priority: 90, interval_minutes: 30, cooldown_hours: 12},
            'Recent releases': {max_age_days: 90, order: 'oldest', priority: 70},
            'Random library': {priority: 20, interval_minutes: 5, batch: 6, cooldown_hours: 168, fill_unused: true},
            'Forgotten movies': {order: 'oldest', stale_days: 30, interval_minutes: 60, batch: 8, priority: 30}
        },
        sonarr: {
            'Complete seasons': {strategy: 'pack_only', min_age_days: 14, min_percent: 100, min_missing: 2, priority: 90, order: 'most_missing'},
            'Pack first': {strategy: 'pack_first', min_missing: 2, min_percent: 50, priority: 70},
            'Small gaps': {strategy: 'episodes', max_missing: 2, complete_only: false, priority: 50},
            'Anime': {series_type: 'anime', priority: 80},
            'Random seasons': {priority: 20, cooldown_hours: 168}
        }
    };
    let connections = [], current, plan, stats, runs, catalog, selected, dirty = false, loading = false;
    const node = (tag, text, cls) => {
        const el = document.createElement(tag);
        if (text !== undefined) el.textContent = text;
        if (cls) el.className = cls;
        return el;
    };
    function message(text, error = false) {
        $('message').textContent = text;
        $('message').dataset.error = String(error);
    }
    function summary() {
        const rate = plan.profiles.filter(p => p.enabled).reduce((n,p) => n + p.batch * 60 / p.interval_minutes, 0);
        $('rate').textContent = !current.enabled ? 'Connection disabled · preview only' :
            !plan.managed ? 'Using app defaults' : rate ? 'Up to ' + Math.ceil(rate) + ' targets/hour before limits' : 'Missing searches paused';
    }
    function changed() {
        dirty = true;
        $('save').disabled = false;
        $('results').hidden = true;
        message('Unsaved changes');
        summary();
    }
    async function request(path, method = 'GET', body) {
        const suffix = path === null ? '' : '/' + current.app + path + '?instance=' + encodeURIComponent(current.instance);
        const res = await fetch('/api/profiles' + suffix, {
            method, headers: {'Content-Type':'application/json'}, body: body && JSON.stringify(body)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Request failed');
        return data;
    }
    async function busy(fn) {
        if (loading) return;
        loading = true;
        $('content').inert = true;
        for (const id of ['instance','save','reload']) $(id).disabled = true;
        try { await fn(); }
        catch (err) { message(err.message, true); }
        finally {
            $('content').inert = false;
            loading = $('reload').disabled = $('instance').disabled = false;
            $('save').disabled = !dirty;
        }
    }
    function drawList() {
        $('list').replaceChildren();
        for (const p of plan.profiles) {
            const b = node('button', p.name || 'Untitled');
            const counts = stats[p.id] || {};
            b.type = 'button';
            b.setAttribute('aria-pressed', String(p === selected));
            b.append(node('small', (p.enabled ? 'On' : 'Off') + ' · Priority ' + p.priority + ' · ' + p.batch + ' every ' + p.interval_minutes + ' min'));
            if (runs[p.id]) b.append(node('small', new Date(runs[p.id].at*1000).toLocaleString() + ' · ' + runs[p.id].note));
            if (counts.attempts) b.append(node('small', counts.attempts + ' attempts · ' + (counts.imported || 0) + ' with observed imports (' +
                Math.round(100*(counts.imported || 0)/counts.attempts) + '%)'));
            b.onclick = () => { selected = p; draw(); };
            $('list').append(b);
        }
    }
    function draw() {
        drawList();
        summary();
        $('results').hidden = true;
        const p = selected, form = $('editor');
        form.replaceChildren();
        if (!p) {
            form.append(node('h3', 'Create your first profile'), node('p', 'Pick a template and select Add. New profiles start disabled. You can preview them before saving.'));
            return;
        }
        let group;
        function heading(text) {
            group = node('div', undefined, 'sp-fields');
            form.append(node('h3',text), group);
        }
        function field(key,label,choices) {
            const wrap = node('label',label);
            const el = node(choices ? 'select' : 'input');
            if (choices) {
                for (const [value,name] of Object.entries(choices)) el.add(new Option(name,value));
            } else if (typeof p[key] === 'number') {
                el.type = 'number';
                el.min = ['min_age_days','max_age_days','stale_days','min_percent','max_missing'].includes(key) ? 0 : 1;
                el.required = true;
            } else { el.required = true; el.maxLength = 80; }
            el.value = p[key];
            el.name = key;
            el.oninput = () => { p[key] = el.type === 'number' ? el.valueAsNumber : el.value; changed(); drawList(); };
            wrap.append(el);
            group.append(wrap);
        }
        function toggle(key,text) {
            const label = node('label'), el = node('input');
            el.type='checkbox'; el.checked=p[key]; el.name=key;
            el.onchange=() => {p[key]=el.checked; changed(); drawList();};
            label.append(el, text); form.append(label, node('br'));
        }
        function multi(key,text,options) {
            const box = node('div',undefined,'sp-options');
            const all = [...options];
            for (const id of p[key]) if (!all.some(o=>o.id===id)) all.push({id,name:'Unavailable #' + id});
            form.append(node('span',text),box);
            if (!all.length) box.append(node('small','None configured'));
            for (const opt of all) {
                const label = node('label'), el = node('input');
                el.type='checkbox'; el.checked=p[key].includes(opt.id);
                el.onchange=() => {p[key]=el.checked ? [...p[key],opt.id] : p[key].filter(x=>x!==opt.id);changed();};
                label.append(el,opt.name);box.append(label);
            }
        }
        const movie = current.app==='radarr';
        heading('Profile');
        field('name','Name');
        field('priority','Priority (1–100)');
        toggle('enabled','Enable this profile');
        form.append(node('p','Higher priority goes first. A title can be selected once per cycle.','sp-help'));
        multi('tags',p.require_tags ? 'Include any tag (required)' : 'Include any tag',catalog.tags);
        multi('exclude_tags','Exclude any tag',catalog.tags);
        if (movie) multi('lists',p.require_lists ? 'Currently on any of these lists (required)' : 'Currently on any of these lists',catalog.lists);
        form.append(node('p','Empty optional filters match everything. Selected tags and lists must both match.','sp-help'));
        heading(movie ? 'Release window' : 'Season selection');
        if (movie) field('release','Release date',{digital:'Digital',physical:'Physical',cinema:'In cinemas'});
        else {
            field('strategy','Search method',{pack_only:'Full packs only',pack_first:'Pack first',episodes:'Missing episodes'});
            field('series_type','Series type',{any:'Any',standard:'Standard',anime:'Anime',daily:'Daily'});
            field('min_missing','At least missing');
            field('max_missing','At most (0 = any)');
            field('min_percent','Minimum missing %');
            field('fallback_after','Pack misses before fallback');
        }
        field('min_age_days','Minimum age (days)');
        field('max_age_days','Maximum days (0 = any)');
        if (!movie) {
            toggle('complete_only','Require all known episodes to have aired for episode searches');
            form.append(node('p','Age uses the last episode aired. Packs require fully aired seasons. Pack first switches to missing episodes on the next attempt after consecutive empty pack searches.','sp-help'));
        }
        heading('Schedule');
        field('order','Selection',{random:'Random',weighted:'Weighted by recency',newest:'Newest release',oldest:'Oldest search',added:'Newest added',never:'Never searched',...(movie?{popular:'Most popular'}:{most_missing:'Most missing'})});
        field('interval_minutes','Interval (minutes)');
        field('batch',movie?'Films per batch':'Seasons per batch');
        field('cooldown_hours','Retry after (hours)');
        field('stale_days','Minimum idle days');
        toggle('adaptive','Double cooldown after repeat misses (up to 4×)');
        toggle('fill_unused','Take unused slots from higher priorities');
        const actions=node('div',undefined,'sp-actions');
        const previewButton=node('button','Preview profile','sp-primary');
        const remove=node('button','Remove','sp-delete');
        previewButton.type=remove.type='button';
        previewButton.onclick=()=>{if(form.reportValidity()) preview([p]);};
        remove.onclick=()=>{
            plan.profiles=plan.profiles.filter(x=>x!==p);
            selected=plan.profiles[0];changed();draw();
        };
        actions.append(previewButton,remove);
        form.append(node('p','Preview reads your library and queue. It never searches indexers or starts downloads.','sp-help'),actions);
    }
    function preview(profiles) {
        if(!profiles.length) return message('Enable a profile or preview a single draft.',true);
        busy(async()=>{
            message('Checking library and queue…');
            const data=await request('/preview','POST',{profiles});
            const results=$('results');
            results.replaceChildren(node('h3','Preview · ' + data.remaining + ' hourly slots left'));
            results.append(node('p','Simulates one cycle with the selected profiles due together. Live results can change.','sp-help'));
            for(const row of data.profiles){
                results.append(node('h3',row.name + ' · ' + row.items.length + ' selected of ' + row.eligible + ' eligible'));
                const list=node('ul');
                for (const item of row.items) {
                    const li=node('li',item.title);
                    li.append(node('small',item.action + ' · ' + new Date(item.date*1000).toISOString().slice(0,10) +
                        (item.action==='movie'?'':' · '+item.missing+' missing') + ' · ' + (item.last?'Last searched '+new Date(item.last*1000).toLocaleDateString():'No search recorded')));
                    list.append(li);
                }
                results.append(list);
            }
            results.hidden=false;
            message(dirty?'Unsaved changes':'Preview ready');
            results.scrollIntoView({block:'start'});
        });
    }
    function load(index=0) {
        if (dirty && !window.confirm('Discard unsaved profile changes?')) {
            $('instance').value=String(connections.indexOf(current));return;
        }
        busy(async()=>{
            dirty=false;
            $('content').hidden=true;
            message('Loading search profiles…');
            connections=await request(null);
            $('instance').replaceChildren(...connections.map((x,i)=>new Option(x.app+' · '+x.instance,i)));
            if (!connections.length) return message('Configure a Radarr or Sonarr connection in Apps first.');
            $('instance').selectedIndex=connections[index]?index:0;
            current=connections[$('instance').selectedIndex];
            const data=await request('');
            ({plan,stats,runs}=data);
            selected=plan.profiles[0];
            $('managed').checked=plan.managed;
            $('template').replaceChildren(...Object.keys(templates[current.app]).map(k=>new Option(k,k)));
            try {catalog=await request('/catalog');message('');}
            catch {catalog={tags:[],lists:[]};message('Catalog unavailable. Saved selections are preserved.',true);}
            $('content').hidden=false;
            draw();
        });
    }
    $('managed').onchange=()=>{plan.managed=$('managed').checked;changed();};
    $('editor').onsubmit=e=>e.preventDefault();
    $('instance').onchange=()=>load($('instance').selectedIndex);
    $('reload').onclick=()=>load($('instance').selectedIndex);
    $('add').onclick=()=>{
        let name=$('template').value;
        const base=templates[current.app][name];
        let n=2;
        while(plan.profiles.some(p=>p.name===name)) name=$('template').value+' '+n++;
        const p={id:Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2,'0')).join(''),name,enabled:false,priority:50,batch:5,interval_minutes:15,cooldown_hours:24,
            tags:[],exclude_tags:[],order:'random',min_age_days:0,max_age_days:0,stale_days:0,fill_unused:false,adaptive:false,
            ...(current.app==='radarr'?{lists:[],release:'digital'}:{strategy:'pack_first',min_missing:1,max_missing:0,min_percent:0,
              complete_only:true,series_type:'any',fallback_after:3}),...base};
        plan.profiles.push(p);selected=p;changed();draw();
    };
    $('plan-preview').onclick=()=>preview(plan.profiles.filter(p=>p.enabled));
    $('save').onclick=()=>busy(async()=>{
        const id=selected?.id;
        const data=await request('','PUT',plan);
        plan=data.plan;selected=plan.profiles.find(p=>p.id===id);
        dirty=false;message('Plan saved');draw();
    });
    window.addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=true;}});
    window.addEventListener('profiles:open',()=>{if(!dirty)load(Math.max(0,$('instance').selectedIndex));});
    if (location.hash==='#profiles') load();
})();
