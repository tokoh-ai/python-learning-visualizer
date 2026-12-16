"use strict";
(() => {
    const host = acquireVsCodeApi();
    const { Trace, frame, value, basename, changes } = PLVModel;
    const $ = id => document.getElementById(id);
    const all = selector => [...document.querySelectorAll(selector)];
    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) { node.className = cls; }
        if (text !== undefined) { node.textContent = text; }
        return node;
    }
    const add = (parent, tag, cls, text) => parent.appendChild(el(tag,cls,text));
    const paths = {
        logic:"M9 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M6 8v8m0-4h5a5 5 0 0 0 5-5V3m-3 3 3-3 3 3M9 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0m4-1 3 3 6-7",
        file:"M6 3h8l4 4v14H6z M14 3v5h5",code:"m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18",
        settings:"M3 6h8m4 0h6M3 12h2m4 0h12M3 18h10m4 0h4M11 3v6M7 9v6m8 0v6",
        close:"m6 6 12 12M18 6 6 18",terminal:"m4 6 6 6-6 6m8 0h8",fold:"m6 14 6-6 6 6",
        first:"M5 5v14m13-14-9 7 9 7z",prev:"m15 5-7 7 7 7",play:"m7 4 13 8-13 8z",pause:"M8 5v14m8-14v14",
        next:"m9 5 7 7-7 7",last:"M19 5v14M6 5l9 7-9 7z",restart:"M4 10a8 8 0 1 1 1 7M4 4v6h6",stop:"M6 6h12v12H6z"
    };
    function icon(node, name) {
        const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
        for (const [k,v] of Object.entries({viewBox:"0 0 24 24",class:"ico",fill:"none",stroke:"currentColor","stroke-width":"1.75","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"})) { svg.setAttribute(k,v); }
        const path = document.createElementNS(svg.namespaceURI,"path");
        path.setAttribute("d",paths[name]); svg.append(path); node.replaceChildren(svg);
    }
    all("[data-icon]").forEach(n => icon(n,n.dataset.icon));
    const prefs = host.getState() || {};
    let trace = new Trace(), revision = 0, lang = "de", tab = "activity", stale = false;
    let submittedInput, announcedInput, drill, expandedPicture, picture;
    let sourceRows=[], lastLayout;
    let playback, name = "", pin = 0, query = "", historyKey = "", filter = "marks", limit = 32;
    let keyboardResize = 43, renderedFile, lastCodeRow, decorated = [], raf, openFrames = new Map(), marks = new Set();
    const t = key => PLVWords[key]?.[lang === "de" ? 0 : 1] ?? key;
    const say = (de,en) => lang === "de" ? de : en;
    const fname = f => !f ? "…" : f.name === "<module>" ? t("global") : f.classBody ? "class "+f.name :
        f.name==="<genexpr>"?say("Werte erzeugen","Generate items"):
        f.name==="<listcomp>"?say("Liste bilden","Build list"):
        f.name==="<dictcomp>"?say("Wörterbuch bilden","Build dictionary"):
        f.name==="<setcomp>"?say("Menge bilden","Build set"):f.name + "()";
    const lineLabel = n => t("line") + " " + n;
    const send = (action, data={}) => host.postMessage({action,revision,...data});
    const save = () => host.setState({selectedMode,level:$("level").value, size:$("size").value, inline:$("inline").checked, flow:$("flow").checked});
    let layout="code";
    let selectedMode=["learn","line","overview","detail"].includes(prefs.selectedMode)?prefs.selectedMode:"learn";
    const guided = () => trace.mode === "learn" && (!drill || !!drill.stops);
    const compact = () => $("level").value === "advanced";
    const labelValue = v => v ? value(v) : "∅";
    const operators = PLVPath.op;
    const logic=PLVLogicView.install({$,add,button,icon,pause,say,t,lineLabel,
        jump:at=>{tab="activity";drill=undefined;goto(at);(picture||$("code")).focus({preventScroll:true});}});
    function translate() {
        document.documentElement.lang = lang;
        all("[data-i]").forEach(n => { n.textContent = t(n.dataset.i); });
        all("[data-tip]").forEach(n => { n.title=t(n.dataset.tip); n.setAttribute("aria-label",n.title); });
        all("[data-aria]").forEach(n => n.setAttribute("aria-label",t(n.dataset.aria)));
        $("lang").value=lang;
    }
    function button(parent, text, action, cls="") {
        const b=add(parent,"button",cls,text); b.type="button"; b.onclick=action; return b;
    }
    function detail(parent,title,key,initial=false) {
        const d=add(parent,"details","frame"); d.open=openFrames.get(key) ?? initial;
        add(d,"summary","",title); d.ontoggle=()=>{if(d.isConnected){openFrames.set(key,d.open);}};
        return add(d,"div","frameContent");
    }
    function chain(parent, parts) {
        const route=add(parent,"div","route");
        parts.forEach((s,i)=>{ if(i) {add(route,"span","arrow","→");} add(route,"code",i===parts.length-1?"token result":"token",s); });
        return route;
    }
    function eventTitle(e) {
        if(e.kind==="line"){return lineLabel(e.line);}
        if(e.kind==="return" && frame(e)?.name==="<module>"){return t("moduleEnd");}
        return t(e.kind);
    }
    function goto(i) {
        pause();
        if(drill?.stops?.includes(i)){trace.seek(i);render();return;}
        drill=undefined;
        const round=guided() && trace.roundAt(i);
        if(round){drill=round;}
        else if(guided() && trace.lessonStep(trace.lessonOrdinal(i))!==i){
            const end=trace.lessonEndingAtOrAfter(i), group=trace.groups.get(end);
            drill=group && i>=group.start ? {start:group.start,end} : trace.substeps(end);
        }
        trace.seek(i);render();
    }
    function lastStop(){
        if(drill){return drill.end;}
        return guided() && trace.lessonCount ? trace.lessonStep(trace.lessonCount-1) : trace.steps.length-1;
    }
    function eventLink(parent,i,text) {
        const b=button(parent,"",()=>goto(i),"eventLink");
        const simple=guided() && tab==="activity";
        add(b,"span","stepId"+(simple?" localStep":""),simple?(i<trace.at?"←":"→"):"#"+(i+1));
        if(simple){b.title=t("lesson")+" "+(trace.lessonOrdinal(trace.lessonEndingAtOrAfter(i))+1);}
        add(b,"span","",text);return b;
    }
    const sourceView=PLVSource.create($("code"),(i,line,tokens)=>{
        const row=el("div","codeRow"); row.dataset.line=i+1;
        add(row,"span","ln",i+1);add(row,"span","glyph","");
        const text=add(row,"span","lineText"), chars=Array.from(line);
        let start=0;
        for(const [a,b,k] of tokens){
            if(a>start){text.append(chars.slice(start,a).join(""));}
            add(text,"span",k,chars.slice(a,b??chars.length).join(""));start=b??chars.length;
        }
        text.append(chars.slice(start).join(""));return row;
    });
    function readCode(file) {
        sourceRows=sourceView.open(trace,file);decorated=[];lastCodeRow=null;
        $("code").classList.toggle("longFile",sourceRows.length>=1000);
    }
    let visitSourceCount=-1;
    function updateVisits(){
        const open=!$("lineTools").hidden;
        $("findLine").hidden=!open && sourceRows.length<80 && trace.sources.size<2 && trace.steps.length<500;
        $("findLine").setAttribute("aria-expanded",String(open));
        if(!open){return [];}
        const files=$("visitFile"), line=$("visitLine"), current=files.value||renderedFile;
        if(visitSourceCount!==trace.sources.size){
            files.replaceChildren();
            for(const file of trace.sources.keys()){
                const item=add(files,"option","",basename(file));item.title=file;item.value=file;
            }
            files.value=current;files.hidden=trace.sources.size<2;
            visitSourceCount=trace.sources.size;
        }
        line.max=trace.sourceLines(files.value).length;
        const hits=line.validity.valid?trace.visits(files.value,line.valueAsNumber):[];
        const number=hits.indexOf(trace.at), count=hits.length;
        const pick=$("visitNumber");
        $("visitPick").hidden=pick.disabled=count<=1;
        pick.max=count||1;
        if(document.activeElement!==pick || pick.disabled){pick.value=number>=0?number+1:1;}
        $("visitCount").textContent=!count?t("visitEmpty"):
            (number>=0 && count>1?number+1+" / ":"")+count+say(" Treffer"," match"+(count===1?"":"es"));
        $("visitGo").disabled=!count;
        $("visitPrev").disabled=!count || hits[0]>=trace.at;
        $("visitNext").disabled=!count || hits.at(-1)<=trace.at;
        return hits;
    }
    function openVisits(n){
        if(!renderedFile){return;}
        if(playback){pause();render();}
        $("lineTools").hidden=false;
        $("visitFile").value=renderedFile;$("visitLine").value=n||1;
        updateVisits();$("visitLine").focus();$("visitLine").select();
        alignLineNote();
    }
    function closeVisits(){
        $("lineTools").hidden=true;updateVisits();
        ($("findLine").hidden?$("code"):$("findLine")).focus({preventScroll:true});
        alignLineNote();
    }
    function goVisit(direction){
        const selected=$("visitNumber").valueAsNumber||1;
        const hits=updateVisits();
        const at=direction<0?hits.findLast(i=>i<trace.at):direction>0?hits.find(i=>i>trace.at):hits[selected-1];
        if(at===undefined){return;}
        tab="activity";lastCodeRow=null;drill=undefined;goto(at);
    }
    $("findLine").onclick=()=>{if($("lineTools").hidden){openVisits(trace.current?.line);}else{closeVisits();}};
    $("closeVisits").onclick=closeVisits;
    $("lineTools").onsubmit=event=>{event.preventDefault();goVisit(0);};
    $("lineTools").onkeydown=event=>{if(event.key==="Escape"){event.preventDefault();closeVisits();}};
    $("visitLine").oninput=updateVisits;
    $("visitFile").onchange=()=>{$("visitLine").value=1;updateVisits();};
    $("visitPrev").onclick=()=>goVisit(-1);
    $("visitNext").onclick=()=>goVisit(1);
    $("code").addEventListener("click",ev=>{
        const number=ev.target.closest(".ln");
        if(number){openVisits(Number(number.parentElement.dataset.line));}
    });
    $("code").addEventListener("keydown",ev=>{
        if(ev.target===$("code") && !ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key==="g"){
            ev.preventDefault();openVisits(trace.current?.line);
        }
    });
    let anchoredRow, picturedEvent;
    // AST spans use UTF-8 bytes, DOM ranges use UTF-16 code units. A native
    // highlight keeps the syntax tokens and copy/paste text unchanged.
    function highlightPart(step,key="plv-part"){
        if(!globalThis.CSS?.highlights || !globalThis.Highlight){return;}
        CSS.highlights.delete(key);
        if(!step?.info.span || step.file!==renderedFile){return;}
        const [start,end]=step.info.span, last=step.info.endLine??step.line;
        const highlight=new Highlight();
        function boundary(line,offset){
            const walker=document.createTreeWalker(line,NodeFilter.SHOW_TEXT);
            let node;
            while((node=walker.nextNode())){
                if(offset<=node.length){return [node,offset];}
                offset-=node.length;
            }
        }
        for(let n=step.line;n<=last && n<=sourceRows.length;n++){
            const line=sourceRows[n-1]?.querySelector(".lineText");
            if(!line){continue;}
            const text=line.textContent;
            const left=n===step.line?PLVTravel.column(text,start):0;
            const right=n===last?PLVTravel.column(text,end):text.length;
            if(!(left<right)){continue;}
            const range=document.createRange();
            range.setStart(...boundary(line,left));range.setEnd(...boundary(line,right));
            highlight.add(range);
        }
        if(highlight.size){CSS.highlights.set(key,highlight);}
    }
    // Keep orientation through a jump. Deep stacks stay on one line until
    // opened, and each name navigates to this particular invocation.
    function callPath(e,expand=false){
        const nav=$("callPath"), stack=e?.stack||[];
        nav.replaceChildren();nav.hidden=stack.length<2;
        if(nav.hidden){return;}
        nav.classList.toggle("expanded",expand);
        const count=stack.length;
        const levels=new Map();
        stack.forEach((f,n)=>{
            const key=f.file+"\0"+f.name;
            levels.set(key,(levels.get(key)||0)+1);
            if(n===1 && count>4){
                const toggle=button(nav,expand?"−":"+"+(count-3),()=>{callPath(e,!expand);nav.querySelector(".pathToggle")?.focus();},"pathToggle");
                toggle.setAttribute("aria-expanded",String(expand));
                toggle.title=expand?say("Pfad kürzen","Shorten path"):say("Alle Aufrufe zeigen","Show all calls");
            }
            if(!expand && count>4 && n>0 && n<count-2){return;}
            const current=n===count-1, at=trace.entries.get(f.id);
            const repeated=stack.some((other,i)=>i!==n && other.name===f.name && other.file===f.file);
            const label=fname(f)+(repeated?" · "+levels.get(key):"");
            if(n){add(nav,"span","pathArrow","→").setAttribute("aria-hidden","true");}
            const linked=Number.isInteger(at) && at!==trace.at;
            const node=linked?button(nav,label,()=>goto(at),"pathFrame"):add(nav,"span","pathFrame",label);
            if(current){node.setAttribute("aria-current","step");}
            if(!current){add(node,"span","pausedAt"," · "+f.line);}
            node.title=(linked?say("Zum Beginn dieses Aufrufs","Back to this call’s start")+" · ":"")+basename(f.file)+" · "+lineLabel(f.line);
        });
        if(!expand){nav.scrollLeft=nav.scrollWidth;}
    }
    function alignLineNote(){
        if(!picture || layout!=="code"){return;}
        const rail=$("noteRail"), pointer=$("notePointer");
        const bounds=rail.getBoundingClientRect(), row=anchoredRow?.getBoundingClientRect();
        const y=row ? row.top-bounds.top+row.height/2 : 0;
        const top=Math.max(0,Math.min(row ? row.top-bounds.top : 0,rail.clientHeight-picture.offsetHeight));
        picture.style.top=top+"px";
        pointer.hidden=!row || y<0 || y>=rail.clientHeight;
        pointer.style.top=y+"px";
    }
    $("code").addEventListener("scroll",alignLineNote,{passive:true});
    const noteSize=new ResizeObserver(alignLineNote);
    noteSize.observe($("noteRail"));
    noteSize.observe($("lineNote"));
    function code(e, visual, group) {
        highlightPart();
        highlightPart(undefined,"plv-waiting");
        callPath(visual?e:null);
        const note=$("lineNote"), rail=$("noteRail");
        const previousScroll=picture && picturedEvent===e ? picture.scrollTop : 0;
        picture=undefined;
        // Put the reusable note back before a file switch replaces the source rows.
        if(note.parentNode!==rail){rail.append(note);}
        note.replaceChildren();
        const f=e?.file || e?.info.file || trace.sources.keys().next().value;
        const zone=$("code");
        for(const row of decorated){row.className="codeRow";row.children[1].textContent="";row.querySelector(".inlineVal")?.remove();}
        decorated=[];
        if(f!==renderedFile || (!sourceRows.length && trace.sources.has(f))){readCode(f);renderedFile=f;}
        function style(line,cls,sign){
            const row=sourceRows[line-1];if(!row){return;}
            row.classList.add(cls); row.children[1].textContent=sign; decorated.push(row);return row;
        }
        // In the learning view the next pause can be the caller's condition,
        // even though Python does not emit a second line event on returning.
        let next;
        if(guided()){
            const at=drill?.stops?drill.stops[drill.stops.indexOf(trace.at)+1]:trace.lessons[trace.lessonOrdinal()+1];
            const folded=!drill && trace.groups.get(at);
            next=trace.steps[folded?folded.rounds[0]:at];
        }else{next=trace.nextLine();}
        const here=frame(e), caller=e?.stack.at(-2), entry=trace.steps[trace.entries.get(here?.id)];
        const where=entry?.stack.at(-2)?.id===caller?.id?entry?.info.invocation?.at:undefined;
        const following=next && (next.file||next.info.file)===f && next.line!==e?.line?next.line:undefined;
        sourceView.prepare([e?.line,following,caller?.file===f?where?.[0]:null],e?.kind==="branch"?e.info.skip:null,e?.line);
        if(following){style(following,"upcoming","◦");}
        if(caller?.file===f && where){
            const [line,a,endLine,b]=where;
            if(line!==e.line){style(line,"waitingCall",e.kind==="return"?"↩":"…");}
            highlightPart({file:f,line,info:{span:[a,b],endLine}},"plv-waiting");
        }
        const row=style(e?.line,"active",e?.kind==="branch" ? (e.info.taken?"✓":"×") : e?.kind==="call"?"↳":"▶");
        if(row && e && $("inline").checked && !group){
            const locals=frame(e)?.vars||{}, names=row.children[2].textContent.match(/[\p{L}_][\p{L}\p{N}_]*/gu)||[];
            const text=[...new Set(names)].filter(n=>Object.hasOwn(locals,n)).map(n=>n+" = "+value(locals[n])).slice(0,4);
            if(text.length){add(row,"span","inlineVal",text.join(" · "));}
        }
        anchoredRow=row;
        if(visual){
            picture=note;
            if(layout==="below"){if(row){row.after(note);}else{zone.append(note);}}
            if(row && layout==="code"){
                const back=button(picture,lineLabel(group?.line??e.line),()=>{
                    row.scrollIntoView({block:"nearest",inline:"nearest"});
                    zone.focus({preventScroll:true});
                },"noteLine");
                back.title=say("Markierte Codezeile anzeigen","Show highlighted source line");
            }
            if(row){drawAtCode(picture,e,group);}
            else{drawActivity(e,picture);}
            logic.decorate(picture,guided());
            picture.scrollTop=previousScroll;
        }
        picturedEvent=e;
        const arrangement=visual?layout:"split";
        if(row && (row!==lastCodeRow || lastLayout!==arrangement)){
            const r=row.getBoundingClientRect(), z=zone.getBoundingClientRect();
            const end=arrangement==="below" ? note.getBoundingClientRect().bottom : r.bottom;
            if(r.top<z.top || end>z.bottom){zone.scrollTop+=r.top-z.top-(arrangement==="below"?24:zone.clientHeight/3);}
            lastCodeRow=row;lastLayout=arrangement;
        }
        alignLineNote();
        $("sourceFile").textContent=basename(f);$("sourceFile").title=f||"";
        updateVisits();
        $("depth").textContent=t("depth")+" "+Math.max(0,(e?.stack.length || 1)-1);
    }
    function branch(parent,e) {
        if(typeof e.info.taken!=="boolean"){add(parent,"p","hint",t("unavailable"));return;}
        const line=add(parent,"div","flowLine");
        add(line,"span","node",e?.info.expr||"…");add(line,"span","arrow","→");
        const taken=e.info.taken;
        add(line,"span","node chosen","✓ "+(taken?(e.info.suite==="elif"?"elif":t("then")):t(e.info.alternative||"alternative")));
        if(e.info.skip?.length && e.info.skip[1]>e.line){
            const start=Math.max(e.info.skip[0],e.line+1), last=e.info.skip[1];
            add(parent,"div","hint",t("derived")+" · "+t("skipped")+" · "+lineLabel(start===last?start:start+"–"+last));
        }
    }
    function loopPanel(parent,loop,e) {
        if(!loop){return;}
        const card=add(parent,"div",guided()?"loopContext":"card"), ended=e.kind==="loop_end";
        if(!guided() || loop.count>0){add(card,"h3","",t("count")+" "+loop.count+(loop.total!=null?" / "+loop.total:"")+" · "+lineLabel(loop.line));}
        if(loop.range && loop.total!=null && loop.total>0){
            const strip=add(card,"div","loopStrip"), [start,,step]=loop.range;
            const now=loop.count-1, low=Math.max(0,Math.min(loop.total-9,now-4)), high=Math.min(loop.total,low+9);
            if(low>0){add(strip,"span","muted","…");}
            for(let i=low;i<high;i++){
                const current=i===now && !ended;
                add(strip,"span","cell "+(current?"now":i<loop.count?"past":""),(current?"▶ ":i<loop.count?"✓ ":"")+String(BigInt(start)+BigInt(i)*BigInt(step)));
            }
            if(high<loop.total){add(strip,"span","muted","…");}
        }
        const finished=ended && e.info.reason!=="break"?loop.count:Math.max(0,loop.count-1);
        const facts=[finished+" "+t("completed")];
        if(loop.total!=null && !ended){facts.push(t("derived")+" · "+Math.max(0,loop.total-loop.count)+" "+t("pending"));}
        if(loop.target && loop.current!==undefined){facts.push(loop.target+" = "+loop.current);}
        if(!guided()){add(card,"p","hint",facts.join(" · "));}
        if(ended && !guided()){add(card,"p","",e.info.reason==="break"?t("breakEnd"):loop.total===0?t("emptyRange"):e.info.reason==="false"?t("falseLoop"):t("exhausted"));}
        if(e.kind==="return" && !guided()){add(card,"p","",t("early"));}
        if(loop.range && !compact() && !guided()){add(card,"p","hint",t("rangeConcept"));}
        const visits=[];
        for(let i=trace.at;i>=0 && visits.length<12;i--){
            const v=trace.steps[i];
            if(frame(v)?.id!==frame(e)?.id || v.info.loop!==loop.line){continue;}
            if(v.kind==="loop_start"){break;}
            if(v.kind==="iteration" && v.info.progress){visits.push(i);}
        }
        if(guided() && !ended && !["return","unwind"].includes(e.kind)){
            const targets=trace.loopTargets(loop);
            if(targets.next!==undefined || targets.end!==undefined){
                const actions=add(card,"div","fields");
                if(targets.next!==undefined){button(actions,t("nextRound"),()=>goto(targets.next));}
                if(targets.end!==undefined){button(actions,t("loopExit"),()=>goto(targets.end));}
            }
        }
        if(visits.length && !guided()){
            const list=detail(card,t("visits"),"iterations");
            for(const i of visits.reverse()){
                const v=trace.steps[i], fragments=[];
                for(let j=i+1;j<=trace.at;j++){
                    const s=trace.steps[j];
                    if(frame(s)?.id===frame(v)?.id && s.info.loop===loop.line && ["iteration","loop_end","loop_start"].includes(s.kind)){break;}
                    if(s.kind==="output"){fragments.push(s.info.text);}
                    if(s.kind==="return" && frame(s)?.id===frame(v)?.id){fragments.push("return "+value(s.value));break;}
                }
                eventLink(list,i,t("count")+" "+v.info.progress.count+(v.value?" · "+value(v.value):"")+
                    (fragments.length?" → "+fragments.join("").trim().slice(0,90):""));
            }
        }
    }
    function description(e) {
        const i=e.info,f=frame(e),who=fname(f),v=value(e.value);
        switch(e.kind){
            case "module":return say("Python beginnt mit ","Python starts executing ")+basename(e.file)+".";
            case "call":return say("Für diesen Aufruf entsteht ein eigener Bereich für Parameter und lokale Variablen.","This call creates its own scope for parameters and local variables.");
            case "line":return say("Python erreicht diese Zeile in ","Python reaches this line in ")+who+".";
            case "branch":return say("Die Bedingung ist ","The condition is ")+t(i.taken?"yes":"no")+".";
            case "return":return f?.name==="<module>"?t("moduleEnd"):who+say(" gibt "," returns ")+v+".";
            case "exception":return t("caughtHint");
            case "answer":return t("noInputAgain");
            case "assign":return i.expr+say(" wurde in dieser Zeile zugewiesen."," was assigned on this line.");
            case "delete":return say("Python hat del ausgeführt für ","Python executed del for ")+i.expr+".";
            case "value":return i.expr+say(" hat hier den Wert "," has the value ")+v+".";
            case "calc":case "compare":case "result":return i.expr+say(" ergibt "," evaluates to ")+v+".";
            case "operand":return t("operand")+" "+i.part+" / "+i.total+" · "+i.operator.toLowerCase();
            case "iteration":return i.target?i.target+say(" erhält "," receives ")+v+".":say("Der Schleifenrumpf wird betreten.","The loop body is entered.");
            case "input":return i.prompt||t("prompt");
            case "output":return i.channel;
            case "break":return say("Python erreicht die break-Anweisung.","Python reaches the break statement.");
            case "continue":return say("Python erreicht die continue-Anweisung.","Python reaches the continue statement.");
            default:return "";
        }
    }
    function drawProblem(card,e){
        const i=e.info, file=e.file||i.file;
        const first=trace.steps[i.failureStep];
        const origin=first?.kind==="exception" && first.info.error===i.error && first.file===file && first.line===e.line?first:null;
        const explanation=PLVLesson.errorHelp(origin?.info??i,lang);
        if(origin?.stack.length>1){
            const path=add(card,"div","faultPath");
            const frames=origin.stack;
            for(const f of frames.slice(-4)){
                if(path.childElementCount){add(path,"span","arrow","→");}
                else if(frames.length>4 || origin.cut){add(path,"span","arrow","…");}
                add(path,"span","",fname(f)+" · "+lineLabel(f.line));
            }
        }
        const attempt=origin?.info.attempt??i.attempt;
        const [left,right]=attempt?.operands||[];
        const byZero=attempt && ["Mod","Div","FloorDiv"].includes(attempt.op) && i.diagnosis==="ZeroDivisionError" &&
            ["int","float"].includes(right?.type) && ["0","0.0","-0.0"].includes(right.value);
        if(byZero){
            const operation=left.value+" "+operators[attempt.op]+" "+right.value;
            add(card,"p","lessonText",say("Bei "+operation+" ist der Teiler 0. Python kann damit "+(attempt.op==="Mod"?"keinen Rest berechnen.":"nicht teilen."),
                "In "+operation+" the divisor is zero. Python cannot "+(attempt.op==="Mod"?"find a remainder.":"divide by zero.")));
        }else{add(card,"p","lessonText",explanation.why);}
        const source=trace.sourceLines(file)[e.line-1];
        if(source!==undefined){
            const snippet=add(card,"pre","stepCode fault");
            if(Number.isInteger(i.column)){
                const chars=Array.from(source);
                const index=n=>{
                    if(i.unit!=="utf8"){return n;}
                    let bytes=0,at=0;
                    while(at<chars.length && bytes<n){bytes+=new TextEncoder().encode(chars[at++]).length;}
                    return at;
                };
                const a=index(i.column), b=i.endColumn==null?a+1:Math.max(a+1,index(i.endColumn));
                snippet.append(chars.slice(0,a).join(""));add(snippet,"mark","",chars.slice(a,b).join("")||"▏");snippet.append(chars.slice(b).join(""));
            }else{snippet.textContent=source;}
        }
        const at=origin?i.failureStep:e.kind==="exception"?trace.at:-1;
        if(at>=0){
            const observed=[];
            for(let j=at-1;j>=0;j--){
                const step=trace.steps[j];
                if(step.file!==file || step.line!==e.line || frame(step)?.id!==frame(trace.steps[at])?.id || ["line","exception"].includes(step.kind)){break;}
                if(step.value && step.info.expr && step.info.expr!==value(step.value) &&
                    !["Constant","SignedNumber"].includes(step.info.sourceKind)){observed.unshift(step);}
                if(observed.length===4){break;}
            }
            if(observed.length){
                add(card,"strong","micro",say("Vor dem Fehler gelesen","Values read before the error"));
                const list=add(card,"div","faultValues");
                for(const step of observed){add(list,"code","token",step.info.expr+" = "+PLVLesson.readable(step.value,step,lang));}
            }
        }
        add(card,"strong","micro",say("Das kannst du prüfen","What to check"));
        if(byZero && /^[\p{L}_][\p{L}\p{N}_]*$/u.test(right.expr)){
            add(card,"p","",say("Verfolge, woher "+right.expr+" die 0 bekommt. Prüfe vor der Rechnung, ob "+right.expr+" ungleich 0 ist, und lege fest, was sonst passieren soll.",
                "Trace how "+right.expr+" got the value 0. Check that it is nonzero before calculating, and decide what to do otherwise."));
            add(card,"code","exampleCheck","if "+right.expr+" != 0:");
        }else{add(card,"p","",explanation.check);}
        if(i.message){const original=detail(card,say("Pythons Meldung","Python’s message"),"diagnostic");add(original,"pre","stepCode",i.error+" · "+i.message);}
        if(e.kind==="error" && at>=0){eventLink(card,at,say("Zur Stelle, an der der Fehler entstand","Jump to the original failure"));}
        if(guided()){inspectButton(card);}
    }
    function inspectButton(card){
        let range;
        if(drill?.stops){
            const nth=drill.stops.indexOf(trace.at);
            range={start:nth>0?drill.stops[nth-1]+1:drill.firstRaw,end:trace.at,parent:drill};
        }else{range=trace.substeps();}
        if(range.start<range.end){
            button(card,t("inspectStep")+" ("+(range.end-range.start+1)+")",()=>enterDrill(range),"inspectStep");
        }
    }
    function enterDrill(range, at=range.start){
        pause();drill=range;trace.seek(at);render();$("exitDrill").focus();
    }
    let sampleAt,sampleNumber=0;
    function streamGroup(card,group){
        const {consumer,target,source}=group.stream, total=group.rounds.length;
        if(sampleAt!==group){sampleAt=group;sampleNumber=0;}
        add(card,"h3","",say(total+" Werte für "+consumer+"()",total+" values for "+consumer+"()"));
        add(card,"p","lessonText",say("Für jeden Eintrag aus "+source+" berechnet Python einen Wert. "+consumer+" erhält die Werte nacheinander.",
            "Python computes one value per item from "+source+". "+consumer+" receives the values one at a time."));
        const result=trace.steps[group.end+1], inputs=result.info.builtin?.args;
        const strip=add(card,"div","streamValues");
        const numeric=consumer==="sum" && inputs?.length===1 && result.value?.type==="int" &&
            group.rounds.every(i=>trace.steps[i].value.type==="int");
        const chips=new Map();
        const joiner=numeric?"+":"·";
        function showValues(selected){
            // A value selected by number must remain visible between the
            // endpoints. Keep the existing buttons while navigating by Tab.
            if(!chips.has(selected)){
                strip.replaceChildren();chips.clear();
                const indexes=total<=6?group.rounds.map((_,n)=>n):
                    [0,Math.max(1,Math.min(selected,total-2)),total-1];
                for(const [j,n] of indexes.entries()){
                    if(j && n>indexes[j-1]+1){
                        add(strip,"span","muted",joiner);add(strip,"span","muted","…");
                    }
                    if(j){add(strip,"span","muted",joiner);}
                    const step=trace.steps[group.rounds[n]], out=PLVLesson.readable(step.value,step,lang);
                    const chip=button(strip,out.length>24?out.slice(0,21)+"…":out,()=>show(n),"sampleChip");
                    chip.title=say("Wert ","Value ")+(n+1)+" · "+out;
                    chip.setAttribute("aria-label",chip.title);
                    chips.set(n,chip);
                }
                if(numeric){add(strip,"strong","streamTotal","→ "+result.value.value);}
            }
            for(const [k,btn] of chips){btn.setAttribute("aria-pressed",String(k===selected));}
        }
        const nav=add(card,"div","sampleNav"), prev=button(nav,"‹",()=>show(sampleNumber-1));
        nav.hidden=total<=6;
        prev.setAttribute("aria-label",say("Vorheriger Wert","Previous value"));
        const label=add(nav,"label","roundPicker",say("Wert","Value"));
        const number=add(label,"input");number.type="number";number.step="1";number.min=1;number.max=total;number.required=true;
        add(label,"span","",say("von ","of ")+total);
        const next=button(nav,"›",()=>show(sampleNumber+1));
        next.setAttribute("aria-label",say("Nächster Wert","Next value"));
        const sample=add(card,"div","streamSample");
        sample.setAttribute("aria-live","polite");
        function show(n){
            if(n<0 || n>=total){return;}
            sampleNumber=n;number.value=n+1;prev.disabled=!n;next.disabled=n===total-1;
            showValues(n);
            sample.replaceChildren();
            const at=group.rounds[n], step=trace.steps[at], vars=frame(step).vars;
            if(Object.hasOwn(vars,target)){add(sample,"code","streamInput",target+" = "+PLVLesson.readable(vars[target],step,lang));}
            const rows=PLVPath.compute(trace,at,lang,group.starts[n]);
            if(rows.length){drawCalculation(sample,rows);}
            const value=PLVLesson.readable(step.value,step,lang);
            if(!rows.length || rows.at(-1).output!==value && rows.at(-1).output!==step.value?.value){
                chain(sample,[group.stream.element,value]);
            }
        }
        number.onchange=()=>{if(number.reportValidity()){show(number.valueAsNumber-1);}};
        number.onkeydown=ev=>{if(ev.key==="Enter" && number.reportValidity()){show(number.valueAsNumber-1);}};
        show(sampleNumber);
        button(card,say("Einzelschritte für diesen Wert","Substeps for this value"),()=>{
            const at=group.rounds[sampleNumber];
            enterDrill({start:group.starts[sampleNumber],end:at,returnTo:group.end});
        },"inspectStep");
        button(card,t("allSubsteps"),()=>enterDrill(trace.substeps(group.end)),"inspectStep");
    }
    function drawRoundGroup(parent,group){
        const {rounds,line,end}=group, first=trace.steps[rounds[0]], last=trace.steps[rounds.at(-1)];
        const card=add(parent,"article","card focus");
        if(parent!==picture){add(card,"div","micro",lineLabel(line)+" · "+fname(frame(first)));}
        if(group.stream){streamGroup(card,group);return;}
        add(card,"h3","",say("Durchläufe ","Iterations ")+first.info.progress.count+"–"+last.info.progress.count);
        const expr=first.info.expr, target=first.info.target;
        add(card,"p","lessonText",target?say("In diesen "+rounds.length+" Runden erhält "+target+" nacheinander Werte aus "+expr+".",
            "Across these "+rounds.length+" iterations, "+target+" takes successive values from "+expr+"."):
            say("In jeder dieser "+rounds.length+" Runden war die Bedingung „"+expr+"“ erfüllt.",
                "The condition “"+expr+"” was true in each of these "+rounds.length+" iterations."));
        const range={start:Math.min(group.start,trace.substeps(end).start),end};
        const {diff,roles,skipped,entries,before,after}=PLVPath.rounds(trace,group,lang);
        if(diff.length){
            for(const item of diff.slice(0,2)){
                resultBand(card,{name:item.key,old:item.prev?PLVLesson.readable(item.prev,before,lang):undefined,
                    value:PLVLesson.readable(item.next,after,lang)},say("Vorher → nachher","Before → after"));
            }
            if(diff.length>2){
                const values=detail(card,say("Weitere Änderungen","More changes"),"roundChanges");
                displayDiff(values,diff.slice(2),before,after);
            }
        }
        function openRound(index){
            enterDrill(trace.roundRoute(group,index));
        }
        const sample=add(card,"div","roundSample");
        add(sample,"small","sampleLabel",rounds.length===entries.length?say("Runde zum Öffnen auswählen","Select an iteration to explore"):
            say("Beispiele · zum Öffnen auswählen","Examples · select to explore"));
        for(const entry of entries){
            const item=button(sample,"",()=>openRound(entry.n),"roundRow");
            add(item,"span","sampleNumber",t("count")+" "+entry.count);
            if(entry.variable){add(item,"code","",entry.variable);}
            if(entry.jumped){add(item,"span","roundJump","continue");}
            if(entry.values.length){add(item,"code","roundResult",entry.values.join(" · "));}
            else if(entry.output){add(item,"code","roundResult",say("Ausgabe ","Output ")+entry.output);}
            add(item,"span","chevron","›").setAttribute("aria-hidden","true");
        }
        for(const role of roles.slice(0,2)){
            add(card,"p","roundDecision",role.expr+" · "+role.yes+" × "+t("yes")+" · "+role.no+" × "+t("no"));
        }
        if(skipped){add(card,"p","roundDecision",say("continue hat "+(skipped===1?"einmal":skipped+"-mal")+" den Rest der Runde übersprungen.",
            "continue skipped the rest of the iteration "+(skipped===1?"once":skipped+" times")+"."));}
        const label=rounds.length>entries.length?add(card,"label","roundPicker",say("Einzelnen Durchlauf ansehen","Explore an iteration")):null;
        if(label && rounds.length<=20){
            const select=add(label,"select");
            add(select,"option","",say("Durchlauf auswählen …","Choose an iteration …")).value="";
            for(const at of rounds){
                const s=trace.steps[at];
                add(select,"option","",t("count")+" "+s.info.progress.count+(s.value?" · "+target+" = "+PLVLesson.readable(s.value,s,lang):"")).value=at;
            }
            select.onchange=()=>{if(select.value!==""){openRound(rounds.indexOf(Number(select.value)));}};
        }else if(label){
            const number=add(label,"input");number.type="number";number.step="1";
            number.min=first.info.progress.count;number.max=last.info.progress.count;number.value=number.min;number.required=true;
            button(card,say("Durchlauf öffnen","Open iteration"),()=>{
                if(number.reportValidity()){openRound(number.valueAsNumber-Number(number.min));}
            });
        }
        button(card,t("inspectStep"),()=>enterDrill(range),"inspectStep").title=t("microStep")+" 1 / "+(end-range.start+1);
    }
    function textPieces(card,story){
        const list=add(card,"ol","pieceList");
        function show(parent,part){
            const row=add(parent,"li");
            let label=row;
            if(part.note){
                const lookup=add(row,"details");
                label=add(lookup,"summary");add(lookup,"p","hint",part.note);
                if(part.slice?.cells?.length){drawCharacters(lookup,part.slice);}
            }
            add(label,"code","",part.expr);add(label,"span","arrow"," → ");add(label,"code","pieceValue",part.value);
        }
        story.parts.slice(0,5).forEach(part=>show(list,part));
        if(story.parts.length>5){
            const rest=detail(card,say("Weitere Textstücke","More pieces")+" ("+(story.parts.length-5)+")","textParts-"+trace.at);
            const tail=add(rest,"ol","pieceList");tail.start=6;
            story.parts.slice(5).forEach(part=>show(tail,part));
        }
        const result=add(card,"div","joinedText");
        add(result,"span","pointLabel",story.binding?say("Gespeichert in ","Stored in ")+story.binding:say("Zusammengesetzter Text","Joined text"));
        add(result,"code","",story.result);
    }
    function sliceCells(card,meta){
        if(!meta.cells?.length){return;}
        const body=detail(card,say("Zeichen und Positionen","Characters and positions"),"slice-"+trace.at);
        drawCharacters(body,meta);
    }
    function drawCharacters(body,meta){
        add(body,"small","hint",say("Die Positionen im ursprünglichen Text zählen ab 0.","Positions in the original text start at 0."));
        const strip=add(body,"div","loopStrip");
        for(const [index,char] of meta.cells){
            const cell=add(strip,"span","cell");
            add(cell,"small","","["+index+"] ");add(cell,"code","",char);
        }
        if(meta.count>meta.cells.length){add(strip,"small","hint","+"+(meta.count-meta.cells.length));}
    }
    function outputValue(e){
        const text=guided()?trace.outputText():e.info.text;
        if(text==="\n"){return say("Zeilenumbruch","Line break");}
        return text && !text.trim()?JSON.stringify(text):text;
    }
    function indexStrip(parent,story){
        const m=story.index, pos=m?.position, n=m?.length;
        if(!Number.isInteger(pos) || !Number.isInteger(n) || n<1){return;}
        const strip=add(parent,"div","indexStrip");
        strip.setAttribute("role","list");
        strip.setAttribute("aria-label",say("Positionen in ","Positions in ")+m.base);
        const start=Math.max(0,Math.min(n-7,pos-3)), end=Math.min(n,start+7);
        const source=trace.current.heap[m.ref];
        if(start){add(strip,"small","muted","…");}
        for(let k=start;k<end;k++){
            const cell=add(strip,"span","indexCell"+(k===pos?" selectedIndex":""));
            cell.setAttribute("role","listitem");
            if(k===pos){cell.setAttribute("aria-current","true");}
            add(cell,"span","",k===pos?"▶ "+k:k);
            const item=source?.items[k];
            const shown=item?.[0]?.value===String(k)?value(item[1]):m.chars?.[k];
            if(shown!==undefined){
                add(cell,"code","",shown.length<=14?shown:Array.from(shown).slice(0,12).join("")+"…");
            }
        }
        if(end<n){add(strip,"small","muted","…");}
    }
    function drawStory(card,story){
        if(story.index){indexStrip(card,story);}
        if(story.parts){textPieces(card,story);}
        const list=story.route.length?add(card,"ol","storyRoute"):null;
        for(const item of story.route){
            const row=add(list,"li");
            add(row,"span","storyLabel",item.label);add(row,"code","",item.text);
            if(item.note){add(row,"small","hint",item.note);}
        }
        if(story.slice){sliceCells(card,story.slice);}
        filterExamples(card,story);
        if(story.details?.length){
            const more=detail(card,say("Warum kommt dieser Wert heraus?","Why this value?"),"why-"+trace.at);
            for(const line of story.details){add(more,"p","",line);}
        }
    }
    function filterExamples(card,story){
        if(story.collectionPlan){
            const samples=PLVPath.collectionCalls(trace,trace.at,lang);
            if(samples.length){
                add(card,"p","sampleLabel",say("Je Aufrufstelle ein Beispiel","One example per call site"));
                drawCalculation(card,samples);
            }
        }
        if(!story.examples?.length){return;}
        const body=detail(card,say("Was passiert mit den einzelnen Werten?","What happens to individual items?"),"filter-"+trace.at);
        for(const example of story.examples){chain(body,[example.item,example.check,example.outcome]);}
    }
    function followingLocation(e){
        if(e.kind==="branch" && e.info.inline && e.info.taken){
            const next=drill?.stops?drill.stops[drill.stops.indexOf(trace.at)+1]:trace.lessons[trace.lessonOrdinal()+1];
            const step=trace.steps[next];
            if(step?.file===e.file && step.line===e.line && frame(step)?.id===frame(e)?.id){return next;}
            return;
        }
        for(let at=trace.at+1;at<trace.steps.length;at++){
            const next=trace.steps[at];
            if(["error","exception","exit_request","return","unwind"].includes(next.kind)){return;}
            if((next.kind==="line" || next.kind==="call") && (next.line!==e.line || next.file!==e.file || frame(next)?.id!==frame(e)?.id)){
                if(guided() && next.kind==="line"){
                    const end=trace.lessonEndingAtOrAfter(at);
                    for(let j=at+1;j<=end;j++){
                        const step=trace.steps[j];
                        if(step.file!==next.file || step.line!==next.line || frame(step)?.id!==frame(next)?.id || step.kind==="line"){return at;}
                    }
                    if(end>=at){return end;}
                }
                return at;
            }
        }
    }
    function nextLocation(card,e){
        if(!["branch","break","continue","loop_end"].includes(e.kind)){return;}
        const at=followingLocation(e);
        if(at===undefined){return;}
        const next=trace.steps[at], file=next.file!==e.file ? basename(next.file)+" · " : "";
        eventLink(card,at,say("Weiter in ","Next at ")+file+lineLabel(next.line)+" · "+fname(frame(next)));
    }
    function resultBand(parent,binding,caption){
        const band=add(parent,"div","resultBand");
        add(band,"span","",caption??(binding.created?say("Neue Variable","New variable"):
            binding.old!==undefined?say("Wert aktualisiert","Value updated"):say("Gespeichert","Stored")));
        const values=add(band,"div","bandValues");
        add(values,"code","",binding.name);
        add(values,"span","",binding.old!==undefined?"·":"=");
        if(binding.old!==undefined){
            add(values,"code","oldValue",binding.old);
            add(values,"span","", "→");
        }
        add(values,"code","newValue",binding.value);
    }
    function drawCalculation(parent,rows){
        if(!rows.length){return;}
        const group=add(parent,"div","calculation");
        const list=add(group,"ol","calculationRows");
        const order=new Map(), rendered=new Map();
        rows.forEach((r,n)=>{if(r.step){order.set(r.step,n);}});
        function formula(body,r,n){
            const input=add(body,"code","mathInput");
            if(!r.fragments){input.textContent=r.input;return [];}
            const linked=[];
            for(const fragment of r.fragments){
                if(typeof fragment==="string"){input.append(fragment);continue;}
                const from=order.get(fragment.source);
                if(from===undefined || from>=n){input.append(fragment.text);continue;}
                linked.push(from);
                const types={list:["Liste","list"],str:["Text","text"],dict:["Wörterbuch","dictionary"],tuple:["Tupel","tuple"],
                    set:["Menge","set"],map:["Werte","items"],filter:["Werte","items"],range:["Bereich","range"]};
                const label=Object.hasOwn(types,fragment.type)?say(...types[fragment.type]):say("Wert","value");
                const short=fragment.text.length<=24 && (fragment.source.value?.value!==undefined ||
                    ["list","tuple","set","dict"].includes(fragment.type) && !fragment.text.includes("…") && !fragment.text.includes("↗"));
                const chip=add(input,"span","inputLink");
                const desc=label+say(" aus Rechnung "," from calculation ")+(from+1);
                chip.title=desc+" · "+fragment.text;
                if(short){chip.textContent=fragment.text;chip.setAttribute("aria-label",chip.title);}
                else{
                    chip.classList.add("namedLink");chip.setAttribute("aria-label",chip.title);
                    chip.append(label+say(" aus "," from "));add(chip,"span","linkNumber",from+1);
                }
            }
            return linked;
        }
        function answer(row,r){
            const output=add(row,"code","mathOutput"+(r.output==="False"?" negative":""));
            const cells=r.cells;
            if(!cells?.items.length){output.textContent=r.output;return;}
            output.classList.add("pieceList");
            output.append(cells.tuple?"(":"[");
            cells.items.forEach((text,n)=>{
                if(n){output.append(", ");}
                const empty=text==="''", cell=add(output,"span","piece"+(empty?" emptyPiece":""),text);
                cell.title=say("Position ","Index ")+n+(empty?say(" · leerer Text"," · empty string"):"");
                if(empty){cell.setAttribute("aria-label",cell.title);}
            });
            if(cells.more){output.append(", …");}
            else if(cells.tuple && cells.items.length===1){output.append(",");}
            output.append(cells.tuple?")":"]");
        }
        function rowAt(n,where){
            const r=rows[n];
            const item=add(where,"li","calculationItem");
            rendered.set(n,item);
            const hasInfo=r.note || r.details?.length || (r.expr && r.expr!==r.input);
            const details=hasInfo?add(item,"details","mathMore"):null;
            const row=add(details??item,details?"summary":"div","mathRow");
            add(row,"span","mathNumber",n+1);
            const body=add(row,"div","mathMain");
            const label=add(body,"span","mathLabel",r.brief||r.label);
            if(r.count>1){add(label,"span","repeatTag","× "+r.count).title=say("Aufrufe an dieser Stelle","Calls at this site");}
            if(r.brief){item.classList.add("explainedCall");}
            const linked=formula(body,r,n);
            if(r.values){add(body,"small","mathOrigins",r.values);}
            add(row,"span","mathArrow","→");
            answer(row,r);
            if(details){
                add(row,"span","mathToggle","⌄").setAttribute("aria-hidden","true");
                const info=add(details,"div","mathInfo");
                if(r.expr && (r.expr!==r.input || r.fragments)){add(info,"code","mathSource",r.expr);}
                if(r.note && r.note!==r.brief){add(info,"p","",r.note);}
                for(const text of r.details||[]){add(info,"p","",text);}
                if(r.input.length>100 && r.fragments){add(info,"code","mathSource",r.input);}
            }
            if(r.step?.info.span){
                const mark=active=>{
                    for(const k of linked){rendered.get(k)?.classList.toggle("feedsCall",active);}
                    highlightPart(active?r.step:undefined);
                };
                const show=()=>mark(true);
                item.onmouseenter=show;item.addEventListener("focusin",show);
                item.onmouseleave=()=>{if(!item.contains(document.activeElement)){mark(false);}};
                item.addEventListener("focusout",()=>{if(!item.matches(":hover")){mark(false);}});
                if(!details){row.tabIndex=0;}
            }
        }
        if(rows.length<=4){rows.forEach((_,n)=>rowAt(n,list));}
        else{
            // A long method chain should still show the producer of its
            // final result (e.g. split immediately before len).
            const linkedTail=rows.at(-1).fragments?.some(p=>p.source && p.source===rows.at(-2).step);
            const firstHidden=linkedTail?1:2, tail=linkedTail?rows.length-2:rows.length-1;
            rowAt(0,list);if(!linkedTail){rowAt(1,list);}
            const mid=add(list,"li","mathGap"), reveal=add(mid,"details","");
            const omitted=[...new Set(rows.slice(firstHidden,tail).map(r=>r.step?.info.method?.name??r.step?.info.builtin?.name).filter(Boolean))];
            const names=omitted.slice(0,3).join(", ")+(omitted.length>3?" …":"");
            add(reveal,"summary","",say("Weitere Zwischenergebnisse","More intermediate values")+" ("+(rows.length-3)+")"+(names?" · "+names:""));
            const more=add(reveal,"ol","calculationRows");
            let shown=firstHidden;
            function populate(){
                if(!reveal.open){return;}
                more.querySelector(".moreMath")?.remove();
                const next=Math.min(shown+12,tail);
                while(shown<next){rowAt(shown++,more);}
                if(shown<tail){button(more,t("more"),populate,"moreMath");}
            }
            reveal.ontoggle=()=>{if(shown===firstHidden){populate();}};
            if(linkedTail){rowAt(tail,list);}
            rowAt(rows.length-1,list);
        }
    }
    function conditionHint(parent,i){
        let why;
        if(i.operator==="And" && i.checked){
            why=i.short?.length?say("Bei and reicht ein Nein.","For and, one false condition decides the result."):
                say("Bei and müssen alle Teile zutreffen.","With and, every part must pass.");
        }else if(i.operator==="Or" && i.checked){
            why=i.short?.length?say("Bei or reicht ein Ja.","For or, one true condition decides the result."):
                say("Bei or reicht ein erfüllter Teil.","With or, one true part is enough.");
        }else if(i.comparisons?.some(c=>c.values.length-1<c.ops.length)){
            why=say("Der Vergleich ist bereits falsch. Python überspringt den Rest der Kette.",
                "The comparison is already false. Python skips the rest of the chain.");
        }
        if(why || i.short?.length){add(parent,"p","pictureNote",(why||"")+(i.short?.length?" "+say("Übersprungen","Skipped")+" · "+i.short.join(", "):""));}
    }
    // Build the picture from this recorded step. No expressions are run in the webview.
    function callJump(box){
        const at=trace.callBounds.get(trace.at);
        if(at===undefined){return;}
        const label=at<trace.at?say("Zum Beginn dieses Aufrufs","Back to this call’s start"):
            trace.steps[at].kind==="return"?say("Zur Rückgabe dieses Aufrufs","Jump to this call’s return"):
            say("Zum Ende dieses Aufrufs","Jump to this call’s end");
        eventLink(box,at,label);
    }
    function callReason(box,e,trip){
        if(!trip){return;}
        const {code,why,entering,use}=trip;
        if(!why && !code){return;}
        const context=add(box,"div","callContext"+(entering?"":" comesBack"));
        if(code){
            const origin=add(context,"div","callSite");
            const caller=e.stack.at(-2);
            add(origin,"span","callLine",(caller.file!==e.file?basename(caller.file)+" · ":"")+
                lineLabel(code.line)+(code.last!==code.line?"–"+code.last:""));
            const preview=add(origin,"code","callSource");
            preview.append(code.before);
            const active=add(preview,"mark","callExpression",code.active);
            if(use && e.value){
                const out=e.value.value??PLVLesson.readable(e.value,e,lang);
                add(active,"span","inPlaceResult"," → "+(out.length>40?out.slice(0,37)+"…":out));
            }
            preview.append(code.after);
        }
        if(why){add(context,"p","callWhy",why);}
    }
    function followValue(box,trip){
        const at=trip?.use?.next, event=trace.steps[at];
        if(!event || !["call","assign","output","return","loop_start","result"].includes(event.kind)){return;}
        const next=event.kind==="call"?fname(frame(event)):event.kind==="assign"?event.info.expr:
            event.kind==="output"?"print()":event.kind==="return"?say("Rückgabe","Return"):event.kind==="loop_start"?"for":event.info.expr;
        if(next){eventLink(box,at,say("Weiter bei ","Continue with ")+next+" · "+lineLabel(event.line)).classList.add("followValue");}
    }
    function drawPicture(box,e){
        const i=e.info, f=frame(e), caller=e.stack.at(-2);
        const read=v=>PLVLesson.readable(v,e,lang);
        const place=scope=>(scope.file!==e.file?basename(scope.file)+" · ":"")+lineLabel(scope.line)+" · "+fname(scope);
        const title=text=>add(box,"h3","pictureTitle",text);
        function track(){return add(box,"ol","valueTrack");}
        function point(list,label,text){
            const item=add(list,"li","valuePoint");
            add(item,"span","pointLabel",label);
            add(item,"code","pointValue",text);
            return item;
        }
        function expression(step){
            const [a,b]=step.info.operands||[], op=operators[step.info.op];
            if(a && b && op){return value(a)+" "+op+" "+value(b);}
            return step.info.expr;
        }
        function calculationPoint(list,step,withResult){
            const args=step.info.operands||[];
            const numeric=args.length===2 && args.every(a=>["int","float"].includes(a.type));
            const names={Mod:["Rest beim Teilen","Remainder"],Add:["Addieren","Add"],Sub:["Subtrahieren","Subtract"],
                Mult:["Multiplizieren","Multiply"],Div:["Teilen","Divide"]};
            const label=numeric && Object.hasOwn(names,step.info.op)?say(...names[step.info.op]):step.info.expr;
            const item=point(list,label,expression(step)+(withResult?" → "+value(step.value):""));
            const origins=args.filter(a=>a.value!==undefined && /^[\p{L}_][\p{L}\p{N}_]*$/u.test(a.expr) && a.expr!==a.value)
                .map(a=>a.expr+" = "+a.value);
            if(origins.length){add(item,"small","operandNames",[...new Set(origins)].join(" · "));}
        }
        const story=()=>PLVStory.describe(trace.steps,trace.at,lang);
        if(i.omitted){title(eventTitle(e));add(box,"p","",t("cut"));return;}
        const rows=PLVPath.compute(trace,trace.at,lang);
        if(["await_pause","yield","resume"].includes(e.kind) && f){
            title(eventTitle(e));
            const list=track();
            point(list,say("Welcher Aufruf?","Which call?"),fname(f)+" · #"+f.id);
            if(e.kind==="yield" && e.value){point(list,say("Gelieferter Wert","Value yielded"),read(e.value));}
            add(box,"p","pictureNote",PLVLesson.explain(trace.steps,trace.at,lang));
            const partner=trace.partners.get(trace.at);
            if(partner!==undefined){
                eventLink(box,partner,e.kind==="resume"?say("Zur letzten Pause dieses Aufrufs","Back to this call’s pause"):say("Hier läuft derselbe Aufruf weiter","Where this call resumes"));
            }
            return;
        }
        function rangeRoles(roles){
            const list=add(box,"ul","rangeRoles");
            for(const role of roles){
                const row=add(list,"li");
                add(row,"small","",role.label);add(row,"code","",role.text);
                if(role.note){add(row,"small","",role.note);}
            }
        }

        if(e.kind==="branch" && typeof i.taken==="boolean"){
            title(say("Welcher Weg wird ausgeführt?","Which path runs?"));
            const evidence=PLVLesson.evidenceFor(trace.steps,trace.at);
            const test=evidence.at(-1);
            const classic=rows.length===2 && rows[0].step?.kind==="calc" && test?.kind==="compare" &&
                test.info.expr===i.expr && test.info.operands?.some(v=>v.expr===rows[0].expr && v.value===rows[0].output);
            if(rows.length && !classic && (rows.length>1 || i.operator || i.negated || test?.kind!=="compare")){
                drawCalculation(box,rows);
            }else{
                const list=track();
                if(test?.info.expr===i.expr && test.info.operands?.length===2){
                    if(classic){calculationPoint(list,rows[0].step,true);}
                    point(list,i.expr,expression(test));
                }else{point(list,say("Bedingung","Condition"),i.expr);}
                point(list,say("Ergebnis der Prüfung","Test result"),i.taken?"True · "+t("yes"):"False · "+t("no"));
            }
            conditionHint(box,i);
            const fork=add(box,"ul","branchFork");
            const yes=i.suite==="elif"?say("elif-Block","elif block"):t("then");
            const other=i.alternative==="after"?say("if-Block auslassen","Bypass the if block"):t(i.alternative||"alternative");
            const at=followingLocation(e);
            for(const [active,label] of [[i.taken,yes],[!i.taken,other]]){
                const row=add(fork,"li",active?"takenPath":"otherPath");
                add(row,"span","pathMark",active?"✓":"–").setAttribute("aria-hidden","true");
                add(row,"strong","",label);
                const next=active && at!==undefined ? trace.steps[at] : undefined;
                const where=next?(next.file!==e.file?basename(next.file)+" · ":"")+lineLabel(next.line):"";
                if(where){button(row,where,()=>goto(at),"pathLink");}
                add(row,"small","",active?t("chosen"):t("skipped"));
            }
            return;
        }
        if(e.kind==="call" || e.kind==="return" && caller && f?.name!=="<module>"){
            const entering=e.kind==="call";
            const use=entering?undefined:trace.conditionUsingReturn();
            const trip=PLVTravel.describe(trace,trace.at,lang);
            const decision=use===undefined?undefined:trace.steps[use];
            if(entering){title(say("Zur Funktion springen","Enter the function"));}
            else if(decision){title(say("Zurück zur Bedingung in Zeile ","Back to the condition on line ")+decision.line);}
            else{title(say("Die Funktion gibt ihr Ergebnis zurück","The function returns its result"));}
            if(!entering && rows.length){drawCalculation(box,rows);}
            callReason(box,e,trip);
            const list=track();
            if(caller && entering){point(list,i.indirect?say("Äußerer Projektcode","Outer project code"):say("Aufgerufen in","Called from"),place(caller));}
            point(list,entering?say("Jetzt in","Now inside")+" · "+lineLabel(e.line):say("Funktion","Function"),fname(f));
            if(entering){
                if(rows.some(r=>r.fragments)){drawCalculation(box,rows);}
                const args=(f?.args||[]).filter(k=>Object.hasOwn(f.vars,k));
                const bindings=add(box,"ul","parameterList");
                for(const key of args.slice(0,3)){
                    const li=add(bindings,"li"), mapped=Object.hasOwn(f.mapping||{},key)?f.mapping[key]:null;
                    if(mapped || i.defaults?.includes(key)){
                        add(li,"span","",mapped??say("Standardwert","Default value"));
                        add(li,"span","connector","→").setAttribute("aria-hidden","true");
                    }
                    add(li,"code","",key+" = "+read(f.vars[key]));
                }
                if(args.length>3){add(bindings,"li","pictureNote","+"+(args.length-3)+" "+t("parameters"));}
            }else{
                list.classList.add("returnTrack");
                point(list,say("Ergebnis","Result"),read(e.value));
                point(list,i.indirect?say("Äußerer Projektcode","Outer project code"):say("Zurück zu","Back to"),place(caller));
                if(decision){eventLink(box,use,say("Danach geprüft","Then tested")+" · "+decision.info.expr+" → "+(decision.info.taken || decision.kind==="iteration"?"True":"False"));}
                else{followValue(box,trip);}
            }
            callJump(box);
            return;
        }
        if(["loop_start","iteration","loop_end"].includes(e.kind) && i.progress){
            const loop=i.progress, ended=e.kind==="loop_end";
            title(ended?say("Die Schleife endet","The loop ends"):e.kind==="iteration"?t("count")+" "+loop.count:say("Die Schleife beginnt","The loop starts"));
            const range=e.kind==="loop_start" && loop.range ? story() : undefined;
            if(e.kind==="loop_start" && i.target && rows.length){
                const origin=range?rows.slice(0,-1):rows;
                if(origin.length){drawCalculation(box,origin);}
            }
            if(range){rangeRoles(range.route);}
            if(!i.target && rows.length){drawCalculation(box,rows);conditionHint(box,i);}
            if(ended){add(box,"p","pictureNote",PLVLesson.explain(trace.steps,trace.at,lang));}
            else if(e.kind==="iteration" && i.target && e.value){
                const list=track();point(list,say("Wert dieser Runde","Value for this round"),read(e.value));point(list,say("Schleifenvariable","Loop variable"),i.target);
            }else if(e.kind==="iteration" && i.bindings?.length){
                const list=track();
                for(const r of story()?.route.slice(0,4)||[]){point(list,r.label,r.text);}
                if(i.bindings.length>4){add(box,"small","hint",t("explainStep"));}
            }else if(!range && !rows.length){
                add(box,"p","pictureNote",PLVLesson.explain(trace.steps,trace.at,lang));
            }
            loopPanel(box,loop,e);
            return;
        }
        const context=story();
        if(e.kind==="choice" && rows.some(r=>r.fragments)){
            title(context.title);drawCalculation(box,rows);conditionHint(box,i);
            const list=track();
            if(rows.at(-1)?.output!==(i.taken?"True":"False")){
                point(list,say("Prüfung","Test"),i.taken?"True":"False");
            }
            for(const r of context.route.slice(1)){point(list,r.label,r.text);}
            return;
        }
        if(context?.parts){
            title(context.title);
            if(rows.some(r=>r.fragments)){drawCalculation(box,rows.filter(r=>!PLVModel.textJoin(r.step)));}
            textPieces(box,context);return;
        }
        if(context?.slice){
            title(context.title);
            if(rows.some(r=>r.fragments)){drawCalculation(box,rows);}
            add(box,"p","pictureNote",context.summary);
            const list=track();
            for(const r of context.route){point(list,r.label,r.text);}
            sliceCells(box,context.slice);return;
        }
        const binding=PLVPath.binding(trace,trace.at,lang);
        if(e.kind==="result" && rows.length>1 && !context?.mutating){
            title(say("Wie entsteht das Ergebnis?","How is this result computed?"));
            drawCalculation(box,rows);return;
        }
        if(e.kind==="result" && context?.method){
            title(context.title);
            if(context.mutating && rows.length){drawCalculation(box,rows);}
            const before=trace.steps[trace.at-1];
            const changed=changes(before,e).find(d=>d.mutation);
            if(changed){
                const list=track();
                point(list,say("Vorher","Before")+" · "+changed.key,PLVLesson.readable(changed.prev,before,lang));
                point(list,say("Jetzt","Now")+" · "+changed.key,read(changed.next));
            }else{
                const list=track();for(const r of context.route){point(list,r.label,r.text);}
            }
            add(box,"p","pictureNote",context.summary);
            return;
        }
        const conversion=rows.length===2 && rows[0].step?.info.builtin?.name==="input" &&
            ["int","float","str","bool"].includes(rows[1].step?.info.builtin?.name) && rows[1].expr===i.rhs;
        if(binding && !context?.collectionPlan && !conversion && (rows.length>1 || rows.length && (i.op || rows[0].step?.kind==="calc" || rows[0].step?.kind==="compare"))){
            title(say("Wie entsteht "+binding.name+"?","How is "+binding.name+" computed?"));
            drawCalculation(box,rows);
            resultBand(box,binding);
            return;
        }
        if(context?.index || context?.method && !(i.names?.length>1)){
            title(context.title);
            add(box,"p","pictureNote",context.summary);
            if(context.index){indexStrip(box,context);}
            const list=track();
            for(const r of context.route){point(list,r.label,r.text);}
            return;
        }
        if(e.kind==="assign" && !i.names?.length){
            const before=PLVModel.baseline(trace.steps,trace.at);
            const objects=changes(before,e).filter(change=>change.mutation);
            const change=objects.find(d=>i.expr?.startsWith(d.key+"[") || i.expr?.startsWith(d.key+"."));
            if(change){
                title(say("Ein Inhalt ändert sich","An item changes"));
                if(rows.some(r=>r.fragments)){drawCalculation(box,rows);}
                add(box,"p","pictureNote",PLVLesson.explain(trace.steps,trace.at,lang));
                const list=track();
                point(list,say("Vorher","Before")+" · "+change.key,PLVLesson.readable(change.prev,before,lang));
                point(list,say("Jetzt","Now")+" · "+change.key,read(change.next));
                return;
            }
        }
        if(e.kind==="assign" && !i.op && i.names?.length===1 && i.expr===i.names[0] && Object.hasOwn(f?.vars||{},i.expr)){
            const bound=f.vars[i.expr];
            if(!context && bound.ref && e.heap[bound.ref]){
                title(i.rhsKind==="Name"?say("Worauf zeigen die Namen?","What do the names refer to?"):say("Ein Name für dieses Objekt","A name for this object"));
                referenceMap(box,e,bound.ref,PLVModel.incoming(e,bound.ref),true);return;
            }
            if(!context){
                title(binding?.created?say("Eine Variable anlegen","Create a variable"):say("Einen Wert speichern","Store a value"));
                if(binding && binding.old!==undefined){
                    const caption=i.rhsKind==="Name"?say("Wert aus ","Value from ")+i.rhs:undefined;
                    resultBand(box,binding,caption);return;
                }
                const typeNames={int:["Ganze Zahl","Integer"],float:["Kommazahl","Floating-point number"],
                    bool:["Wahrheitswert","Boolean"],str:["Text","Text"],NoneType:["Kein Wert","No value"]};
                const literal=i.rhsKind==="Constant" || i.rhs===bound.value;
                const label=literal && Object.hasOwn(typeNames,bound.type)?say(...typeNames[bound.type]):i.rhs||t("result");
                const list=track();point(list,label,read(bound));point(list,say("Gespeichert in","Stored in"),i.expr);
                return;
            }
        }
        if(context?.route?.length && !(i.names?.length>1)){
            title(context.title);
            if(rows.length===1 && rows[0].brief && rows[0].brief!==context.title){
                add(box,"p","pictureNote",rows[0].brief);
            }
            if(context.route.some(r=>r.note)){
                rangeRoles(context.route);
            }else{
                const list=track();
                const calc=e.kind==="assign" ? PLVLesson.evidenceFor(trace.steps,trace.at).at(-1) : undefined;
                if(context.collectionPlan){list.classList.add("collectionTrack");}
                if(calc && calc.info.expr===i.rhs && calc.info.operands?.length===2){
                    calculationPoint(list,calc,false);point(list,say("Ergebnis","Result"),read(calc.value));point(list,say("Gespeichert in","Stored in"),i.expr);
                }else if(context.route.length>5){
                    for(const r of context.route.slice(0,3)){point(list,r.label,r.text);}
                    point(list,say("Weitere Details","More details"),"…");
                    const last=context.route.at(-1);point(list,last.label,last.text);
                }else{for(const r of context.route){point(list,r.label,r.text);}}
            }
            filterExamples(box,context);
            return;
        }
        if(e.kind==="assign" && i.names?.length){
            const bindings=i.names.filter(k=>Object.hasOwn(f?.vars||{},k));
            if(bindings.length){
                title(say("Welche Werte sind jetzt gespeichert?","Which values are stored now?"));
                if(rows.some(r=>r.fragments)){drawCalculation(box,rows);}
                const baseline=PLVModel.baseline(trace.steps,trace.at);
                const previous=baseline?.stack.find(row=>row.id===f.id);
                const list=add(box,"ul","parameterList");
                for(const key of bindings.slice(0,4)){
                    const li=add(list,"li");
                    add(li,"strong","",key);
                    if(Object.hasOwn(previous?.vars||{},key)){
                        add(li,"code","",PLVLesson.readable(previous.vars[key],baseline,lang));
                        add(li,"span","connector","→");
                    }
                    add(li,"code","",read(f.vars[key]));
                }
                if(bindings.length>4){add(list,"li","pictureNote","+"+(bindings.length-4));}
                return;
            }
        }
        if(e.kind==="result"){
            const before=trace.steps[trace.at-1];
            const changed=changes(before,e).find(d=>d.mutation);
            if(changed){
                title(say("Der Inhalt ändert sich","The contents change"));
                const list=track();
                point(list,say("Vorher","Before")+" · "+changed.key,PLVLesson.readable(changed.prev,before,lang));
                point(list,say("Jetzt","Now")+" · "+changed.key,read(changed.next));
                return;
            }
        }
        if(e.kind==="define"){
            title(say("Funktion für später merken","Define a function for later"));
            const list=track();point(list,say("Name der Funktion","Function name"),i.name);
            const when=i.generator?say("Beim Anfordern eines Werts","When an item is requested"):
                i.asynchronous?say("Wenn die asynchrone Arbeit startet","When asynchronous work starts"):say("Beim Aufruf","When called");
            point(list,say("Wann läuft ihr Code?","When does its code run?"),when);
            return;
        }
        if(e.kind==="input" || e.kind==="answer" || e.kind==="output"){
            if(e.kind==="output" && rows.length){
                title(say("Was gibt print aus?","What does print display?"));
                drawCalculation(box,rows);
            }
            const list=track();
            if(e.kind==="output"){point(list,say("In die Ausgabe geschrieben","Written to output"),outputValue(e));}
            else if(e.kind==="answer"){point(list,say("Eingegebener Text","Text entered"),read(e.value));}
            else{
                point(list,say("Python fragt","Python asks"),i.prompt||t("prompt"));
                const waiting=trace.input && trace.at===lastStop() && submittedInput!==trace.input.id;
                add(box,"p","pictureNote",waiting?say("Gib deine Antwort unten ein und drücke Enter.","Enter your answer below and press Enter."):
                    trace.steps[trace.at+1]?.kind==="answer"?say("Die Antwort ist schon da. Mit Weiter siehst du, was Python damit macht.",
                    "The answer is already recorded. Choose Next to see how Python uses it."):PLVLesson.explain(trace.steps,trace.at,lang));
            }
            return;
        }
        title(context?.title||eventTitle(e));
        add(box,"p","pictureNote",context?.summary||PLVLesson.explain(trace.steps,trace.at,lang));
    }

    function drawAtCode(box,e,group){
        if(!guided()){drawActivity(e,add(box,"div"));return;}
        if(group){drawRoundGroup(box,group);if($("flow").checked){drawFlow(box,e);}return;}
        if(["error","exception"].includes(e.kind)){drawActivity(e,add(box,"div"));return;}
        drawPicture(box,e);
        if($("flow").checked){drawFlow(box,e);}
        if(e.kind==="module" && trace.substeps().start===trace.at){return;}
        const more=add(box,"details","pictureDetails");
        add(more,"summary","",t("explainStep"));
        const body=add(more,"div","pictureBody");
        const populate=()=>{if(more.open && !body.childElementCount){drawActivity(e,body,false);}};
        more.open=expandedPicture===trace.at;
        populate();
        more.ontoggle=()=>{
            if(!more.isConnected){return;}
            expandedPicture=more.open?trace.at:null;populate();
        };
    }

    function drawActivity(e,parent=$("activity"),includeFlow=true) {
        parent.replaceChildren();
        if(!e){add(parent,"p","empty",trace.done?t("noRecords"):t("recording"));return;}
        const group=guided() && !drill && trace.groups.get(trace.at);
        if(group){drawRoundGroup(parent,group);return;}
        const f=frame(e), i=e.info, caller=e.stack.at(-2), card=add(parent,"article","card focus "+e.kind);
        const story=PLVStory.describe(trace.steps,trace.at,lang);
        const embedded=parent.classList.contains("pictureBody");
        if(!embedded){
            if(!parent.closest("#lineNote") || layout!=="code"){
                add(card,"div","micro",lineLabel(e.line)+" · "+(e.kind==="error"?(e.file||i.file?basename(e.file||i.file):t("error")):fname(f)));
            }
            add(card,"h3","",story?.title||eventTitle(e));
        }
        if(i.omitted){add(card,"p","hint",t("cut"));return;}
        if(["error","exception"].includes(e.kind)){
            card.querySelector("h3").textContent=eventTitle(e)+" · "+i.error;
            drawProblem(card,e);return;
        }
        if(!embedded && (guided() || drill)){
            const source=trace.sourceLines(e.file)[e.line-1];
            if(source){add(card,"pre","stepCode",source.trim());}
        }
        const desc=story?.summary||((guided() || !compact())?PLVLesson.explain(trace.steps,trace.at,lang):description(e));
        const trip=!embedded?PLVTravel.describe(trace,trace.at,lang):undefined;
        if(trip){callReason(card,e,trip);}
        if(desc && (!guided() || !trip?.code) && (!embedded || ![...$("lineNote").querySelectorAll(".pictureNote")].some(n=>n.textContent===desc))){
            add(card,"p",guided()?"lessonText":"explain",desc);
        }
        const path=guided() && !embedded?PLVPath.compute(trace,trace.at,lang):[];
        const replaceRoute=path.length>1 && !(path.length===2 && path[0].step?.info.builtin?.name==="input") && !story?.collectionPlan && !story?.parts;
        if((story?.parts || e.kind==="choice") && path.some(r=>r.fragments)){
            drawCalculation(card,path.filter(r=>!PLVModel.textJoin(r.step)));
        }else if(replaceRoute || path.length && !story?.route?.length && (e.kind!=="assign" || i.op)){
            drawCalculation(card,path);
            const saved=PLVPath.binding(trace,trace.at,lang);
            if(saved){resultBand(card,saved);}
        }
        if(story && !embedded && (!replaceRoute || e.kind==="choice")){drawStory(card,story);}
        else if(story?.details?.length){
            for(const line of story.details){add(card,"p","detailHint",line);}
        }
        if(embedded){
            if(e.kind==="return" && f?.name==="<module>" && !card.childElementCount){
                add(card,"p","lessonText",say("Die Programmausgabe zeigt, was bis hierhin geschrieben wurde. Mit Zurück kannst du die Werte vor der letzten Anweisung vergleichen.",
                    "Program output shows what was written up to this point. Use Back to compare values with the previous step."));
            }
            if(e.kind==="call" && (f.args.length>3 || i.indirect)){
                if(i.indirect){add(card,"p","hint",say("Zwischen den sichtbaren Aufrufen läuft Code außerhalb des Projekts.","Code outside the project runs between the visible calls."));}
                for(const key of f.args.slice(3)){
                    if(Object.hasOwn(f.vars,key)){chain(card,[key,PLVLesson.readable(f.vars[key],e,lang)]);}
                }
            }
        }
        else if(e.kind==="branch"){branch(card,e);conditionHint(card,i);}
        else if(e.kind==="assign" && !guided() && !story){
            for(const k of i.names){if(Object.hasOwn(f?.vars||{},k)){chain(card,[k,shortValue(f.vars[k],e)]);}}
        }
        else if(e.kind==="call"){
            if(i.indirect){add(card,"p","hint",say("Zwischen den sichtbaren Aufrufen läuft Code außerhalb des Projekts.","Code outside the project runs between the visible calls."));}
            else{chain(card,[fname(caller),fname(f)]);}
            const args=(f?.args||[]).filter(key=>Object.hasOwn(f.vars,key));
            const shown=args.length>3 ? detail(card,t("parameters")+" ("+args.length+")","params-"+trace.at) : card;
            for(const key of args){
                const origin=Object.hasOwn(f.mapping||{},key)?f.mapping[key]:null;
                const binding=key+" = "+PLVLesson.readable(f.vars[key],e,lang);
                if(i.defaults?.includes(key)){chain(shown,[say("Standardwert aus der Definition","Default from the definition"),binding]);}
                else if(origin){chain(shown,[origin,binding]);}
                else{add(shown,"code","pill",binding);}
            }
        } else if(e.kind==="return" && caller){
            chain(card,i.indirect?[fname(f),value(e.value)]:[fname(f),value(e.value),fname(caller)+" · "+lineLabel(caller.line)]);
            const use=trace.conditionUsingReturn();
            if(use!==undefined){const decision=trace.steps[use]; eventLink(card,use,say("Mit diesem Wert prüft Python ","Python uses this value to check ")+decision.info.expr+" → "+t(decision.info.taken || decision.kind==="iteration"?"yes":"no"));}
            else{followValue(card,trip);}
        } else if(!story?.parts && i.operands?.length===2){
            const [a,b]=i.operands;
            const route=add(card,"div","route");
            for(const [index,op] of [a,b].entries()){
                if(index){add(route,"strong","arrow",operators[i.op]||i.op);}
                const node=add(route,"span","cell"); add(node,"small","",op.expr);add(node,"code","",value(op));
            }
            add(route,"span","arrow","→");add(route,"code","token result",value(e.value));
            if(i.op==="Mod" && a.type==="int" && b.type==="int" && !compact()){add(card,"p","hint",t("modulo"));}
        } else if(e.kind==="error" || e.kind==="exception"){add(card,"p","err",i.error+" · "+(i.message||value(e.value)));}
        else if(e.kind==="output"){add(card,"pre","value",outputValue(e));}
        else if(!story && e.value && e.kind!=="iteration" && i.expr!==value(e.value)){chain(card,[i.expr || eventTitle(e),value(e.value)]);}
        else if(e.kind==="line" && !drill && !guided() && !story){
            const source=trace.sourceLines(e.file)[e.line-1];
            if(source){add(card,"code","token",source.trim());}
        }
        if(["call","return"].includes(e.kind) && f?.name!=="<module>"){
            if(parent===$("activity") && guided()){callJump(card);}
            functionWalk(card,e);
        }
        if(["assign","delete","result","iteration","value","access","collection","return_expr"].includes(e.kind)){
            drawBindings(card,e,!!story);
        }
        if(guided()){inspectButton(card);}
        const loop=i.progress || f?.loops?.at(-1);
        if(guided()){
            const context=PLVLesson.loopContext(e,lang);
            if(context){add(detail(card,t("nested"),"nested-"+trace.at),"p","nestedContext",context);}
            nextLocation(card,e);
        }
        if(embedded && !card.childElementCount){
            const source=trace.sourceLines(e.file)[e.line-1];
            if(source){add(card,"pre","stepCode",source.trim());}
        }
        if(!embedded && (!guided() || ["loop_start","iteration","loop_end","break","continue","return"].includes(e.kind))){
            loopPanel(guided()?card:parent,loop,e);
        }
        if(trace.mode==="overview"){functionMap(parent);}
        if(includeFlow && ($("flow").checked || trace.mode==="overview")){drawFlow(parent,e);}
        if(e.cut || i.omitted || f?.cut){add(parent,"p","hint",t("cut"));}
    }
    function drawFlow(parent,e){
        const box=add(parent,"div","card");add(box,"h3","",t("fullFlow"));
        const indices=trace.landmarks.filter(i=>i<=trace.at).slice(-5);
        for(const [n,at] of indices.entries()){
            const item=trace.steps[at];if(n){add(box,"span","arrow","↓");}
            const b=eventLink(box,at,eventTitle(item)+" · "+fname(frame(item))+" · "+lineLabel(item.line));
            if(item.kind==="branch"){b.append(el("span","badge",item.info.taken?"✓ True":"× False"));branch(box,item);}
        }
        if(!indices.length){add(box,"p","hint",t("noRecords"));}
    }
    function displayDiff(box,delta,before=trace.steps[trace.at-1],after=trace.current){
        for(const d of delta){
            const row=add(box,"div","changes");
            add(row,"code","",d.key);add(row,"small","type",d.scope);
            add(row,"span","mono",shortValue(d.prev,before)+" → "+shortValue(d.next,after));
            add(row,"small","badge",t(d.mutation?"mutation":!d.prev?"new":!d.next?"removed":"changed"));
        }
    }
    function objectLabel(v){
        const types={list:"Liste",tuple:"Tupel",dict:"Wörterbuch",set:"Menge"};
        return (lang==="de" && Object.hasOwn(types,v.type)?types[v.type]:v.type)+" #"+(trace.refIds.get(v.ref)||"…");
    }
    function valueLink(parent,v){
        if(!v?.ref){add(parent,"code","value",value(v));return;}
        const b=button(parent,"↗ "+objectLabel(v),()=>{
            if(tab!=="memory"){tab="memory";render();}
            const dest=document.getElementById("obj-"+v.ref);
            if(dest){dest.open=true;dest.scrollIntoView({block:"nearest"});dest.querySelector("summary").focus();}
        },"ref");b.title=t("reference");
    }
    function referenceMap(parent,e,ref,links,preview){
        const obj=e.heap[ref];
        if(!obj || !links.length){return;}
        const route=add(parent,"div","referenceMap"), labels=add(route,"div","referenceLabels"), rows=links.slice(0,5);
        for(const item of rows){
            const label=add(labels,"div","referenceName");
            if(item.scope){
                add(label,"code","",item.name);
                if(e.stack.length>1 || e.globals.length){add(label,"small","type",item.scope.name?fname(item.scope):basename(item.scope.file));}
            }else{
                const owner=e.heap[item.owner], key=item.key;
                const slot=item.keyObject?say(" (Schlüssel)"," (key)"):key?"["+value(key)+"]":"";
                add(label,"code","",objectLabel({ref:item.owner,type:owner.type})+slot);
            }
        }
        const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
        const height=rows.length*32, middle=height/2;
        svg.setAttribute("viewBox","0 0 64 "+height);svg.setAttribute("aria-hidden","true");svg.setAttribute("preserveAspectRatio","none");
        const line=document.createElementNS(svg.namespaceURI,"path");
        const joins=rows.map((_,i)=>"M 1 "+(16+i*32)+" C 30 "+(16+i*32)+" 25 "+middle+" 44 "+middle);
        line.setAttribute("d",joins.join(" ")+" M44 "+middle+" H61 m-6 -4 6 4 -6 4");
        svg.append(line);route.append(svg);
        const target=add(route,"div","objectTarget");valueLink(target,{ref,type:obj.type});
        if(preview && obj.items.length){
            const cells=add(target,"div","cells");
            for(const [key,v] of obj.items.slice(0,5)){
                const cell=add(cells,"div","cell");if(key){add(cell,"small","",value(key));}valueLink(cell,v);
            }
            if(obj.cut || obj.items.length>5){add(cells,"span","hint","…");}
        }
        if(links.length>rows.length){add(parent,"small","hint","+"+(links.length-rows.length));}
    }
    function references(parent,e){
        for(const ref of Object.keys(e.heap)){
            const links=PLVModel.incoming(e,ref);
            if(links.length<2){continue;}
            const box=add(parent,"div","card");add(box,"h3","",t("shared"));
            referenceMap(box,e,ref,links,false);
        }
    }
    function drawBindings(card,e,hasStory){
        const before=PLVModel.baseline(trace.steps,trace.at);
        const delta=changes(before,e).filter(d=>d.next || e.kind==="delete").filter(d=>
            typeof d.id==="string" || before?.stack.some(f=>f.id===d.id));
        const refs=new Set();
        if(e.value?.ref){refs.add(e.value.ref);}
        const populate=(parent,d)=>{
            const row=add(parent,"div","changes"), state=d.mutation?"objectChanged":!d.prev?"created":!d.next?"outOfScope":"rebound";
            add(row,"small","badge",t(state));add(row,"code","",d.key);
            const show=(v,s)=>v?.ref?objectLabel(v)+" "+PLVLesson.readable(v,s,lang):PLVLesson.readable(v,s,lang);
            add(row,"span","mono",[d.prev && show(d.prev,before),d.next && show(d.next,e)].filter(Boolean).join(" → "));
        };
        if(delta.length){
            const group=hasStory?detail(card,t("changes"),"binding-"+trace.at):add(card,"div","eventChanges");
            delta.slice(0,3).forEach(d=>populate(group,d));
            if(delta.length>3){
                const rest=detail(group,t("more")+" ("+(delta.length-3)+")","changes-"+trace.at);
                delta.slice(3).forEach(d=>populate(rest,d));
            }
            for(const d of delta){if(d.next?.ref){refs.add(d.next.ref);}}
        }
        for(const ref of [...refs].slice(0,1)){referenceMap(card,e,ref,PLVModel.incoming(e,ref),true);}
    }
    function functionWalk(card,e){
        const entries=trace.callSteps.get(frame(e).id)||[];
        if(!entries.length){return;}
        const body=detail(card,say("Was macht dieser Aufruf?","What does this call do?"),"walk-"+frame(e).id);
        const populate=()=>{
            if(body.childElementCount || !body.parentElement.open){return;}
            let shown=0;
            (function more(){
                const end=Math.min(entries.length,shown+12);
                while(shown<end){
                    const i=entries[shown++], s=trace.steps[i];
                    const explanation=PLVStory.describe(trace.steps,i,lang)?.summary||PLVLesson.explain(trace.steps,i,lang);
                    eventLink(body,i,lineLabel(s.line)+" · "+explanation);
                }
                if(shown<entries.length){
                    const next=button(body,t("more"),()=>{next.remove();more();});
                }
            })();
        };
        populate();body.parentElement.addEventListener("toggle",populate);
    }
    function inPages(parent,entries,draw,step=24){
        let next=0;
        function show(){
            const end=Math.min(entries.length,next+step);
            while(next<end){draw(entries[next++]);}
            if(next<entries.length){
                const more=button(parent,t("more")+" ("+(entries.length-next)+")",()=>{more.remove();show();},"moreEntries");
            }
        }
        show();
    }
    function functionMap(parent){
        const graph=add(parent,"div","card");add(graph,"h3","",t("calls"));
        const edges=new Map();
        for(const i of trace.calls){
            const s=trace.steps[i],from=fname(s.stack.at(-2)),to=fname(frame(s));
            const id=JSON.stringify([s.stack.at(-2)?.file,from,s.file,to,s.line,!!s.info.indirect]);
            if(!edges.has(id)){edges.set(id,{from,to,indirect:s.info.indirect,indices:[]});}edges.get(id).indices.push(i);
        }
        inPages(graph,[...edges.values()],edge=>{
            const via=edge.indirect?say(" → weiterer Code → "," → other code → "):" → ";
            const first=trace.steps[edge.indices[0]], file=trace.sources.size>1?basename(first.file)+" · ":"";
            const body=detail(graph,edge.from+via+file+edge.to+"  ×"+edge.indices.length,"edge"+edge.indices[0]);
            const populate=()=>{
                if(!body.childElementCount){inPages(body,edge.indices,i=>{
                    const step=trace.steps[i], site=step.info.invocation, origin=step.stack.at(-2);
                    eventLink(body,i,(origin && trace.sources.size>1?basename(origin.file)+" · ":"")+
                        lineLabel(site?.at[0]??origin?.line??step.line)+(site?" · "+site.expr:""));
                });}
            };
            if(body.parentElement.open){populate();}
            body.parentElement.addEventListener("toggle",()=>{if(body.parentElement.open){populate();}});
        });
        if(!edges.size){add(graph,"p","hint",t("noRecords"));}
    }
    function drawMemory(e){
        const parent=$("memory");parent.replaceChildren();if(!e){return;}
        const delta=changes(trace.steps[trace.at-1],e);
        function scope(f,isGlobal){
            const id=isGlobal || f.name==="<module>"?"g:"+f.file:f.id;
            const box=detail(parent,isGlobal?t("globals")+" · "+basename(f.file):fname(f)+" · "+lineLabel(f.line),"frame"+id,f===frame(e)||isGlobal);
            for(const [k,v] of Object.entries(f.vars)){
                const row=add(box,"div","binding");add(row,"strong","mono",k);add(row,"small","type",v.type);valueLink(row,v);
                if(f.args?.includes(k)){add(row,"small","type",t("parameter"));}
                const d=delta.find(d=>d.id===id && d.key===k);
                if(d){add(row,"small","badge",t(d.prev?"changed":"new"));}
            }
            if(!Object.keys(f.vars).length){add(box,"div","hint",t("emptyScope"));}
            if(f.cut){add(box,"div","hint",t("cut"));}
        }
        references(parent,e);
        add(parent,"h3","",t("frames"));[...e.stack].reverse().forEach(f=>scope(f,false));e.globals.forEach(f=>scope(f,true));
        const entries=Object.entries(e.heap);
        if(entries.length){add(parent,"h3","",t("objects"));if(!compact()){add(parent,"p","hint",t("aliasConcept"));}}
        entries.forEach(([ref,obj])=>{
            const d=add(parent,"details","object");d.id="obj-"+ref;d.open=true;
            add(d,"summary","",obj.type+" #"+trace.refIds.get(ref)+(compact()?" · "+ref:""));
            const cells=add(d,"div","cells");
            for(const [k,v] of obj.items){
                const cell=add(cells,"div","cell");if(k){valueLink(cell,k);}valueLink(cell,v);
            }
            if(obj.cut || obj.opaque){add(cells,"span","hint",t(obj.cut?"cut":"opaque"));}
        });
    }
    function drawExplore(e) {
        const parent=$("explore");
        const restore=document.activeElement?.id==="searchTrace", caret=restore?document.activeElement.selectionStart:0;
        parent.replaceChildren();
        const box=add(parent,"div","card");add(box,"h3","",t("search"));
        const form=add(box,"div","search"), search=add(form,"input");search.type="search";search.id="searchTrace";
        search.value=query;search.placeholder=t("searchHint");search.setAttribute("aria-label",t("search"));
        const select=add(form,"select");select.setAttribute("aria-label",t("views"));
        for(const [k,text] of [["marks",t("marks")],["calls",t("calls")],["all",t("timeline")]]){
            const o=add(select,"option","",text);o.value=k;
        }
        select.value=filter;
        const buttons=add(box,"div","fields");
        button(buttons,t(marks.has(trace.at)?"unbookmark":"bookmark"),()=>{
            if(marks.has(trace.at)){marks.delete(trace.at);}else{marks.add(trace.at);}render();
        });
        const list=add(box,"div","results");
        function results(){
            list.replaceChildren();let visible=0,more=false;
            const source=query || filter==="all" ? trace.steps.keys() : filter==="calls"?trace.calls:
                [...new Set([...marks,...trace.landmarks])].sort((a,b)=>a-b);
            const needle=query.toLocaleLowerCase();
            for(const i of source){
                const s=trace.steps[i],text=(marks.has(i)?"★ ":"")+eventTitle(s)+" · "+fname(frame(s))+" · "+
                    (trace.sources.size>1?basename(s.file)+" · ":"")+lineLabel(s.line);
                const expr=s.info.invocation?.expr||s.info.expr;
                if(query && !(text+" "+(expr||"")+" "+(s.info.text||"")+" "+(s.value?value(s.value):"")+" "+Object.entries(frame(s)?.vars||{}).map(([k,v])=>k+"="+value(v)).join(" ")).toLocaleLowerCase().includes(needle)){continue;}
                if(visible>=limit){more=true;break;}
                eventLink(list,i,text+(expr?" · "+expr:""));visible++;
            }
            if(!visible){add(list,"p","empty",t("noMatches"));}
            if(more){button(list,t("more"),()=>{limit+=32;results();});}
        }
        select.onchange=()=>{filter=select.value;limit=32;results();};search.oninput=()=>{query=search.value;limit=32;results();};results();
        if(restore){search.focus();search.setSelectionRange(caret,caret);}
        if(!e){return;}
        const history=add(parent,"div","card");add(history,"h3","",t("history"));
        const choices=add(history,"select");choices.setAttribute("aria-label",t("variables"));
        const scopes=s=>[...s.stack.map(f=>[f.name==="<module>"?"g:"+f.file:f.id,fname(f),f.vars]),...s.globals.map(g=>["g:"+g.file,basename(g.file),g.vars])];
        for(const [id,title,vars] of scopes(e).reverse()){
            for(const k of Object.keys(vars)){
                const o=add(choices,"option","",title+" · "+k);o.value=JSON.stringify([id,k]);
            }
        }
        if([...choices.options].some(o=>o.value===historyKey)){choices.value=historyKey;}
        const historyList=add(history,"div","results");
        function historyRows(){
            historyList.replaceChildren();historyKey=choices.value;
            if(!historyKey){add(historyList,"p","hint",t("emptyScope"));return;}
            const [id,k]=JSON.parse(historyKey), events=[];let last;
            for(let i=0;i<=trace.at;i++){
                const s=trace.steps[i];
                const scope=typeof id==="number"?s.stack.find(f=>f.id===id):
                    s.stack.find(f=>f.name==="<module>" && "g:"+f.file===id)??s.globals.find(f=>"g:"+f.file===id);
                const v=scope && Object.hasOwn(scope.vars,k)?scope.vars[k]:undefined;
                if(!scope || (!v && (scope.cut || s.cut))){continue;}
                if(PLVModel.different(last?.v,v,last?.heap,s.heap)){
                    events.push({i,v});last={v,heap:s.heap};
                }
            }
            inPages(historyList,events,({i,v})=>eventLink(historyList,i,k+" → "+shortValue(v,trace.steps[i])));
        }
        choices.onchange=historyRows;historyRows();
        const comp=add(parent,"div","card");add(comp,"h3","",t("compareStates"));
        const tools=add(comp,"div","fields");button(tools,t("pin"),()=>{pin=trace.at;drawExplore(e);});
        add(comp,"p","hint","A #"+(pin+1)+" "+t("against")+" #"+(trace.at+1));
        const delta=changes(trace.steps[pin],e);
        if(delta.length){displayDiff(comp,delta,trace.steps[pin],e);}else{add(comp,"p","hint",t("none"));}
        functionMap(parent);
    }
    function shortValue(v,s){
        if(!v?.ref || !s?.heap[v.ref]){return labelValue(v);}
        const obj=s.heap[v.ref], indexed=["list","tuple","set","frozenset"].includes(obj.type);
        return obj.type+" ["+obj.items.slice(0,5).map(([k,x])=>(indexed?"":labelValue(k)+": ")+labelValue(x)).join(", ")+(obj.cut||obj.items.length>5?" …":"")+"]";
    }
    let timelineState;
    function drawTimeline() {
        const canvas=$("marks");canvas.hidden=!!drill;if(drill){return;}
        const w=Math.max(1,canvas.clientWidth);
        const palette=getComputedStyle(document.body),total=(guided()?trace.lessonCount:trace.steps.length)-1;
        const colors={branch:"--teal",call:"--violet",return:"--blue",exception:"--red",error:"--red"};
        for(const kind of Object.keys(colors)){colors[kind]=palette.getPropertyValue(colors[kind]).trim();}
        const key=[w,guided(),total,trace.landmarks.length,...Object.values(colors)].join("|");
        if(timelineState?.trace===trace && timelineState.key===key){return;}
        timelineState={trace,key};
        if(canvas.width!==w){canvas.width=w;}
        const g=canvas.getContext("2d");g.clearRect(0,0,w,12);
        for(const i of trace.landmarks){
            const color=colors[trace.steps[i].kind];if(!color){continue;}
            g.fillStyle=color;g.fillRect((guided()?trace.lessonOrdinal(i):i)/Math.max(1,total)*(w-3),4,2,7);
        }
    }
    let logTrace,logIndex=0,logChannel;
    function drawOutput(){
        const output=$("output"), log=trace.logs;
        if(logTrace!==trace || logIndex && log[logIndex-1][0]>trace.at){
            logTrace=trace;logIndex=0;logChannel=undefined;output.replaceChildren();
        }
        if(!logIndex && (!log.length || log[0][0]>trace.at)){
            output.classList.add("empty");output.textContent=t("noOutput");return;
        }
        if(!logIndex){output.replaceChildren();output.classList.remove("empty");}
        if(logIndex>=log.length || log[logIndex][0]>trace.at){return;}
        while(logIndex<log.length && log[logIndex][0]<=trace.at){
            const channel=log[logIndex][2];let buffer="";
            while(logIndex<log.length && log[logIndex][0]<=trace.at && log[logIndex][2]===channel){buffer+=log[logIndex++][1];}
            if(!buffer){continue;}
            if(logChannel===channel && output.lastChild){output.lastChild.append(buffer);}
            else{add(output,"span",channel==="stderr"?"err":channel==="input"?"muted":"",buffer);}
            logChannel=channel;
        }
        output.scrollTop=output.scrollHeight;
    }
    function renderInput(){
        const request=trace.input;
        $("answerForm").hidden=!request;
        if(!request){announcedInput=undefined;submittedInput=undefined;return;}
        const busy=submittedInput===request.id, n=trace.lessonCount;
        $("waitHint").textContent=busy?t("sending"):say(
            "Bisher "+n+" Lernschritte. Sende deine Antwort, damit Python weiterlaufen kann.",
            n+" learning steps so far. Send your answer so Python can continue.");
        if(!busy && PLVLogic.sensitive(request.prompt)){
            $("waitHint").textContent=say("Nur erfundene Testdaten eingeben. Die Antwort ist im Ablauf sichtbar.",
                "Use made-up test data only. The answer is visible in the recording.");
        }
        $("prompt").textContent=request.prompt || t("prompt");
        $("answer").disabled=$("submitAnswer").disabled=busy;
        if(announcedInput!==request.id){
            $("announcement").textContent=t("waitHeading")+" · "+request.id+" · "+$("prompt").textContent;
            announcedInput=request.id;
        }
    }
    function render() {
        const e=trace.current, n=trace.steps.length;
        logic.update(trace,lang,stale);
        $("mode").value=trace.mode;
        $("backActivity").hidden=tab==="activity";
        $("tabHint").hidden=tab==="activity";
        $("drillBar").hidden=!drill;
        if(drill){
            $("drillPlace").textContent=drill.stops?(drill.stream?say("Wert","Value"):t("count"))+" "+drill.round:
                t("microStep")+" "+(trace.at-drill.start+1)+" / "+(drill.end-drill.start+1);
            $("exitDrill").textContent=drill.parent?say("Zurück zum Durchlauf","Back to iteration"):
                drill.stops?drill.stream?say("Zurück zu den Werten","Back to values"):say("Zurück zur Schleifenübersicht","Back to loop summary"):t("backLesson");
        }
        $("depth").hidden=(e?.stack.length||0)<2;
        document.querySelector(".overviewBar").hidden=tab==="activity" && (e?.stack.length||0)<2;
        $("tabHint").textContent=t(tab+"Hint");
        if($("guideDialog").open){$("guideBranch").hidden=!trace.landmarks.some(i=>trace.steps[i].kind==="branch");}
        all("[data-tab]").forEach(b=>{const on=b.dataset.tab===tab;b.setAttribute("aria-pressed",on);$(b.dataset.tab).hidden=!on;});
        const warn=trace.done && trace.done.reason!=="ok", status=trace.input?"waiting":trace.done?(warn?"stopped":"finished"):"running";
        $("status").textContent=t(status);$("status").classList.toggle("warn",!!warn||!!trace.input);
        const messages=[];
        if(stale){messages.push(t("stale"));}
        const diagnostic=trace.done?.diagnostic;
        const missingRuntime=warn && !n && trace.done.reason==="crash" &&
            /Failed to import encodings module|No module named ['"]encodings['"]/.test(diagnostic||"");
        if(missingRuntime){messages.push(say(
            "Python findet Teile seiner Standardbibliothek nicht. Dein Code ist noch nicht gestartet. Wähle in VS Code einen funktionierenden Python-Interpreter oder erstelle die virtuelle Umgebung neu.",
            "Python cannot find part of its standard library. Your code has not started yet. Select a working interpreter in VS Code or recreate the virtual environment."));}
        else if(warn && trace.done.reason==="error"){messages.push(t("error")+" · "+(trace.done.error||"Python"));}
        else if(warn){messages.push([t(trace.done.reason),trace.done.error,trace.done.message!==diagnostic?trace.done.message:""].filter(Boolean).join(" · "));}
        $("banner").textContent=messages.join("\n");$("banner").hidden=!messages.length;
        if(diagnostic){
            $("banner").hidden=false;
            const raw=add($("banner"),"details","rawLog");
            add(raw,"summary","",t("raw"));add(raw,"pre","",diagnostic);
        }
        if(trace.done?.reason==="error" && trace.current?.kind!=="error"){
            const at=trace.steps.findLastIndex(s=>s.kind==="error");
            if(at>=0){button($("banner"),say("Fehler in Zeile ","See error on line ")+trace.steps[at].line,()=>{tab="activity";goto(at);});}
        }
        $("filename").textContent=name;
        const crumbs=$("crumbs");crumbs.replaceChildren();
        (e?.stack||[]).forEach((f,i)=>{
            if(i){add(crumbs,"span","arrow","›");}
            const b=button(crumbs,fname(f),()=>{tab="memory";openFrames.set("frame"+(f.name==="<module>"?"g:"+f.file:f.id),true);render();},"crumb");
            b.title=basename(f.file)+" · "+lineLabel(f.line);
        });
        const group=guided() && !drill && trace.groups.get(trace.at);
        const anchor=group ? trace.steps[group.rounds[0]] : e;
        const visual=tab==="activity" && layout!=="split";
        $("layout").value=visual?layout:"split";
        $("workspace").classList.toggle("atCode",visual);
        $("workspace").classList.toggle("besideNote",visual && layout==="code");
        code(tab==="activity"?anchor:e,visual,group);
        if(tab==="activity"){if(picture){$("activity").replaceChildren();}else{drawActivity(e);logic.decorate($("activity"),guided());}}else if(tab==="memory"){drawMemory(e);}else{drawExplore(e);}
        drawOutput();
        renderInput();
        const count=drill?.stops?.length??(drill?drill.end-drill.start+1:guided()?trace.lessonCount:n);
        const index=drill?.stops?.indexOf(trace.at)??(drill?trace.at-drill.start:guided()?trace.lessonOrdinal():trace.at);
        const unit=guided()?t("lesson"):drill?t("microStep"):t("step");
        const end=trace.at>=lastStop(), needsInput=!drill && end && trace.input && submittedInput!==trace.input.id;
        $("counter").textContent=unit+" "+(count?index+1:0)+(trace.done || drill?" / "+count:
            say(" · bisher "+count," · "+count+" so far"));
        const location=tab==="activity"?anchor:e;
        const source=location?.kind==="error"?trace.steps[location.info.failureStep]??location:location;
        const progress=index+1>=count?100:Math.min(99,Math.round((index+1)*100/count));
        $("position").textContent=[source?.stack.length?fname(frame(source)):"",location?.line?lineLabel(location.line):"",trace.done && count?progress+" %":""].filter(Boolean).join(" · ");
        $("timeline").max=Math.max(0,count-1);$("timeline").value=index;$("timeline").disabled=count<2;
        $("timeline").setAttribute("aria-valuetext",$("counter").textContent);
        $("first").disabled=$("prev").disabled=trace.at<=(drill?.start??0);
        $("next").disabled=!drill && end && !needsInput;$("last").disabled=end;
        $("nextLabel").textContent=drill && end?(drill.stops?say("Zur Übersicht","Summary"):drill.parent?say("Zur Runde","To iteration"):t("backLesson")):t(needsInput?"focusAnswer":"forward");
        $("next").title=drill && end?$("exitDrill").textContent:t(needsInput?"focusAnswer":"next");$("next").setAttribute("aria-label",$("next").title);
        $("play").disabled=count<2 || !!(end && !trace.done);$("stop").disabled=!!trace.done;
        icon($("play"),playback?"pause":"play");$("play").title=t(playback?"pause":"play");$("play").setAttribute("aria-label",$("play").title);
        drawTimeline();
    }
    function pause(){clearInterval(playback);playback=undefined;}
    function play(){
        if(playback){pause();render();return;}
        if(lastStop()<1 || trace.at>=lastStop() && !trace.done){return;}
        if(trace.at>=lastStop()){trace.seek(drill?.start??0);}
        playback=setInterval(()=>{
            advance(1);if(trace.at>=lastStop()){pause();}render();
        },Number($("speed").value));render();
    }
    function leaveDrill(){
        pause();const end=drill?.returnTo??drill?.end, fromRound=!!drill?.stops;
        drill=drill?.parent;
        if(end!==undefined){trace.seek(drill?end:trace.lessonEndingAtOrAfter(end));}
        render();document.querySelector(fromRound?".roundRow, .roundPicker select, .roundPicker input":".inspectStep, .pictureDetails summary")?.focus({preventScroll:true});
    }
    function advance(d){
        if(drill?.stops){trace.seek(drill.stops[drill.stops.indexOf(trace.at)+d]??trace.at);}
        else if(drill){trace.seek(Math.min(drill.end,Math.max(drill.start,trace.at+d)));}
        else{trace.move(d);}
    }
    function transportSeek(at){
        pause();trace.seek(at);render();
    }
    $("exitDrill").onclick=leaveDrill;
    function move(d){
        pause();
        if(d>0 && drill && trace.at>=drill.end){leaveDrill();return;}
        if(d>0 && !drill && trace.at>=lastStop() && trace.input){$("answer").focus();return;}
        advance(d);render();
    }
    $("first").onclick=()=>transportSeek(drill?.start??0);$("prev").onclick=()=>move(-1);$("next").onclick=()=>move(1);$("last").onclick=()=>transportSeek(lastStop());
    $("play").onclick=play;$("speed").onchange=()=>{if(playback){pause();play();}};
    $("timeline").oninput=()=>{const n=Number($("timeline").value);transportSeek(drill?.stops?.[n]??(drill?drill.start+n:guided()?trace.lessonStep(n):n));};
    $("options").onclick=()=>{$("settings").hidden=!$("settings").hidden;$("options").setAttribute("aria-expanded",!$("settings").hidden);};
    $("fold").onclick=()=>{$("consoleBody").hidden=!$("consoleBody").hidden;$("fold").setAttribute("aria-expanded",!$("consoleBody").hidden);};
    for(const action of ["close","restart","stop"]){$(action).onclick=()=>{pause();send(action);};}
    $("answerForm").onsubmit=event=>{
        event.preventDefault();
        if(!trace.input || submittedInput===trace.input.id){return;}
        submittedInput=trace.input.id;
        send("input",{id:trace.input.id,value:$("answer").value});
        $("answer").value="";render();
    };
    $("layout").onchange=()=>{
        layout=$("layout").value;
        tab="activity";
        send("layout",{layout});render();
    };
    $("mode").onchange=()=>{
        pause();drill=undefined;selectedMode=trace.mode=$("mode").value;
        if(guided() && trace.lessonCount){trace.seek(trace.lessonStep(trace.lessonOrdinal()));}
        tab="activity";save();render();
    };
    $("guideButton").onclick=()=>{pause();$("guideDialog").showModal();render();};
    $("guideClose").onclick=()=>$("guideDialog").close();
    $("guideBranch").onclick=()=>{
        const branches=trace.landmarks.filter(i=>trace.steps[i].kind==="branch");
        const relevant=branches.find(i=>trace.steps[i].info.taken && PLVLesson.evidenceFor(trace.steps,i).some(e=>e.kind==="calc"));
        const at=relevant ?? branches.find(i=>PLVLesson.evidenceFor(trace.steps,i).some(e=>e.kind==="calc")) ?? branches[0];
        $("guideDialog").close();if(at===undefined){return;}
        tab="activity";goto(at);
    };
    all("[data-tab]").forEach(b=>b.onclick=()=>{
        tab=b.dataset.tab;$("settings").hidden=true;$("options").setAttribute("aria-expanded","false");render();
        (tab==="activity"?$("options"):$("backActivity")).focus();
    });
    $("backActivity").onclick=()=>{tab="activity";render();$("options").focus();};
    function preferences(event){
        if(event.target.id==="lang"){lang=$("lang").value;send("language",{lang});}
        translate();document.body.classList.toggle("advanced",compact());
        document.documentElement.style.setProperty("--fs",$("size").value+"px");save();render();
    }
    for(const id of ["lang","size","level","inline","flow"]){$(id).onchange=preferences;}
    function resize(n){keyboardResize=Math.max(25,Math.min(70,n));$("workspace").style.setProperty("--split",keyboardResize+"%");$("split").setAttribute("aria-valuenow",Math.round(keyboardResize));}
    $("split").onpointerdown=ev=>{$("split").setPointerCapture(ev.pointerId);};
    $("split").onpointermove=ev=>{if($("split").hasPointerCapture(ev.pointerId)){resize(100*(ev.clientX-$("workspace").getBoundingClientRect().left)/$("workspace").clientWidth);}};
    $("split").onkeydown=e=>{if(["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();e.stopPropagation();resize(keyboardResize+(e.key==="ArrowLeft"?-2:2));}};
    document.addEventListener("keydown",ev=>{
        if($("guideDialog").open || $("logicDialog").open || ev.defaultPrevented || ev.altKey || ev.metaKey || ev.ctrlKey || ev.target.closest("input,textarea,select,[contenteditable=true],summary") || ev.key===" " && ev.target.closest("button")){return;}
        if(ev.key==="ArrowRight"){move(1);}else if(ev.key==="ArrowLeft"){move(-1);}else if(ev.key===" "){play();}else{return;}
        ev.preventDefault();
    });
    function requestRender(){if(!raf){raf=requestAnimationFrame(()=>{raf=null;render();});}}
    window.addEventListener("resize",()=>{alignLineNote();drawTimeline();});
    window.addEventListener("message",ev=>{
        const m=ev.data;if(!m || typeof m!=="object"){return;}
        if(m.type==="reset"){
            layout=m.layout??layout;
            sampleAt=undefined;visitSourceCount=-1;$("lineTools").hidden=true;$("visitFile").replaceChildren();$("visitCount").textContent="";
            pause();drill=undefined;expandedPicture=null;tab="activity";revision=m.revision;name=m.name;lang=m.lang==="en"?"en":"de";trace=new Trace();trace.mode=selectedMode;
            submittedInput=announcedInput=undefined;$("announcement").textContent="";stale=false;marks=new Set();pin=0;openFrames.clear();renderedFile=undefined;$("noteRail").append($("lineNote"));readCode(undefined);$("answer").value="";
            $("lang").value=lang;translate();render();
        }else if(m.revision===revision){
            if(m.type==="preferences"){
                lang=m.lang==="en"?"en":"de";layout=m.layout??"code";translate();
            }
            if(m.type==="batch"){
                const at=trace.at, viewedGroup=guided() && trace.groups.get(at);
                for(const e of m.events){
                    trace.add(e);
                    if(e.type==="input"){pause();}
                }
                if(guided() && !drill && trace.lessonStep(trace.lessonOrdinal(at))!==at){
                    const end=trace.lessonEndingAtOrAfter(at), group=trace.groups.get(end);
                    if(viewedGroup || (trace.mergedStarts.get(end)??Infinity)<=at){trace.seek(end);}
                    else if(group && group.start<=at){drill={start:group.start,end};}
                }
            }
            if(m.type==="stale"){stale=true;}
            if(m.type==="focusInput" && trace.input?.id===m.id){render();$("answer").focus();}
            requestRender();
        }
    });
    $("size").value=prefs.size||"15";$("level").value=prefs.level||"beginner";$("flow").checked=!!prefs.flow;$("inline").checked=!!prefs.inline;
    document.documentElement.style.setProperty("--fs",$("size").value+"px");document.body.classList.toggle("advanced",compact());
    translate();send("ready");
})();
