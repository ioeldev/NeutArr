(() => {
    'use strict';
    const $ = id => document.getElementById('sa-' + id);
    const dialog = $('dialog');
    if (!dialog) return;
    const filters = {profile:'All profiles', list:'All lists', tag:'All tags', status:'All statuses'};
    const date = new Intl.DateTimeFormat(undefined, {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    const when = seconds => date.format(seconds * 1000);
    const pageSize = 25;
    let connections = [], rows = [], page = 0, loading = false, submitting = false;
    let overview = location.hash === '#activity' ? new URLSearchParams(location.search) : null;
    const node = (tag, text, cls) => {
        const el = document.createElement(tag);
        if (text !== undefined) el.textContent = text;
        if (cls) el.className = cls;
        return el;
    };
    const button = (text, fn, primary=false) => {
        const el = node('button', text, primary ? 'sa-primary' : '');
        el.type = 'button';
        el.onclick = fn;
        return el;
    };
    const title = row => row.title + (row.year ? ' (' + row.year + ')' : '');
    const selected = () => connections.find(c => c.instance === $('instance').value);
    const url = (suffix='') => '/api/activity/radarr' + suffix + '?instance=' + encodeURIComponent(selected().instance);
    async function request(path, body) {
        const response = await fetch(path, body ? {
            method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
        } : {});
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Request failed');
        return data;
    }

    function showFilters() {
        for (const [key,label] of Object.entries(filters)) {
            const values = rows.flatMap(r => (key === 'list' || key === 'tag') ? r[key+'s'] || [] : [r[key]]);
            const previous = $(key).value;
            $(key).replaceChildren(new Option(label,''));
            for (const v of [...new Set(values)].sort()) $(key).add(new Option(v,v));
            if (values.includes(previous)) $(key).value = previous;
        }
    }

    function showRow(row) {
        const attempt = node('tr');
        const movie = node('th', undefined, 'sa-movie');
        movie.scope = 'row';
        movie.append(node('span', row.title));
        if (row.year) movie.append(node('span', ' (' + row.year + ')', 'sa-year'));

        const status = node('td', undefined, 'sa-status');
        const badge = node('span', row.status, 'sa-badge');
        badge.dataset.state = row.status;
        status.append(badge);

        const attempted = node('td', undefined, 'sa-time');
        const timestamp = node('time', when(row.at));
        timestamp.dateTime = new Date(row.at * 1000).toISOString();
        attempted.append(timestamp);

        attempt.append(movie, node('td', row.profile, 'sa-profile'), node('td', sources(row), 'sa-sources'),
            status, attempted, rowActions(row));
        return attempt;
    }

    function sources(row) {
        if (!row.lists || !row.tags) return 'Sources not recorded';

        return [...row.lists, ...row.tags.map(tag => '#' + tag)].join(' · ') || 'No lists or tags';
    }

    function canSearch(row) {
        return selected().enabled && row.latest && !row.busy && row.status !== 'Imported';
    }

    function rowActions(row) {
        const actions = node('td', undefined, 'sa-actions');
        if (canSearch(row)) {
            const search = button('Interactive search', () => inspect(row));
            search.className = 'sa-interactive';
            search.title = 'Search indexers using one hourly slot';
            actions.append(search);
        }

        const showDetails = button('Details', () => details(row));
        showDetails.className = 'sa-details';
        showDetails.setAttribute('aria-label', 'Details for ' + title(row));
        actions.append(showDetails);
        return actions;
    }

    function render() {
        const query = $('query').value.toLowerCase().trim();
        const activeFilters = Object.keys(filters).filter(key => $(key).value).length;
        $('toggle').textContent = activeFilters ? 'Filters (' + activeFilters + ')' : 'Filters';
        const matches = rows.filter(r =>
            (!$('profile').value || r.profile === $('profile').value) &&
            (!$('list').value || r.lists?.includes($('list').value)) &&
            (!$('tag').value || r.tags?.includes($('tag').value)) &&
            (!$('status').value || r.status === $('status').value) &&
            [title(r),r.selected,r.grab?.release,r.grab?.indexer,r.import?.release].join(' ').toLowerCase().includes(query)
        );
        const imported = matches.filter(r => r.status === 'Imported').length;
        const metrics = {
            'Attempts':matches.length, 'Observed grabs':matches.filter(r => r.grab).length,
            'Observed imports':imported, 'Import rate':matches.length ? (100*imported/matches.length).toFixed(1)+'%' : '—'
        };
        $('metrics').replaceChildren();
        for (const [label,value] of Object.entries(metrics)) {
            const card = node('div');
            card.append(node('span',label),node('b',value));
            $('metrics').append(card);
        }
        page = Math.min(page, Math.max(0, Math.ceil(matches.length/pageSize)-1));
        const start = page * pageSize;
        const slice = matches.slice(start,start+pageSize);
        $('rows').replaceChildren(...slice.map(showRow));
        if (!slice.length) {
            const empty = node('tr');
            const message = node('td', rows.length ? 'No attempts match these filters.' :
                'No movie searches recorded in this period.', 'sa-empty');
            message.colSpan = 6;
            empty.append(message);
            $('rows').append(empty);
        }
        $('count').textContent = matches.length ? (start+1)+'–'+(start+slice.length)+' of '+matches.length+' attempts' : '0 attempts';
        $('prev').disabled = page === 0;
        $('next').disabled = start + pageSize >= matches.length;
    }

    async function load(message='') {
        if (loading) return;
        loading = true;
        $('missing').disabled = true;
        $('message').textContent = 'Reading search activity…';
        $('content').hidden = true;
        for (const id of ['instance','days','reload']) $(id).disabled = true;
        try {
            const previous = overview?.get('instance') || $('instance').value;
            connections = (await request('/api/profiles')).filter(c => c.app === 'radarr');
            $('instance').replaceChildren(...connections.map(c => new Option(c.instance,c.instance)));
            if (!connections.length) throw new Error('Configure Radarr to see movie searches.');
            if (overview?.has('instance') && !connections.some(c => c.instance === previous)) {
                overview = null;
                throw new Error('That Radarr connection is unavailable. Select another connection and refresh.');
            }
            if (connections.some(c => c.instance === previous)) $('instance').value = previous;
            if (overview?.get('days') === '7') $('days').value = '7';
            const attempt = overview?.get('attempt');
            overview = null;
            const data = await request(url()+'&days='+$('days').value);
            rows = data.rows;
            $('message').textContent = [message,...data.warnings,
                data.truncated && 'Showing the latest 5,000 attempts.',
                !selected().enabled && 'Connection disabled. Activity is read only.'].filter(Boolean).join(' ');
            showFilters();
            render();
            $('content').hidden = false;
            $('missing').disabled = !selected().enabled;
            const linkedRow = attempt && rows.find(row => String(row.id) === attempt);
            if (linkedRow) details(linkedRow);
        } catch (e) {
            $('message').textContent = [message,e.message].filter(Boolean).join(' ');
        } finally {
            loading = false;
            for (const id of ['instance','days','reload']) $(id).disabled = false;
        }
    }

    function open(row) {
        $('title').textContent = title(row);
        $('feedback').textContent = '';
        $('panel').replaceChildren();
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
    }

    function details(row) {
        open(row);
        const panel = $('panel');
        panel.append(node('p',row.profile + ' · ' + when(row.at) + ' · ' + row.status));
        panel.append(node('p', sources(row)));
        if (row.tmdbId) {
            const link = node('a', 'View on TMDB');
            link.href = 'https://www.themoviedb.org/movie/' + encodeURIComponent(row.tmdbId);
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            panel.append(link);
        }
        if (row.selected) panel.append(node('p','Selected release · ' + row.selected));
        for (const [key,label] of [['grab','Grabbed'],['failure','Failed'],['import','Imported']]) {
            const event = row[key];
            if (!event) continue;
            const block = node('div',undefined,'sa-release');
            block.append(node('strong',label+' · '+when(event.at)),node('small',event.release || 'Release unknown'),
                node('small',[event.indexer,event.quality].filter(Boolean).join(' · ')));
            panel.append(block);
        }
        if (!row.import && !row.grab && !row.failure) panel.append(node('p',
            row.imported ? 'An import was observed earlier. No release details available.' :
            'No matching Radarr events available. A search can finish without a grab.'));
        if (canSearch(row)) {
            panel.append(node('small', 'Interactive search uses one hourly slot.'));
            const actions = node('p',undefined,'sa-flex');
            actions.append(button('Interactive search',()=>inspect(row),true),button('Search again',()=>confirmAction(row)));
            panel.append(actions);
        }
    }

    function confirmAction(row, release, back) {
        open(row);
        const panel = $('panel');
        if (release) panel.append(node('p', release.title));
        panel.append(node('p', release ?
            'Submit this release to Radarr using the configured download client? The client may reject it.' :
            'Run a new automatic search? Radarr can select a release and start downloading immediately.'));
        const actions = node('div',undefined,'sa-flex');
        actions.append(button('Cancel',back || (()=>details(row))),
            button(release ? 'Confirm grab' : 'Confirm search', async () => {
                if (submitting) return;
                setBusy(true);
                $('feedback').textContent = 'Submitting to Radarr…';
                panel.replaceChildren();
                try {
                    const body = {movieId:row.movieId,attempt:row.id};
                    if (release) body.token = release.token;
                    await request(url(release ? '/grab' : '/search'),body);
                    dialog.close();
                    await load('Radarr accepted the '+ (release?'grab':'search') +' for '+title(row)+'. Refresh to check progress.');
                } catch(e) {
                    $('feedback').textContent = e.message + ' Check Radarr before retrying.';
                } finally {setBusy(false);}
            },true));
        panel.append(actions);
        actions.firstChild.focus();
    }

    function setBusy(busy) {
        submitting = busy;
        $('close').disabled = busy;
    }

    function showReleases(row,data) {
        open(row);
        const panel = $('panel');
        const allowed = data.releases.filter(r=>r.token);
        $('feedback').textContent = data.releases.length ?
            allowed.length+' eligible of '+data.releases.length+(data.truncated?' shown (first 500)':'')+' · Selections expire in 5 minutes.' :
            'Radarr returned no releases.';
        const search = node('input');
        search.type = 'search';
        search.placeholder = 'Filter releases';
        search.setAttribute('aria-label','Filter releases');
        const toggle = node('input');
        toggle.type = 'checkbox';
        const label = node('label');
        label.append(toggle,document.createTextNode(' Eligible only'));
        const tools = node('div',undefined,'sa-flex');
        tools.append(search,label);
        const list = node('div');
        if (data.releases.length) panel.append(tools,list);
        function draw() {
            list.replaceChildren();
            for (const r of toggle.checked ? allowed : data.releases) {
                const meta = [r.indexer,r.protocol,r.quality,...r.languages,
                    r.size && (r.size/1073741824).toFixed(2)+' GiB',
                    r.seeders != null && r.seeders+' seeds', r.score != null && 'Score '+r.score].filter(Boolean).join(' · ');
                if (!(r.title+' '+meta).toLowerCase().includes(search.value.toLowerCase().trim())) continue;
                const item = node('div',undefined,'sa-release');
                item.append(node('strong',r.title),node('small',meta));
                if (r.token) {
                    const actions = node('div',undefined,'sa-flex');
                    actions.append(button('Grab',()=>confirmAction(row,r,()=>showReleases(row,data)),true));
                    item.append(actions);
                } else item.append(node('small',r.reasons.join(' · '),'sa-warning'));
                list.append(item);
            }
            if (!list.childElementCount) list.append(node('p','No matching releases.'));
        }
        search.oninput = toggle.onchange = draw;
        draw();
    }

    async function inspect(row) {
        if (submitting) return;
        open(row);
        setBusy(true);
        $('feedback').textContent = 'Searching indexers via Radarr…';
        try {
            const data = await request(url('/releases'),{movieId:row.movieId,attempt:row.id});
            showReleases(row,data);
        } catch(e) {
            $('feedback').textContent = e.message;
        } finally {setBusy(false);}
    }

    $('missing').onclick = async () => {
        open({title:'Find missing movie'});
        $('feedback').textContent = 'Checking monitored movies and active downloads…';
        setBusy(true);
        try {
            const movies = await request(url('/missing'));
            const search = node('input');
            search.type = 'search';
            search.placeholder = 'Search by title or year';
            search.setAttribute('aria-label',search.placeholder);
            const results = node('div');
            $('panel').append(search,results);
            function draw() {
                const query = search.value.toLowerCase().trim();
                const matches = movies.filter(m => title(m).toLowerCase().includes(query));
                $('feedback').textContent = matches.length+' available · Showing up to 30. Interactive search uses one search slot.';
                results.replaceChildren();
                for (const movie of matches.slice(0,30)) {
                    const item = node('div',undefined,'sa-release sa-flex');
                    item.append(node('strong',title(movie)),button('Interactive search',()=>inspect(movie),true));
                    results.append(item);
                }
            }
            search.oninput = draw;
            draw();
            search.focus();
        } catch(e) {
            $('feedback').textContent = e.message;
        } finally {setBusy(false);}
    };
    $('close').onclick = () => dialog.close();
    dialog.oncancel = e => {if (submitting) e.preventDefault();};
    $('toggle').onclick = () => {
        const expanded = $('toggle').getAttribute('aria-expanded') === 'true';
        $('toggle').setAttribute('aria-expanded', String(!expanded));
    };
    $('prev').onclick = () => {page--;render();};
    $('next').onclick = () => {page++;render();};
    $('reset').onclick = () => {
        for (const key of ['query',...Object.keys(filters)]) $(key).value = '';
        page = 0;
        render();
    };
    for (const key of ['query',...Object.keys(filters)]) $(key).oninput = () => {page=0;render();};
    $('reload').onclick = () => load();
    $('days').onchange = $('instance').onchange = () => {page=0;load();};
    window.addEventListener('activity:open',()=>load());
    if (location.hash === '#activity') load();
})();
